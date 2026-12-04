import mongoose from 'mongoose';
import type { RecurringTemplate } from '../../app/types/work-tracker';
import User from '../models/User';
import { connectDB } from '../plugins/mongodb';
import { getFirestoreDb } from '../utils/firebase';
import {
  getAppTimezone,
  hasCronDedupeMarker,
  setCronDedupeMarker,
  withCronLock,
} from './_shared';
import {
  buildRetainerWorkKey,
  isTemplateDueForMonth,
  resolveRetainerTargetMonth,
} from './cron-pure';

export interface WorkTrackerRetainersOptions {
  dryRun?: boolean;
  force?: boolean;
  month?: string;
  userId?: string;
}

/**
 * Generates monthly/periodic recurring retainer works in Firestore for all active users
 * with a linked `firebaseUid`. Idempotent per user + month + (templateId or clientId+workType).
 */
export async function runWorkTrackerRetainersCron(options: WorkTrackerRetainersOptions = {}) {
  const dryRun = Boolean(options.dryRun);
  const force = Boolean(options.force);
  const targetMonth = resolveRetainerTargetMonth(options.month, getAppTimezone());
  const dateAssigned = `${targetMonth}-01`;

  const lockKey = options.userId
    ? `cron:work-tracker-retainers:${targetMonth}:${options.userId}`
    : `cron:work-tracker-retainers:${targetMonth}:all`;

  return await withCronLock(lockKey, 120_000, dryRun, async () => {
    const startedAt = Date.now();
    const dbReady = await connectDB();
    if (!dbReady || mongoose.connection.readyState !== 1) {
      throw new Error('MongoDB connection is not ready');
    }

    if (options.userId && !mongoose.Types.ObjectId.isValid(options.userId)) {
      throw new Error(`Invalid userId "${options.userId}"`);
    }

    const userFilter: Record<string, any> = {
      status: 'active',
      isAccountLocked: { $ne: true },
      firebaseUid: { $exists: true, $nin: [null, ''] },
    };
    if (options.userId) {
      userFilter._id = new mongoose.Types.ObjectId(options.userId);
    }

    const linkedUsers = await User.find(userFilter)
      .select('_id name firebaseUid')
      .lean();

    if (linkedUsers.length === 0) {
      return {
        ok: true,
        dryRun,
        targetMonth,
        usersScanned: 0,
        worksCreated: 0,
        worksSkippedExisting: 0,
        durationMs: Date.now() - startedAt,
      };
    }

    // Deduplicate by firebaseUid in case multiple records ever share one
    const seenUids = new Set<string>();
    const firestore = getFirestoreDb();

    let usersProcessed = 0;
    let templatesMatched = 0;
    let worksCreated = 0;
    let worksSkippedExisting = 0;
    const perUserSummary: Array<{
      userId: string;
      firebaseUid: string;
      created: number;
      skipped: number;
    }> = [];

    for (const user of linkedUsers as any[]) {
      const uid = String(user.firebaseUid || '').trim();
      if (!uid || seenUids.has(uid)) continue;
      seenUids.add(uid);

      const userMonthlyMarker = `cron:work-tracker-retainers:done:${uid}:${targetMonth}`;
      if (!force && !dryRun && (await hasCronDedupeMarker(userMonthlyMarker))) {
        usersProcessed++;
        continue;
      }

      const userRef = firestore.collection('users').doc(uid);
      const templatesSnap = await userRef
        .collection('recurring_templates')
        .where('isActive', '==', true)
        .get();

      const dueTemplates: RecurringTemplate[] = [];
      for (const doc of templatesSnap.docs) {
        const data = doc.data() as RecurringTemplate;
        const template: RecurringTemplate = {
          ...data,
          id: data.id !== undefined ? Number(data.id) || (doc.id as any) : (doc.id as any),
        };
        if (isTemplateDueForMonth(template.frequency, targetMonth)) {
          dueTemplates.push(template);
        }
      }

      if (dueTemplates.length === 0) {
        usersProcessed++;
        continue;
      }

      templatesMatched += dueTemplates.length;

      // Query existing retainer works for dateAssigned to guarantee idempotency
      const existingSnap = await userRef
        .collection('works')
        .where('dateAssigned', '==', dateAssigned)
        .get();

      const existingTemplateIds = new Set<string>();
      const existingFingerprints = new Set<string>();

      for (const workDoc of existingSnap.docs) {
        const w = workDoc.data();
        if (!w?.isRetainer) continue;
        if (w.templateId !== undefined && w.templateId !== null) {
          existingTemplateIds.add(String(w.templateId));
        }
        existingFingerprints.add(buildRetainerWorkKey(w.clientId, w.workType, String(w.dateAssigned || dateAssigned)));
      }

      const toCreate: RecurringTemplate[] = [];
      let userSkipped = 0;

      for (const t of dueTemplates) {
        const templateKey = String(t.id);
        const fingerprint = buildRetainerWorkKey(t.clientId, t.workType, dateAssigned);
        if (existingTemplateIds.has(templateKey) || existingFingerprints.has(fingerprint)) {
          userSkipped++;
          worksSkippedExisting++;
          continue;
        }
        toCreate.push(t);
        existingTemplateIds.add(templateKey);
        existingFingerprints.add(fingerprint);
      }

      if (!dryRun && toCreate.length > 0) {
        const worksCol = userRef.collection('works');
        const BATCH_LIMIT = 400;

        for (let offset = 0; offset < toCreate.length; offset += BATCH_LIMIT) {
          const chunk = toCreate.slice(offset, offset + BATCH_LIMIT);
          const batch = firestore.batch();

          chunk.forEach((t, idx) => {
            const id = Date.now() * 1000 + Math.floor(Math.random() * 1000) + offset + idx;
            const workDoc = worksCol.doc(id.toString());
            batch.set(workDoc, {
              id,
              templateId: t.id,
              clientId: Number(t.clientId),
              workType: t.workType,
              dateAssigned,
              dateSubmitted: null,
              totalAmount: Number(t.fixedAmount),
              description: `[Auto-Generated for ${targetMonth}] ${t.description || ''}`.trim(),
              notes: '',
              isRetainer: true,
              createdAt: new Date().toISOString(),
            });
          });

          await batch.commit();
        }
      }

      if (!dryRun) {
        // Cache completion for 35 days so repeated monthly runs are zero-write no-ops
        await setCronDedupeMarker(userMonthlyMarker, 35 * 24 * 60 * 60);
      }

      worksCreated += toCreate.length;
      usersProcessed++;
      perUserSummary.push({
        userId: String(user._id),
        firebaseUid: uid,
        created: toCreate.length,
        skipped: userSkipped,
      });
    }

    const summary = {
      ok: true,
      dryRun,
      targetMonth,
      dateAssigned,
      usersScanned: usersProcessed,
      templatesMatched,
      worksCreated,
      worksSkippedExisting,
      details: perUserSummary,
      durationMs: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
    };

    console.log('[Cron:WorkTrackerRetainers]', JSON.stringify({
      dryRun,
      targetMonth,
      usersScanned: usersProcessed,
      worksCreated,
      worksSkippedExisting,
    }));

    return summary;
  });
}
