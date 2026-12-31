import { createError, type H3Event } from 'h3';
import Firm from '../../models/Firm';
import type { IUser } from '../../models/User';
import { connectDB } from '../../plugins/mongodb';

const ALLOWED_FIRM_GRADES = new Set(['Owner', 'Admin']);
const FIRM_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export interface WebSyncActor {
  userId: string;
  email: string;
  name: string;
  role: 'superadmin' | 'standard';
  userDoc: IUser;
}

export interface AuthorizedFirm {
  firmId: string;
  name: string;
  code: string | null;
  gstNumber: string | null;
  status: string;
  accessGrade: string;
}

/**
 * Reuses the untouched auth.global.ts session context (event.context.userDoc).
 * Never alters or bypasses the existing authentication middleware.
 */
export const requireWebSyncUser = (event: H3Event): WebSyncActor => {
  const userDoc = event.context.userDoc as IUser | undefined;
  if (!userDoc || !userDoc._id) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      message: 'Authentication required for Web Sync.',
    });
  }

  if (userDoc.role !== 'superadmin' && userDoc.status !== 'active') {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden',
      message: 'Account must be active to perform Web Sync.',
    });
  }

  return {
    userId: userDoc._id.toString(),
    email: String(userDoc.email || '').trim().toLowerCase(),
    name: String(userDoc.name || '').trim(),
    role: userDoc.role,
    userDoc,
  };
};

export const assertValidFirmId = (raw: unknown): string => {
  const firmId = typeof raw === 'string' ? raw.trim() : '';
  if (!FIRM_ID_REGEX.test(firmId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Invalid firmId format. Expected a 24-character firm identifier.',
    });
  }
  return firmId;
};

/**
 * Lists ONLY the firms this user may administer via Web Sync:
 * - superadmin: all non-rejected firms
 * - standard:   ONLY firms where membership grade is 'Owner' or 'Admin'
 */
export const getAuthorizedWebSyncFirms = async (actor: WebSyncActor): Promise<AuthorizedFirm[]> => {
  await connectDB();

  if (actor.role === 'superadmin') {
    const firms = await Firm.find({ status: { $ne: 'rejected' } })
      .select('_id name code gst_number status')
      .sort({ name: 1 })
      .lean() as any[];

    return firms.map((f) => ({
      firmId: f._id.toString(),
      name: String(f.name || ''),
      code: f.code ? String(f.code) : null,
      gstNumber: f.gst_number ? String(f.gst_number) : null,
      status: String(f.status || 'approved'),
      accessGrade: 'superadmin',
    }));
  }

  const allowedEntries = new Map<string, string>();
  for (const membership of actor.userDoc.firms || []) {
    const grade = String(membership.grade || '');
    if (!ALLOWED_FIRM_GRADES.has(grade)) continue;
    const rawFirm = membership.firm as any;
    const fid = rawFirm?._id ? rawFirm._id.toString() : String(rawFirm || '').trim();
    if (FIRM_ID_REGEX.test(fid)) {
      allowedEntries.set(fid, grade);
    }
  }

  if (allowedEntries.size === 0) {
    return [];
  }

  const firms = await Firm.find({
    _id: { $in: Array.from(allowedEntries.keys()) },
    status: { $ne: 'rejected' },
  })
    .select('_id name code gst_number status')
    .sort({ name: 1 })
    .lean() as any[];

  return firms.map((f) => ({
    firmId: f._id.toString(),
    name: String(f.name || ''),
    code: f.code ? String(f.code) : null,
    gstNumber: f.gst_number ? String(f.gst_number) : null,
    status: String(f.status || 'approved'),
    accessGrade: allowedEntries.get(f._id.toString()) || 'Admin',
  }));
};

/**
 * Hard authorization gate for any firm-scoped Web Sync endpoint.
 * Enforces firm-level Owner/Admin membership (or superadmin) strictly on the server.
 */
export const requireWebSyncFirmAdmin = async (
  event: H3Event,
  rawFirmId: unknown
): Promise<{ actor: WebSyncActor; firm: AuthorizedFirm }> => {
  const actor = requireWebSyncUser(event);
  const firmId = assertValidFirmId(rawFirmId);

  const authorized = await getAuthorizedWebSyncFirms(actor);
  const firm = authorized.find((f) => f.firmId === firmId);
  if (!firm) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden',
      message: 'Web Sync requires firm-level Owner or Admin access for this firm.',
    });
  }

  return { actor, firm };
};
