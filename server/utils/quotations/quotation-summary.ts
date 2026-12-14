import {
  computeDocumentBoqSubtotal,
  roundQuotationMoney,
  type ProseMirrorNode,
  type QuotationSummaryConfig,
} from '../../../shared/utils/quotation-doc';

export interface ResolvedQuotationTotals {
  enabled: boolean;
  currency: string;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  grandTotal: number;
  amountInWords: string;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seven' + 'ty', 'Eighty', 'Ninety'];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n] || '';
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t] || '';
}

function threeDigitWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h > 0 && rem > 0) return `${ONES[h]} Hundred ${twoDigitWords(rem)}`;
  if (h > 0) return `${ONES[h]} Hundred`;
  return twoDigitWords(rem);
}

export function indianAmountToWords(amount: number, currency = 'INR'): string {
  const safe = Math.max(0, roundQuotationMoney(amount));
  const whole = Math.floor(safe);
  const paise = Math.round((safe - whole) * 100);

  if (whole === 0 && paise === 0) {
    return `${currency === 'INR' ? 'Rupees' : currency} Zero Only`;
  }

  let rem = whole;
  const parts: string[] = [];

  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  if (crore > 0) parts.push(`${threeDigitWords(crore)} Crore`);

  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  if (lakh > 0) parts.push(`${twoDigitWords(lakh)} Lakh`);

  const thousand = Math.floor(rem / 1000);
  rem %= 1000;
  if (thousand > 0) parts.push(`${twoDigitWords(thousand)} Thousand`);

  if (rem > 0) parts.push(threeDigitWords(rem));

  const prefix = currency === 'INR' ? 'Indian Rupees' : currency;
  const wholeStr = parts.length > 0 ? `${prefix} ${parts.join(' ')}` : prefix;
  if (paise > 0) {
    return `${wholeStr} and ${twoDigitWords(paise)} Paise Only`;
  }
  return `${wholeStr} Only`;
}

export function resolveQuotationTotals(
  bodyDoc: ProseMirrorNode,
  summaryConfig?: Partial<QuotationSummaryConfig> | null
): ResolvedQuotationTotals {
  const enabled = Boolean(summaryConfig?.enabled);
  const currency = summaryConfig?.currency || 'INR';

  if (!enabled) {
    return {
      enabled: false,
      currency,
      subtotal: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
      grandTotal: 0,
      amountInWords: '',
    };
  }

  const { subtotal: boqSubtotal } = computeDocumentBoqSubtotal(bodyDoc);
  const subtotal =
    typeof summaryConfig?.subtotal_override === 'number' && Number.isFinite(summaryConfig.subtotal_override)
      ? roundQuotationMoney(summaryConfig.subtotal_override)
      : roundQuotationMoney(boqSubtotal);

  const gstMode = summaryConfig?.gst_mode || 'none';
  const gstRate = typeof summaryConfig?.gst_rate === 'number' && summaryConfig.gst_rate >= 0 ? summaryConfig.gst_rate : 18;

  let totalTax = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  let grandTotal = subtotal;

  if (typeof summaryConfig?.tax_amount === 'number' && Number.isFinite(summaryConfig.tax_amount)) {
    totalTax = roundQuotationMoney(summaryConfig.tax_amount);
  } else if (gstMode === 'intra-state' || gstMode === 'inter-state') {
    totalTax = roundQuotationMoney((subtotal * gstRate) / 100);
  }

  if (gstMode === 'intra-state') {
    cgst = roundQuotationMoney(totalTax / 2);
    sgst = roundQuotationMoney(totalTax - cgst);
  } else if (gstMode === 'inter-state') {
    igst = totalTax;
  }

  if (typeof summaryConfig?.grand_total === 'number' && Number.isFinite(summaryConfig.grand_total)) {
    grandTotal = roundQuotationMoney(summaryConfig.grand_total);
  } else if (gstMode === 'intra-state' || gstMode === 'inter-state') {
    grandTotal = roundQuotationMoney(subtotal + totalTax);
  }

  return {
    enabled: true,
    currency,
    subtotal,
    cgst,
    sgst,
    igst,
    totalTax,
    grandTotal,
    amountInWords: summaryConfig?.amount_in_words !== false ? indianAmountToWords(grandTotal, currency) : '',
  };
}
