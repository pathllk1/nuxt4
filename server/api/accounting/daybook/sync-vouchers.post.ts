import { defineEventHandler, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import Party from '../../../models/Party';
import Bill from '../../../models/Bill';
import { lookupCachedGstinsBatch } from '../../../utils/gstin-cache';
import { extractGstDetails } from '../../../utils/accounting/gst-address-helper';
import { requireAuthSession } from '../../../utils/auth';
import { connectDB } from '../../../plugins/mongodb';

export default defineEventHandler(async (event) => {
  const user = await requireAuthSession(event);
  const body = await readBody(event) || {};
  const { vouchers } = body;

  if (!Array.isArray(vouchers) || vouchers.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'No vouchers provided for verification.' });
  }

  await connectDB();

  const firmIdObj = new mongoose.Types.ObjectId(String(user.firm_id));

  // 1. Extract Unique GSTINs, PANs, and Voucher Numbers
  const uniqueGstins = Array.from(
    new Set(
      vouchers
        .map((v: any) => String(v.gstin || '').trim().toUpperCase())
        .filter((g: string) => g && g !== 'UNREGISTERED' && g.length === 15)
    )
  );

  const uniquePans = Array.from(
    new Set(
      uniqueGstins.map((g) => g.substring(2, 12)).filter((p) => p && p.length === 10)
    )
  );

  const voucherNumbers = Array.from(
    new Set(
      vouchers
        .map((v: any) => String(v.voucherNumber || '').trim())
        .filter(Boolean)
    )
  );

  // 2. Query Existing Parties in this Firm
  const existingParties = await Party.find({
    firmId: firmIdObj,
    $or: [
      { gstin: { $in: uniqueGstins } },
      { pan: { $in: uniquePans } },
      { 'gstLocations.gstin': { $in: uniqueGstins } }
    ]
  }).lean();

  const partyByGstinMap = new Map<string, any>();
  const partyByPanMap = new Map<string, any>();

  existingParties.forEach((p: any) => {
    if (p.gstin && p.gstin !== 'UNREGISTERED') {
      partyByGstinMap.set(p.gstin.toUpperCase(), p);
    }
    if (Array.isArray(p.gstLocations)) {
      p.gstLocations.forEach((loc: any) => {
        if (loc.gstin) {
          partyByGstinMap.set(loc.gstin.toUpperCase(), p);
        }
      });
    }
    if (p.pan) {
      partyByPanMap.set(p.pan.toUpperCase(), p);
    }
  });

  // 3. Batch Query Cached GSTINs (MongoDB GstinCache + Upstash Redis)
  const resolvedGstMap = await lookupCachedGstinsBatch(uniqueGstins);

  // 4. Query Existing Bills in this Firm
  const existingBills = await Bill.find({
    firmId: firmIdObj,
    bno: { $in: voucherNumbers },
    btype: 'SALES',
    status: { $ne: 'CANCELLED' }
  })
    .select('_id bno bdate netTotal status partyName partyGstin')
    .lean();

  const existingBillMap = new Map<string, any>();
  existingBills.forEach((b: any) => {
    if (b.bno) {
      existingBillMap.set(String(b.bno).trim().toUpperCase(), b);
    }
  });

  // 5. Build Master Party Verification Map (using Party Master + Cached GST Portal records)
  const partiesResult: Record<string, any> = {};

  uniqueGstins.forEach((gstin) => {
    const pan = gstin.substring(2, 12);
    const existingParty = partyByGstinMap.get(gstin) || partyByPanMap.get(pan);

    // Get GSTIN details from cache (MongoDB / Upstash Redis)
    const rawGstData = resolvedGstMap.get(gstin);
    const gstDetails = rawGstData ? extractGstDetails(rawGstData, gstin) : null;

    const verifiedName = gstDetails?.tradeName || gstDetails?.legalName || existingParty?.name || '';
    const legalName = gstDetails?.legalName || '';
    const tradeName = gstDetails?.tradeName || '';
    const isGstVerified = !!(gstDetails?.tradeName || gstDetails?.legalName);

    partiesResult[gstin] = {
      partyExists: !!existingParty,
      partyId: existingParty?._id?.toString() || null,
      partyNameInDb: existingParty?.name || null,
      verifiedName: verifiedName || null,
      tradeName,
      legalName,
      gstStatus: gstDetails?.status || (existingParty ? 'ACTIVE' : 'UNKNOWN'),
      state: gstDetails?.state || existingParty?.state || '',
      address: gstDetails?.address || existingParty?.address || '',
      isGstVerified,
      requiresCaptcha: !isGstVerified
    };
  });

  // 7. Build Master Bill Verification Map
  const billsResult: Record<string, any> = {};
  voucherNumbers.forEach((vNo) => {
    const norm = vNo.trim().toUpperCase();
    const existing = existingBillMap.get(norm);
    if (existing) {
      billsResult[vNo] = {
        billExists: true,
        billId: existing._id.toString(),
        bno: existing.bno,
        bdate: existing.bdate,
        netTotal: existing.netTotal,
        status: existing.status
      };
    } else {
      billsResult[vNo] = {
        billExists: false,
        billId: null
      };
    }
  });

  // 8. Calculate Overall Stats
  const existingBillsCount = Object.values(billsResult).filter((b: any) => b.billExists).length;
  const newBillsCount = voucherNumbers.length - existingBillsCount;
  const existingPartiesCount = Object.values(partiesResult).filter((p: any) => p.partyExists).length;
  const newPartiesCount = uniqueGstins.length - existingPartiesCount;

  return {
    success: true,
    parties: partiesResult,
    bills: billsResult,
    stats: {
      totalVouchers: voucherNumbers.length,
      existingBillsCount,
      newBillsCount,
      totalGstins: uniqueGstins.length,
      existingPartiesCount,
      newPartiesCount
    }
  };
});
