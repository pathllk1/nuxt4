import mongoose from 'mongoose';
import Party from '../../../models/Party';
import ChartOfAccounts from '../../../models/ChartOfAccounts';
import { classifyAccountType } from '../../../types/accounting';
import { resolveLedgerPostingAccount } from '../../../utils/accounting/ledger-account-resolver';
import { OpeningBalanceService } from '../../../utils/accounting/opening-balance.service';
import { requireAuthSession } from '../../../utils/auth';
import { GST_STATE_CODE_MAP } from '../../../utils/accounting/gst-address-helper';
import { isValidEmail, normalizeEmail } from '~~/shared/utils/email-validation';

export default defineEventHandler(async (event) => {
  const user = await requireAuthSession(event);
  const partyId = event.context.params?.id;

  if (!partyId || !mongoose.Types.ObjectId.isValid(partyId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid party ID' });
  }

  const body = await readBody(event) || {};
  if (!body.name) {
    throw createError({ statusCode: 400, statusMessage: 'Party name is required' });
  }

  let normalizedEmail: string | null | undefined = undefined;
  if (body.email !== undefined) {
    const rawEmail = String(body.email || '').trim();
    if (rawEmail && !isValidEmail(rawEmail)) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid email address format' });
    }
    normalizedEmail = rawEmail ? normalizeEmail(rawEmail) : null;
  }

  const firmIdObj = new mongoose.Types.ObjectId(String(user.firm_id));
  const name = String(body.name).trim();

  const prevParty = await (Party as any).findOne({
    _id: new mongoose.Types.ObjectId(partyId),
    firmId: firmIdObj
  }).lean();

  if (!prevParty) {
    throw createError({ statusCode: 404, statusMessage: 'Party not found' });
  }

  const duplicate = await (Party as any).findOne({
    firmId: firmIdObj,
    name,
    _id: { $ne: new mongoose.Types.ObjectId(partyId) }
  }).lean();
  if (duplicate) {
    throw createError({ statusCode: 400, statusMessage: 'Party with this name already exists' });
  }

  const partyType = String(body.partyType || prevParty.partyType || 'CUSTOMER').toUpperCase();
  const fallbackType = partyType === 'SUPPLIER' ? 'SUNDRY_CREDITORS' : 'SUNDRY_DEBTORS';

  const rawGstin = (body.gstin || 'UNREGISTERED').toUpperCase().trim();
  const pSc = rawGstin && /^\d{2}/.test(rawGstin) && rawGstin !== 'UNREGISTERED' ? rawGstin.substring(0, 2) : '';
  const pState = (pSc && GST_STATE_CODE_MAP[pSc]) ? GST_STATE_CODE_MAP[pSc] : (body.state || prevParty.state);
  const pStateCode = pSc || body.stateCode || prevParty.stateCode;

  const cleanGstLocations = (body.gstLocations || prevParty.gstLocations || []).map((loc: any) => {
    const locGstin = (loc.gstin || '').toUpperCase().trim();
    if (locGstin && /^\d{2}/.test(locGstin) && locGstin !== 'UNREGISTERED') {
      const sc = locGstin.substring(0, 2);
      return {
        ...loc,
        gstin: locGstin,
        stateCode: sc,
        state: GST_STATE_CODE_MAP[sc] || loc.state
      };
    }
    return loc;
  });

  const updated = await (Party as any).findOneAndUpdate(
    { _id: new mongoose.Types.ObjectId(partyId), firmId: firmIdObj },
    {
      $set: {
        name,
        gstin: rawGstin,
        contact: body.contact,
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
        state: pState,
        stateCode: pStateCode,
        address: body.address,
        pin: body.pin,
        pan: body.pan,
        gstLocations: cleanGstLocations,
        primaryGstinIndex: Number(body.primaryGstinIndex) || 0,
        partyType,
        openingBalance: parseFloat(body.openingBalance) || 0,
        balanceType: body.balanceType || prevParty.balanceType || (partyType === 'SUPPLIER' ? 'CR' : 'DR')
      }
    },
    { returnDocument: 'after', runValidators: true }
  );

  // If party name changed, rename in GL and OB
  if (prevParty.name && prevParty.name !== name) {
    await OpeningBalanceService.renameAccountHead({
      firmId: firmIdObj,
      oldHead: prevParty.name,
      newHead: name
    });
  }

  // Keep ChartOfAccounts synchronized with Party changes
  await (ChartOfAccounts as any).updateOne(
    {
      $or: [{ firm_id: firmIdObj }, { firmId: firmIdObj }],
      account_name: prevParty.name
    },
    {
      $set: {
        account_name: name,
        account_type: fallbackType,
        bs_classification: classifyAccountType(fallbackType),
        pan: body.pan ? String(body.pan).trim().toUpperCase() : null,
        gstin: body.gstin ? String(body.gstin).trim().toUpperCase() : null,
        phone: body.contact ? String(body.contact).trim() : null,
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
      }
    }
  );

  // Sync Opening Balance into GL & OpeningBalance collection
  if (body.openingBalance !== undefined) {
    const obAmount = parseFloat(body.openingBalance) || 0;
    const obBalanceType = body.balanceType || updated.balanceType || (partyType === 'SUPPLIER' ? 'CR' : 'DR');
    await OpeningBalanceService.syncOpeningBalance({
      firmId: firmIdObj,
      accountHead: updated.name,
      accountType: fallbackType,
      amount: obAmount,
      balanceType: obBalanceType,
      partyId: updated._id,
      userId: String(user._id)
    });
  }

  await resolveLedgerPostingAccount({
    firmId: firmIdObj,
    accountHead: updated.name,
    fallbackType,
    partyId: updated._id
  });

  return { success: true, message: 'Party updated successfully', data: updated };
});