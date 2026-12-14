import Ledger from '../../models/Ledger';
import ChartOfAccounts from '../../models/ChartOfAccounts';
import {
  classifyAccountType,
  PARTY_CONTROL_ACCOUNT_TYPES,
  PARTY_REQUIRED_ACCOUNT_TYPES,
} from '../../types/accounting';

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeLedgerAccountHead(value: string | null | undefined, fallback = 'Other Charges') {
  const normalized = String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  return normalized || fallback;
}

export async function resolveLedgerPostingAccount(params: {
  firmId: any;
  accountHead: string;
  fallbackType: string;
  partyId?: any;
  session?: any;
}) {
  const { firmId, accountHead, fallbackType, partyId = null, session = null } = params;

  const normalizedHead = normalizeLedgerAccountHead(accountHead);
  const escapedHead = escapeRegex(normalizedHead);
  const requestedType = String(fallbackType || '').trim().toUpperCase();
  if (!requestedType) {
    throw new Error(`[LedgerAccountResolver] Missing account classification for "${normalizedHead}".`);
  }

  let resolvedHead = normalizedHead;
  let resolvedType = requestedType;

  // 1. Authoritative check against ChartOfAccounts
  const coaExists = await ChartOfAccounts.findOne({
    $or: [{ firm_id: firmId }, { firmId: firmId }],
    account_name: { $regex: `^${escapedHead}$`, $options: 'i' },
  } as any).session(session || null).lean();

  if (coaExists) {
    resolvedHead = (coaExists as any).account_name || normalizedHead;
    const coaType = String((coaExists as any).account_type || '').trim().toUpperCase();
    if (!coaType) {
      throw new Error(`[LedgerAccountResolver] ChartOfAccounts entry "${resolvedHead}" is missing account_type.`);
    }
    // Preserve explicit transaction-role control account type (AR SUNDRY_DEBTORS vs AP SUNDRY_CREDITORS)
    // when a party acts in both roles (e.g. Sales to a Supplier, Purchase from a Customer, or BOTH).
    if (PARTY_REQUIRED_ACCOUNT_TYPES.has(requestedType) && PARTY_CONTROL_ACCOUNT_TYPES.has(coaType)) {
      resolvedType = requestedType;
    } else {
      resolvedType = coaType;
    }
  } else {
    // 2. If not in COA, check if an existing ledger entry exists for head
    const baseFilter: any = {
      $or: [{ firmId }, { firm_id: firmId }],
      accountHead: { $regex: `^${escapedHead}$`, $options: 'i' },
    };

    const queryOptions: any = { sort: { updatedAt: -1, createdAt: -1 } };
    if (session) queryOptions.session = session;

    const filter = partyId
      ? { ...baseFilter, partyId }
      : { ...baseFilter, partyId: null };

    const existing = await Ledger.findOne(filter, 'accountHead accountType', queryOptions).lean();
    if (existing) {
      resolvedHead = (existing as any).accountHead || normalizedHead;
      const existingType = String((existing as any).accountType || '').trim().toUpperCase();
      if (existingType) {
        if (PARTY_REQUIRED_ACCOUNT_TYPES.has(requestedType) && PARTY_CONTROL_ACCOUNT_TYPES.has(existingType)) {
          resolvedType = requestedType;
        } else {
          resolvedType = existingType;
        }
      }
    }

    // Provision in ChartOfAccounts with canonical bs_classification (fail loudly on error)
    try {
      await ChartOfAccounts.create([{
        firm_id: firmId,
        firmId: firmId,
        account_name: resolvedHead,
        account_type: resolvedType,
        bs_classification: classifyAccountType(resolvedType),
        is_system: true,
        is_active: true,
      }], session ? { session } : undefined);
    } catch (createErr: any) {
      if (createErr?.code === 11000) {
        const retry = await ChartOfAccounts.findOne({
          $or: [{ firm_id: firmId }, { firmId: firmId }],
          account_name: { $regex: `^${escapedHead}$`, $options: 'i' },
        } as any).session(session || null).lean();
        if (retry) {
          resolvedHead = (retry as any).account_name || resolvedHead;
          const retryType = String((retry as any).account_type || '').trim().toUpperCase();
          if (retryType && !(PARTY_REQUIRED_ACCOUNT_TYPES.has(requestedType) && PARTY_CONTROL_ACCOUNT_TYPES.has(retryType))) {
            resolvedType = retryType;
          }
        } else {
          throw createErr;
        }
      } else {
        throw createErr;
      }
    }
  }

  return {
    accountHead: resolvedHead,
    accountType: resolvedType,
  };
}
