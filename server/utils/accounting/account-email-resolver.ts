import mongoose from 'mongoose';
import Party from '../../models/Party';
import ChartOfAccounts from '../../models/ChartOfAccounts';
import { isValidEmail, normalizeEmail, resolveEntityEmail } from '~~/shared/utils/email-validation';

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Resolves a valid email address for an accounting head or party within a firm.
 */
export async function resolveAccountEmail(
  firmIdObj: mongoose.Types.ObjectId,
  accountHead?: string | null,
  partyId?: string | mongoose.Types.ObjectId | null
): Promise<string | null> {
  if (partyId && mongoose.Types.ObjectId.isValid(String(partyId))) {
    const byId: any = await Party.findOne({ _id: partyId, firmId: firmIdObj })
      .select('email gstLocations')
      .lean();
    const resolved = resolveEntityEmail(byId);
    if (resolved) return resolved;
  }

  const trimmedHead = String(accountHead || '').trim();
  if (!trimmedHead) return null;

  const exactRegex = new RegExp(`^${escapeRegex(trimmedHead)}$`, 'i');

  const partyByName: any = await Party.findOne({
    firmId: firmIdObj,
    name: exactRegex,
  })
    .select('email gstLocations')
    .lean();
  const fromParty = resolveEntityEmail(partyByName);
  if (fromParty) return fromParty;

  const coaDoc: any = await ChartOfAccounts.findOne({
    $or: [{ firm_id: firmIdObj }, { firmId: firmIdObj }],
    account_name: exactRegex,
  })
    .select('email')
    .lean();
  const fromCoa = normalizeEmail(coaDoc?.email);
  return fromCoa && isValidEmail(fromCoa) ? fromCoa : null;
}
