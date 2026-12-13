<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAccounting } from '@/composables/useAccounting';
import { useApi } from '@/utils/api';
import StatementModal from '@/components/accounting/StatementModal.vue';
import YearEndClosingModal from '@/components/accounting/YearEndClosingModal.vue';
import SLGLAuditModal from '@/components/accounting/SLGLAuditModal.vue';
import EmailDocumentModal, { type EmailDocumentSendContext } from '@/components/accounting/EmailDocumentModal.vue';

const router = useRouter();
const api = useApi();
const { trialBalance, fetchTrialBalance, exportProfitLossPdf, exportBalanceSheetPdf, exportProfitLossExcel, exportBalanceSheetExcel, loading, error } = useAccounting();

const showYearEndModal = ref(false);
const showSlglModal = ref(false);
const showStatementEmailModal = ref(false);
const slglReport = ref<any>(null);
const slglLoading = ref(false);

const activeStatementTitle = computed(() => (activeTab.value === 'bs' ? 'Balance Sheet' : 'Profit & Loss Statement'));
const activeStatementAttachment = computed(() => (activeTab.value === 'bs' ? 'Balance_Sheet.pdf' : 'Profit_and_Loss.pdf'));
const sendFinancialStatementEmail = async (ctx: EmailDocumentSendContext) => {
  return api.post('/accounting/statements/email', {
    ...ctx.smtp,
    statementType: activeTab.value === 'bs' ? 'BS' : 'PL',
    fromDate: fromDate.value || undefined,
    toDate: toDate.value || undefined,
    to: ctx.to,
    cc: ctx.cc,
    subject: ctx.subject,
    message: ctx.message,
  });
};

const fetchSlGlReconcile = async () => {
  slglLoading.value = true;
  try {
    const res = await api.get('/accounting/audit/sl-gl-reconcile' + (toDate.value ? `?toDate=${toDate.value}` : ''));
    if (res.success && res.data) {
      slglReport.value = res.data;
    }
  } catch (e) {
    console.warn('SL-GL check notice:', e);
  } finally {
    slglLoading.value = false;
  }
};

const exportLoading = ref(false);
const onExportPDF = async () => {
  exportLoading.value = true;
  try {
    const params: { fromDate?: string; toDate?: string } = {};
    if (fromDate.value) params.fromDate = fromDate.value;
    if (toDate.value) params.toDate = toDate.value;
    
    if (activeTab.value === 'pl') {
      await exportProfitLossPdf(params);
    } else {
      await exportBalanceSheetPdf(params);
    }
  } catch (err: any) {
    console.error('Failed to export PDF:', err);
  } finally {
    exportLoading.value = false;
  }
};

const onExportExcel = async () => {
  exportLoading.value = true;
  try {
    const params: { fromDate?: string; toDate?: string } = {};
    if (fromDate.value) params.fromDate = fromDate.value;
    if (toDate.value) params.toDate = toDate.value;
    
    if (activeTab.value === 'pl') {
      await exportProfitLossExcel(params);
    } else {
      await exportBalanceSheetExcel(params);
    }
  } catch (err: any) {
    console.error('Failed to export Excel:', err);
  } finally {
    exportLoading.value = false;
  }
};

const activeTab = ref('pl');
const fromDate = ref('');
const toDate = ref(new Date().toISOString().split('T')[0]);

const loadData = async () => {
  const params: { fromDate?: string; toDate?: string } = {};
  if (fromDate.value) params.fromDate = fromDate.value;
  if (toDate.value) params.toDate = toDate.value;
  await Promise.all([
    fetchTrialBalance(params),
    fetchSlGlReconcile()
  ]);
};

const clearFilters = async () => {
  fromDate.value = '';
  toDate.value = new Date().toISOString().split('T')[0];
  await loadData();
};

const formatINR = (n: number) => {
  const frac = Math.abs(n) >= 100000 ? 0 : 2;
  return '₹ ' + new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: frac,
    maximumFractionDigits: frac
  }).format(n);
};

const formatPercent = (v: number) => {
  return `${(Number.isFinite(v) ? Math.abs(v) : 0).toFixed(1)}%`;
};

const isCOGS = (head: string, type: string) => {
  if (type === 'COGS' || type === 'DIRECT_EXPENSE' || type === 'CASUAL_LABOR') return true;
  const h = head.toLowerCase();
  return ['cogs', 'cost of goods', 'purchase', 'inventory'].some(k => h.includes(k)) && (type === 'EXPENSE' || type === 'COGS' || type === 'DIRECT_EXPENSE' || type === 'CASUAL_LABOR');
};

const isStock = (head: string) => {
  const h = head.toLowerCase();
  return ['inventory', 'stock'].some(k => h.includes(k));
};

const isGSTRec = (head: string) => {
  const h = head.toLowerCase();
  return ['gst', 'cgst', 'sgst', 'igst', 'tax receivable', 'input credit', 'input tax'].some(k => h.includes(k));
};

const isIncomeType = (type: string) => ['INCOME', 'DIRECT_INCOME', 'INDIRECT_INCOME'].includes(type?.toUpperCase() || '');
const isExpenseType = (type: string) => ['EXPENSE', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'COGS', 'CASUAL_LABOR'].includes(type?.toUpperCase() || '');

const plModel = computed(() => {
  const plAccounts = trialBalance.value.filter(a => 
    ['INCOME', 'DIRECT_INCOME', 'INDIRECT_INCOME', 'EXPENSE', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'COGS', 'GENERAL', 'CASUAL_LABOR'].includes(a.accountType)
  ).map(a => {
    const netDr = a.totalDebit - a.totalCredit;
    const netCr = a.totalCredit - a.totalDebit;
    return {
      head: a.accountHead,
      type: a.accountType,
      netDr,
      netCr
    };
  });

  const income = plAccounts.filter(a => isIncomeType(a.type));
  const expense = plAccounts.filter(a => isExpenseType(a.type));
  const general = plAccounts.filter(a => a.type === 'GENERAL');

  const cogs = expense.filter(a => isCOGS(a.head, a.type));
  const opex = expense.filter(a => !isCOGS(a.head, a.type));

  const crIncome = income.filter(a => a.netCr >= 0);
  const drContraIncome = income.filter(a => a.netCr < 0);
  const drCOGS = cogs.filter(a => a.netCr <= 0);
  const crCOGS = cogs.filter(a => a.netCr > 0);
  const drOpex = opex.filter(a => a.netCr <= 0);
  const crOpex = opex.filter(a => a.netCr > 0);
  const crGeneral = general.filter(a => a.netCr >= 0);
  const drGeneral = general.filter(a => a.netCr < 0);

  const sumDrCOGS = drCOGS.reduce((s, a) => s + Math.abs(a.netCr), 0);
  const sumCrCOGS = crCOGS.reduce((s, a) => s + a.netCr, 0);
  const sumDrOpex = drOpex.reduce((s, a) => s + Math.abs(a.netCr), 0);
  const sumCrOpex = crOpex.reduce((s, a) => s + a.netCr, 0);
  const sumDrGeneral = drGeneral.reduce((s, a) => s + Math.abs(a.netCr), 0);
  const sumCrGeneral = crGeneral.reduce((s, a) => s + a.netCr, 0);
  const sumContraExpense = sumCrCOGS + sumCrOpex;

  const totalRevenueCr = crIncome.reduce((s, a) => s + a.netCr, 0);
  const totalContraInc = drContraIncome.reduce((s, a) => s + Math.abs(a.netCr), 0);
  const totalCOGS = sumDrCOGS - sumCrCOGS;
  const totalOpex = sumDrOpex - sumCrOpex;
  const totalGeneralNet = sumCrGeneral - sumDrGeneral;

  const effectiveRevenue = totalRevenueCr - totalContraInc;
  const grossProfit = effectiveRevenue - totalCOGS;
  const netProfit = grossProfit - totalOpex + totalGeneralNet;
  const gpMargin = effectiveRevenue ? (grossProfit / effectiveRevenue) * 100 : 0;
  const npMargin = effectiveRevenue ? (netProfit / effectiveRevenue) * 100 : 0;

  // The Debit side T-table displays drCOGS, drContraIncome, drOpex, drGeneral
  const drItems = sumDrCOGS + totalContraInc + sumDrOpex + sumDrGeneral;

  // The Credit side T-table displays crIncome, crGeneral, and contra expense credit balances (crCOGS + crOpex)
  const crItems = totalRevenueCr + sumCrGeneral + sumContraExpense;

  const casualLaborAccounts = drCOGS.filter(a => a.type === 'CASUAL_LABOR');
  const casualLaborTotal = casualLaborAccounts.reduce((s, a) => s + Math.abs(a.netCr), 0);
  const directCogsAccounts = drCOGS.filter(a => a.type !== 'CASUAL_LABOR');

  const drGrand = drItems + Math.max(netProfit, 0);
  const crGrand = crItems + Math.max(-netProfit, 0);

  return {
    crIncome, drContraIncome, drCOGS, crCOGS, drOpex, crOpex, crGeneral, drGeneral,
    casualLaborAccounts, casualLaborTotal, directCogsAccounts,
    totalRevenueCr, totalContraInc, effectiveRevenue,
    totalCOGS, totalOpex, totalGeneralNet,
    sumDrCOGS, sumCrCOGS, sumDrOpex, sumCrOpex, sumContraExpense, sumCrGeneral,
    grossProfit, netProfit, gpMargin, npMargin,
    drGrand, crGrand,
    isEmpty: plAccounts.length === 0
  };
});

const isCasualLaborExpanded = ref(false);

const isAssetType = (type: string) => ['ASSET', 'FIXED_ASSETS', 'LOANS_ADVANCES'].includes(type?.toUpperCase() || '');
const isDebtorType = (type: string) => ['DEBTOR', 'SUNDRY_DEBTORS', 'RECEIVABLE'].includes(type?.toUpperCase() || '');
const isCreditorType = (type: string) => ['CREDITOR', 'SUNDRY_CREDITORS', 'PAYABLE', 'TRANSPORTER'].includes(type?.toUpperCase() || '');
const isCashBankType = (type: string) => ['CASH', 'BANK', 'BANK_ACCOUNT'].includes(type?.toUpperCase() || '');

const isDebtorsExpanded = ref(false);
const isCreditorsExpanded = ref(false);

const bsModel = computed(() => {
  const bsAccounts = trialBalance.value.filter(a => 
    ['ASSET', 'LIABILITY', 'DEBTOR', 'SUNDRY_DEBTORS', 'RECEIVABLE', 'CREDITOR', 'SUNDRY_CREDITORS', 'PAYABLE', 'CASH', 'BANK', 'BANK_ACCOUNT', 'CAPITAL', 'LABOR_LEADER', 'TRANSPORTER', 'STAFF', 'LOANS_BORROWINGS', 'LOANS_ADVANCES', 'DUTIES_AND_TAXES', 'FIXED_ASSETS'].includes(a.accountType)
  ).map(a => {
    const netDr = a.totalDebit - a.totalCredit;
    const netCr = a.totalCredit - a.totalDebit;
    return {
      head: a.accountHead,
      type: a.accountType,
      netDr,
      netCr
    };
  });

  const assetsRaw = bsAccounts.filter(a => ['ASSET', 'CASH', 'BANK', 'BANK_ACCOUNT', 'DEBTOR', 'SUNDRY_DEBTORS', 'RECEIVABLE', 'FIXED_ASSETS', 'LOANS_ADVANCES', 'DUTIES_AND_TAXES'].includes(a.type));
  const liabilitiesRaw = bsAccounts.filter(a => ['LIABILITY', 'PAYABLE', 'CREDITOR', 'SUNDRY_CREDITORS', 'LABOR_LEADER', 'CAPITAL', 'TRANSPORTER', 'STAFF', 'LOANS_BORROWINGS', 'DUTIES_AND_TAXES'].includes(a.type));

  // Dynamic Opening Balance Contra
  const diffObAccount = bsAccounts.find(a =>
    a.head === 'Difference in Opening Balances' || a.head === 'Opening Balance'
  );
  const diffObNet = diffObAccount ? diffObAccount.netCr : 0;
  const diffObCr = diffObNet > 0 ? diffObNet : 0;
  const diffObDr = diffObNet < 0 ? Math.abs(diffObNet) : 0;

  const isDiffOb = (head: string) => head === 'Difference in Opening Balances' || head === 'Opening Balance';

  const stockAssets = assetsRaw.filter(a => isStock(a.head) && a.netDr > 0);
  const gstAssets = assetsRaw.filter(a => !isStock(a.head) && (isGSTRec(a.head) || a.type === 'DUTIES_AND_TAXES') && a.netDr > 0);
  const otherAssets = assetsRaw.filter(a => !isStock(a.head) && !isGSTRec(a.head) && a.type !== 'DUTIES_AND_TAXES' && isAssetType(a.type) && !isDiffOb(a.head) && a.netDr > 0);
  const debtors = assetsRaw.filter(a => isDebtorType(a.type) && a.netDr > 0);
  const cashBank = assetsRaw.filter(a => isCashBankType(a.type) && a.netDr > 0);
  const liabilityDebitBalances = liabilitiesRaw.filter(a => !isDiffOb(a.head) && a.type !== 'DUTIES_AND_TAXES' && a.netDr > 0);

  const totalStock = stockAssets.reduce((s, a) => s + a.netDr, 0);
  const totalGST = gstAssets.reduce((s, a) => s + a.netDr, 0);
  const totalOtherA = otherAssets.reduce((s, a) => s + a.netDr, 0);
  const totalDebtors = debtors.reduce((s, a) => s + a.netDr, 0);
  const totalCashBank = cashBank.reduce((s, a) => s + a.netDr, 0);
  const totalLiabilityDebitBalances = liabilityDebitBalances.reduce((s, a) => s + a.netDr, 0);

  const totalAssets = totalStock + totalGST + totalOtherA + totalDebtors + totalCashBank + totalLiabilityDebitBalances + diffObDr;

  const liabilities = liabilitiesRaw.filter(a => ['LIABILITY', 'LABOR_LEADER', 'STAFF', 'LOANS_BORROWINGS', 'DUTIES_AND_TAXES'].includes(a.type) && a.netCr > 0);
  const creditors = liabilitiesRaw.filter(a => isCreditorType(a.type) && a.netCr > 0);
  const assetCreditBalances = assetsRaw.filter(a => isAssetType(a.type) && !isDiffOb(a.head) && a.netCr > 0);
  const debtorCreditBalances = assetsRaw.filter(a => isDebtorType(a.type) && a.netCr > 0);
  const cashBankCreditBalances = assetsRaw.filter(a => isCashBankType(a.type) && a.netCr > 0);

  const totalLiab = liabilities.reduce((s, a) => s + a.netCr, 0);
  const totalCred = creditors.reduce((s, a) => s + a.netCr, 0);
  const totalAssetCreditBalances = assetCreditBalances.reduce((s, a) => s + a.netCr, 0);
  const totalDebtorCreditBalances = debtorCreditBalances.reduce((s, a) => s + a.netCr, 0);
  const totalCashBankCreditBalances = cashBankCreditBalances.reduce((s, a) => s + a.netCr, 0);

  const totalExtLib = totalLiab + totalCred + totalAssetCreditBalances + totalDebtorCreditBalances + totalCashBankCreditBalances;

  const netProfit = plModel.value.netProfit;
  const capital = totalAssets - totalExtLib - netProfit;
  const totalLiabSide = totalExtLib + capital + netProfit;

  const balanced = Math.abs(totalAssets - totalLiabSide) < 0.02;

  const currentAssets = totalStock + totalGST + totalOtherA + totalDebtors + totalCashBank;
  const currentLiabilities = totalLiab + totalCred + totalDebtorCreditBalances + totalCashBankCreditBalances;
  const currentRatio = currentLiabilities > 0 ? (currentAssets / currentLiabilities) : (currentAssets > 0 ? 99 : 0);
  const quickRatio = currentLiabilities > 0 ? ((currentAssets - totalStock) / currentLiabilities) : (currentAssets - totalStock > 0 ? 99 : 0);
  const workingCapital = currentAssets - currentLiabilities;

  const assetSideCount = stockAssets.length + gstAssets.length + otherAssets.length + debtors.length + cashBank.length + liabilityDebitBalances.length + (diffObDr > 0 ? 1 : 0);
  const liabilitySideCount = liabilities.length + creditors.length + assetCreditBalances.length + debtorCreditBalances.length + cashBankCreditBalances.length + (diffObCr > 0 ? 1 : 0);

  return {
    stockAssets, gstAssets, otherAssets, debtors, cashBank, liabilityDebitBalances,
    totalStock, totalGST, totalOtherA, totalDebtors, totalCashBank, totalLiabilityDebitBalances, totalAssets,
    liabilities, creditors, assetCreditBalances, debtorCreditBalances, cashBankCreditBalances,
    totalLiab, totalCred, totalAssetCreditBalances, totalDebtorCreditBalances, totalCashBankCreditBalances, totalExtLib,
    capital, netProfit, diffObCr, diffObDr,
    currentAssets, currentLiabilities, currentRatio, quickRatio, workingCapital,
    assetSideCount, liabilitySideCount,
    totalLiabSide, balanced,
    isEmpty: bsAccounts.length === 0
  };
});

const showStatementModal = ref(false);
const selectedAccountHead = ref('');

const triggerPrint = () => {
  window.print();
};

const viewLedger = (head: string) => {
  selectedAccountHead.value = head;
  showStatementModal.value = true;
};

onMounted(loadData);
</script>

<template>
  <div class="p-4 py-3 max-w-[1600px] mx-auto space-y-3 print:p-0 print:space-y-2">
    <!-- Header -->
    <div class="flex justify-between items-end mb-1 print:hidden">
      <div>
        <div class="flex items-center gap-2 mb-0.5">
           <span class="w-2.5 h-2.5 rounded-full bg-violet-500 animate-pulse"></span>
           <span class="text-[9px] font-black text-violet-600 dark:text-violet-400 uppercase tracking-widest leading-none">Accounting Reports</span>
        </div>
        <h1 class="text-xl font-black tracking-tight uppercase text-gray-900 dark:text-white leading-none">Financial Statements</h1>
        <p class="text-[10px] text-slate-500 dark:text-zinc-400 font-bold mt-1">Profit &amp; Loss Statement and Balance Sheet</p>
      </div>
      
      <!-- Date Filters & Actions -->
      <div class="flex items-center gap-2">
        <div class="flex items-center gap-1.5 mr-1">
          <span class="text-[9px] font-black uppercase text-slate-400 dark:text-zinc-500 ml-1">From</span>
          <UInput type="date" v-model="fromDate" size="sm" class="w-36" />
          <span class="text-[9px] font-black uppercase text-slate-400 dark:text-zinc-500 ml-1">To</span>
          <UInput type="date" v-model="toDate" size="sm" class="w-36" />
        </div>
        <UButton color="primary" label="Apply" size="sm" class="font-bold text-xs h-8" @click="loadData" />
        <UButton color="neutral" variant="ghost" label="Reset" size="sm" class="font-bold text-xs h-8" @click="clearFilters" />
        <UButton 
          color="success" 
          variant="outline" 
          icon="i-heroicons-arrow-down-tray"
          label="PDF"
          size="sm"
          class="font-bold text-xs h-8"
          :loading="exportLoading"
          @click="onExportPDF"
        />
        <UButton 
          color="success" 
          variant="outline" 
          icon="i-heroicons-arrow-down-tray"
          label="Excel"
          size="sm"
          class="font-bold text-xs h-8"
          :loading="exportLoading"
          @click="onExportExcel"
        />
        <UButton 
          color="info" 
          variant="outline" 
          icon="i-heroicons-envelope"
          label="Email PDF"
          size="sm"
          class="font-bold text-xs h-8 cursor-pointer"
          :disabled="loading"
          @click="showStatementEmailModal = true"
        />
        <UButton 
          color="primary" 
          variant="solid" 
          icon="i-heroicons-printer"
          label="Print"
          size="sm"
          class="font-bold text-xs h-8"
          @click="triggerPrint"
        />
        <UButton 
          color="warning" 
          variant="outline" 
          icon="i-heroicons-lock-closed"
          label="Year-End Close"
          size="sm"
          class="font-bold text-xs h-8"
          @click="showYearEndModal = true"
        />
        <UButton 
          color="neutral" 
          variant="outline" 
          icon="i-heroicons-arrow-left"
          label="Dashboard"
          size="sm"
          class="font-bold text-xs h-8"
          @click="router.push('/accounting')"
        />
      </div>
    </div>

    <!-- Print Header Information -->
    <div class="hidden print:block mb-4 space-y-1">
      <h1 class="text-xl font-black uppercase tracking-tight">Financial Statements</h1>
      <p class="text-[10px] text-slate-500 font-medium">Profit &amp; Loss Statement and Balance Sheet</p>
      <p v-if="fromDate || toDate" class="text-[10px] font-bold text-violet-600">
        Period: {{ fromDate ? formatDate(fromDate, '') : 'Beginning' }} to {{ formatDate(toDate, '') }}
      </p>
    </div>

    <!-- Tab Selection & SL-GL Parity Badge -->
    <div class="flex flex-wrap items-center justify-between gap-3 print:hidden">
      <div class="flex items-center gap-1 bg-white dark:bg-zinc-900 p-1 rounded-xl border border-gray-100 dark:border-zinc-800 shadow-sm w-fit">
        <UButton 
          :variant="activeTab === 'pl' ? 'solid' : 'ghost'"
          :color="activeTab === 'pl' ? 'primary' : 'neutral'"
          size="sm"
          class="font-black text-[10px] uppercase tracking-wider rounded-lg px-4"
          label="Profit & Loss"
          @click="activeTab = 'pl'"
        />
        <UButton 
          :variant="activeTab === 'bs' ? 'solid' : 'ghost'"
          :color="activeTab === 'bs' ? 'primary' : 'neutral'"
          size="sm"
          class="font-black text-[10px] uppercase tracking-wider rounded-lg px-4"
          label="Balance Sheet"
          @click="activeTab = 'bs'"
        />
      </div>

      <!-- SL-GL Parity Indicator Badge (Clickable for Audit Modal) -->
      <button 
        v-if="slglReport" 
        type="button"
        @click="showSlglModal = true"
        class="flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold shadow-sm transition-all hover:scale-105 active:scale-95 cursor-pointer select-none" 
        :class="slglReport.overallStatus === 'HEALTHY' ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100' : 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-100'"
        title="Click to view detailed SL-GL reconciliation report"
      >
        <UIcon :name="slglReport.overallStatus === 'HEALTHY' ? 'i-heroicons-shield-check' : 'i-heroicons-shield-exclamation'" class="w-4 h-4 shrink-0" />
        <span class="text-[11px] font-black uppercase tracking-wider">
          {{ slglReport.overallStatus === 'HEALTHY' ? 'SL-GL Parity: Matched' : 'SL-GL: Drift Detected' }}
        </span>
        <span v-if="slglReport.untaggedVoucherCount > 0" class="text-[10px] opacity-75 font-mono">
          ({{ slglReport.untaggedVoucherCount }} untagged)
        </span>
        <UIcon name="i-heroicons-chevron-right" class="w-3 h-3 opacity-60 ml-0.5" />
      </button>
    </div>

    <!-- Error State -->
    <div v-if="error" class="p-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-xl flex items-center justify-between print:hidden">
      <div class="flex items-center gap-2">
        <UIcon name="i-heroicons-exclamation-triangle" class="w-4 h-4 text-rose-500" />
        <p class="text-xs font-bold">{{ error }}</p>
      </div>
      <UButton color="error" size="xs" label="Retry" @click="loadData" />
    </div>

    <!-- Loader -->
    <div v-if="loading" class="flex flex-col items-center justify-center py-20 gap-3 bg-white rounded-xl border border-gray-100 dark:border-zinc-800">
      <UIcon name="i-heroicons-arrow-path" class="w-8 h-8 animate-spin text-primary" />
      <p class="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-zinc-500">Loading statements...</p>
    </div>

    <!-- MAIN PANELS -->
    <div v-else-if="!loading" class="space-y-3">
      
      <!-- 1. PROFIT & LOSS TAB -->
      <div v-show="activeTab === 'pl'" class="space-y-3 print-tab-content">
        <!-- KPI Row -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 print:grid-cols-4 print:gap-1">
          <UCard class="border-l-4 border-l-emerald-500 shadow-sm rounded-xl" :ui="{ body: 'p-3 py-2.5' }">
            <p class="text-[9px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider mb-0.5">Revenue</p>
            <div class="text-lg font-black text-slate-900 dark:text-white font-mono leading-tight">{{ formatINR(plModel.totalRevenueCr) }}</div>
            <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5 leading-none">{{ plModel.crIncome.length }} account(s)</p>
          </UCard>
          <UCard class="border-l-4 border-l-sky-500 shadow-sm rounded-xl" :ui="{ body: 'p-3 py-2.5' }">
            <p class="text-[9px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider mb-0.5">Gross Profit</p>
            <div class="text-lg font-black font-mono leading-tight" :class="plModel.grossProfit >= 0 ? 'text-sky-600 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400'">{{ formatINR(Math.abs(plModel.grossProfit)) }}</div>
            <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5 leading-none">{{ formatPercent(plModel.gpMargin) }} GP Margin</p>
          </UCard>
          <UCard class="border-l-4 border-l-amber-500 shadow-sm rounded-xl" :ui="{ body: 'p-3 py-2.5' }">
            <p class="text-[9px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider mb-0.5">Total OpEx</p>
            <div class="text-lg font-black text-slate-900 dark:text-white font-mono leading-tight">{{ formatINR(plModel.totalOpex) }}</div>
            <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5 leading-none">{{ plModel.drOpex.length }} account(s)</p>
          </UCard>
          <UCard class="border-l-4 border-l-violet-500 shadow-sm rounded-xl" :ui="{ body: 'p-3 py-2.5' }">
            <p class="text-[9px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider mb-0.5">Net Profit</p>
            <div class="text-lg font-black font-mono leading-tight" :class="plModel.netProfit >= 0 ? 'text-violet-600 dark:text-violet-400' : 'text-rose-600 dark:text-rose-400'">{{ formatINR(Math.abs(plModel.netProfit)) }}</div>
            <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5 leading-none">{{ formatPercent(plModel.npMargin) }} NP Margin</p>
          </UCard>
        </div>

        <div v-if="plModel.isEmpty" class="bg-white dark:bg-zinc-900 p-16 rounded-xl border border-gray-100 dark:border-zinc-800 text-center text-slate-400 dark:text-zinc-500 italic">
          No Income/Expense transactions to generate Profit &amp; Loss.
        </div>

        <!-- Statement T-Table -->
        <UCard v-else class="w-full shadow-sm rounded-xl border border-gray-100 dark:border-zinc-800 overflow-hidden" :ui="{ body: 'p-0' }">
          <div class="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-500/20 text-white shadow-sm">
            <div class="flex items-center gap-2.5">
              <div class="w-7 h-7 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-xs">
                📊
              </div>
              <div>
                <p class="text-[9px] font-black uppercase tracking-wider text-indigo-300">Trading &amp; Profit &amp; Loss Statement</p>
                <p class="text-[9px] text-slate-300/80 font-medium">Point-in-time calculation</p>
              </div>
            </div>
            <div class="flex items-center gap-4 text-xs font-mono font-bold">
              <div class="text-right">
                <span class="text-slate-400 text-[10px] uppercase mr-1.5 font-sans">Dr:</span>
                <span class="text-rose-300 font-black">{{ formatINR(plModel.drGrand) }}</span>
              </div>
              <div class="h-4 w-px bg-white/20"></div>
              <div class="text-right">
                <span class="text-slate-400 text-[10px] uppercase mr-1.5 font-sans">Cr:</span>
                <span class="text-emerald-300 font-black">{{ formatINR(plModel.crGrand) }}</span>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-100 dark:divide-zinc-800">
            <!-- DEBIT SIDE (EXPENSES) -->
            <div class="flex flex-col">
              <div class="py-2 px-4 bg-slate-50/50 dark:bg-zinc-800/20 border-b border-gray-100 dark:border-zinc-800 text-[10px] font-black text-rose-700 dark:text-rose-400 uppercase tracking-widest flex items-center gap-1.5 leading-none">
                <span class="w-2 h-2 rounded-full bg-rose-500"></span> Debit Side (Dr)
              </div>
              
              <!-- COGS Segment -->
              <div>
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>To Cost of Goods Sold & Direct Expenses</span>
                  <span>{{ plModel.directCogsAccounts.length + (plModel.casualLaborAccounts.length > 0 ? 1 : 0) }} Line Item(s)</span>
                </div>

                <!-- Standalone Direct COGS / Production Accounts (Purchases, Inventory, etc.) -->
                <div v-for="a in plModel.directCogsAccounts" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(Math.abs(a.netCr)) }}</span>
                </div>

                <!-- Casual Labour / Direct Wages Accordion (Default Collapsed) -->
                <div v-if="plModel.casualLaborAccounts.length > 0" class="border-b border-gray-100 dark:border-zinc-800/40">
                  <div 
                    @click="isCasualLaborExpanded = !isCasualLaborExpanded" 
                    class="py-1.5 px-4 bg-slate-50/40 dark:bg-zinc-800/20 hover:bg-slate-100/70 dark:hover:bg-zinc-800/50 cursor-pointer select-none flex justify-between items-center text-xs font-medium text-slate-800 dark:text-zinc-200 transition-colors leading-none"
                  >
                    <div class="flex items-center gap-1.5 font-bold">
                      <UIcon :name="isCasualLaborExpanded ? 'i-heroicons-chevron-down' : 'i-heroicons-chevron-right'" class="w-3.5 h-3.5 text-slate-400 transition-transform" />
                      <span>Casual Labour / Direct Wages</span>
                      <UBadge size="xs" variant="subtle" color="primary" class="text-[8px] px-1.5 py-0 font-bold ml-1 rounded-md">
                        {{ plModel.casualLaborAccounts.length }} {{ plModel.casualLaborAccounts.length === 1 ? 'Worker' : 'Workers' }}
                      </UBadge>
                    </div>
                    <span class="font-mono font-bold text-slate-900 dark:text-zinc-100">{{ formatINR(plModel.casualLaborTotal) }}</span>
                  </div>

                  <!-- Nested Casual Labour records (default collapsed) -->
                  <div v-show="isCasualLaborExpanded" class="bg-slate-50/30 dark:bg-zinc-900/40 divide-y divide-gray-100/50 dark:divide-zinc-800/30">
                    <div 
                      v-for="a in plModel.casualLaborAccounts" 
                      :key="a.head" 
                      class="py-1.5 pl-8 pr-4 hover:bg-slate-50 dark:hover:bg-zinc-800/30 flex justify-between text-xs text-slate-600 dark:text-zinc-400 transition-colors"
                    >
                      <div class="flex items-center gap-2">
                        <span class="text-slate-300 dark:text-zinc-600 text-[10px]">↳</span>
                        <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-medium hover:underline">{{ a.head }}</span>
                      </div>
                      <span class="font-mono font-semibold">{{ formatINR(Math.abs(a.netCr)) }}</span>
                    </div>
                  </div>
                </div>

                <div v-if="plModel.directCogsAccounts.length === 0 && plModel.casualLaborAccounts.length === 0" class="py-2 px-4 text-center text-[10px] text-slate-400 border-b border-gray-100 dark:border-zinc-800/40 italic">No COGS / Direct Expense accounts</div>
                <div class="py-1.5 px-4 bg-amber-50/30 dark:bg-amber-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Cost of Sales & Direct Expenses</span>
                  <span class="font-mono text-amber-700 dark:text-amber-400 font-bold">{{ formatINR(plModel.sumDrCOGS) }}</span>
                </div>
              </div>

              <!-- Contra Income Segment -->
              <div v-if="plModel.drContraIncome.length > 0">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>To Returns / Contra Income</span>
                  <span>{{ plModel.drContraIncome.length }} A/Cs</span>
                </div>
                <div v-for="a in plModel.drContraIncome" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(Math.abs(a.netCr)) }}</span>
                </div>
                <div class="py-1.5 px-4 bg-orange-50/30 dark:bg-orange-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Contra Income</span>
                  <span class="font-mono text-orange-700 dark:text-orange-400 font-bold">{{ formatINR(plModel.totalContraInc) }}</span>
                </div>
              </div>

              <!-- Operating Expenses Segment -->
              <div>
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>To Operating Expenses</span>
                  <span>{{ plModel.drOpex.length }} A/Cs</span>
                </div>
                <div v-for="a in plModel.drOpex" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(Math.abs(a.netCr)) }}</span>
                </div>
                <div v-if="plModel.drOpex.length === 0" class="py-2 px-4 text-center text-[10px] text-slate-400 border-b border-gray-100 dark:border-zinc-800/40 italic">No operating expenses</div>
                <div class="py-1.5 px-4 bg-rose-50/30 dark:bg-rose-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Operating Expenses</span>
                  <span class="font-mono text-rose-700 dark:text-rose-400 font-bold">{{ formatINR(plModel.sumDrOpex) }}</span>
                </div>
              </div>

              <!-- General net debit Segment -->
              <div v-if="plModel.drGeneral.length > 0">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 leading-none">To Miscellaneous Expenses</div>
                <div v-for="a in plModel.drGeneral" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(Math.abs(a.netCr)) }}</span>
                </div>
              </div>

              <!-- Balancing figure Net Profit -->
              <div v-if="plModel.netProfit >= 0" class="py-3 px-4 mt-auto bg-violet-50/60 dark:bg-violet-950/20 border-t border-violet-100 dark:border-violet-850/40 flex justify-between text-xs font-black text-violet-800 dark:text-violet-400">
                <div>
                  <p class="uppercase tracking-wider font-black">To Net Profit</p>
                  <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5">Transferred to Capital</p>
                </div>
                <span class="font-mono text-sm font-black">{{ formatINR(plModel.netProfit) }}</span>
              </div>
            </div>

            <!-- CREDIT SIDE (REVENUES) -->
            <div class="flex flex-col">
              <div class="py-2 px-4 bg-slate-50/50 dark:bg-zinc-800/20 border-b border-gray-100 dark:border-zinc-800 text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-widest flex items-center gap-1.5 leading-none">
                <span class="w-2 h-2 rounded-full bg-emerald-500"></span> Credit Side (Cr)
              </div>

              <!-- Revenue Sales Segment -->
              <div>
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>By Revenue / Sales</span>
                  <span>{{ plModel.crIncome.length }} A/Cs</span>
                </div>
                <div v-for="a in plModel.crIncome" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netCr) }}</span>
                </div>
                <div v-if="plModel.crIncome.length === 0" class="py-2 px-4 text-center text-[10px] text-slate-400 border-b border-gray-100 dark:border-zinc-800/40 italic">No income accounts</div>
                <div class="py-1.5 px-4 bg-emerald-50/30 dark:bg-emerald-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Revenue</span>
                  <span class="font-mono text-emerald-700 dark:text-emerald-400 font-bold">{{ formatINR(plModel.totalRevenueCr) }}</span>
                </div>
              </div>

              <!-- General net credit Segment -->
              <div v-if="plModel.crGeneral.length > 0">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>By Miscellaneous Income</span>
                  <span>{{ plModel.crGeneral.length }} A/Cs</span>
                </div>
                <div v-for="a in plModel.crGeneral" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netCr) }}</span>
                </div>
                <div class="py-1.5 px-4 bg-teal-50/30 dark:bg-teal-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Misc Income</span>
                  <span class="font-mono text-teal-700 dark:text-teal-400 font-bold">{{ formatINR(plModel.crGeneral.reduce((s,a)=>s+a.netCr,0)) }}</span>
                </div>
              </div>

              <!-- Contra Expense Segment -->
              <div v-if="plModel.crCOGS.length + plModel.crOpex.length > 0">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 leading-none">By Contra Expense</div>
                <div v-for="a in [...plModel.crCOGS, ...plModel.crOpex]" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netCr) }}</span>
                </div>
                <div class="py-1.5 px-4 bg-sky-50/30 dark:bg-sky-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Contra Expense</span>
                  <span class="font-mono text-sky-700 dark:text-sky-400 font-bold">{{ formatINR(plModel.sumContraExpense) }}</span>
                </div>
              </div>

              <!-- Balancing figure Net Loss -->
              <div v-if="plModel.netProfit < 0" class="py-3 px-4 mt-auto bg-rose-50/60 dark:bg-rose-950/20 border-t border-rose-100 dark:border-rose-850/40 flex justify-between text-xs font-black text-rose-800 dark:text-rose-400">
                <div>
                  <p class="text-xs uppercase tracking-wider font-black">By Net Loss</p>
                  <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5">Transferred to Capital</p>
                </div>
                <span class="font-mono text-sm font-black">{{ formatINR(Math.abs(plModel.netProfit)) }}</span>
              </div>
              <div v-else class="flex-1 min-h-[36px]"></div>
            </div>
          </div>

          <!-- Statement Footer Totals -->
          <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/10 text-white font-black" :class="plModel.netProfit >= 0 ? 'bg-gradient-to-br from-violet-600 to-indigo-700' : 'bg-gradient-to-br from-rose-600 to-pink-800'">
            <div class="flex items-center justify-between px-4 py-3">
              <span class="text-[9px] font-bold uppercase tracking-[0.2em] text-white/70">Dr Total</span>
              <span class="text-base font-black font-mono tabular-nums leading-none">{{ formatINR(plModel.drGrand) }}</span>
            </div>
            <div class="flex items-center justify-between px-4 py-3">
              <span class="text-[9px] font-bold uppercase tracking-[0.2em] text-white/70">Cr Total</span>
              <span class="text-base font-black font-mono tabular-nums leading-none">{{ formatINR(plModel.crGrand) }}</span>
            </div>
          </div>
        </UCard>
      </div>

      <!-- 2. BALANCE SHEET TAB -->
      <div v-show="activeTab === 'bs'" class="space-y-3 print-tab-content">
        <!-- BS KPI Row -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 print:grid-cols-4 print:gap-1">
          <UCard class="border-l-4 border-l-sky-500 shadow-sm rounded-xl" :ui="{ body: 'p-3 py-2.5' }">
            <p class="text-[9px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider mb-0.5">Total Assets</p>
            <div class="text-lg font-black text-slate-900 dark:text-white font-mono leading-tight">{{ formatINR(bsModel.totalAssets) }}</div>
            <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5 leading-none">{{ bsModel.assetSideCount }} asset A/Cs</p>
          </UCard>
          <UCard class="border-l-4 border-l-rose-500 shadow-sm rounded-xl" :ui="{ body: 'p-3 py-2.5' }">
            <p class="text-[9px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider mb-0.5">External Liabilities</p>
            <div class="text-lg font-black text-slate-900 dark:text-white font-mono leading-tight">{{ formatINR(bsModel.totalExtLib) }}</div>
            <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5 leading-none">{{ bsModel.liabilitySideCount }} liability A/Cs</p>
          </UCard>
          <UCard class="border-l-4 border-l-emerald-500 shadow-sm rounded-xl" :ui="{ body: 'p-3 py-2.5' }">
            <p class="text-[9px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider mb-0.5">Capital (Equity)</p>
            <div class="text-lg font-black font-mono leading-tight" :class="bsModel.capital >= 0 ? 'text-emerald-600' : 'text-rose-600'">{{ formatINR(Math.abs(bsModel.capital)) }}</div>
            <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5 leading-none">{{ bsModel.capital >= 0 ? 'Owner Equity' : 'Equity Deficit' }}</p>
          </UCard>
          <UCard class="border-l-4 border-l-violet-500 shadow-sm rounded-xl" :ui="{ body: 'p-3 py-2.5' }">
            <p class="text-[9px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider mb-0.5">Net Profit / (Loss)</p>
            <div class="text-lg font-black font-mono leading-tight" :class="bsModel.netProfit >= 0 ? 'text-violet-600' : 'text-rose-600'">{{ formatINR(Math.abs(bsModel.netProfit)) }}</div>
            <p class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase mt-0.5 leading-none">Period Income</p>
          </UCard>
        </div>

        <!-- Financial Ratios Bar (Crisp Light Theme) -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80 text-slate-800 print:hidden shadow-2xs">
          <div class="flex items-center justify-between px-3 py-2 bg-white rounded-lg border border-slate-200/60 shadow-2xs">
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Current Ratio:</span>
            <span class="text-xs font-mono font-black" :class="bsModel.currentRatio >= 1.5 ? 'text-emerald-600' : 'text-amber-600'">{{ bsModel.currentRatio.toFixed(2) }}</span>
          </div>
          <div class="flex items-center justify-between px-3 py-2 bg-white rounded-lg border border-slate-200/60 shadow-2xs">
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Quick Ratio:</span>
            <span class="text-xs font-mono font-black" :class="bsModel.quickRatio >= 1.0 ? 'text-emerald-600' : 'text-amber-600'">{{ bsModel.quickRatio.toFixed(2) }}</span>
          </div>
          <div class="flex items-center justify-between px-3 py-2 bg-white rounded-lg border border-slate-200/60 shadow-2xs">
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Working Capital:</span>
            <span class="text-xs font-mono font-black" :class="bsModel.workingCapital >= 0 ? 'text-emerald-600' : 'text-rose-600'">{{ formatINR(bsModel.workingCapital) }}</span>
          </div>
        </div>

        <!-- Balance sheet warning/balanced tag -->
        <div class="flex items-center gap-2 print:hidden">
          <UBadge 
            :color="bsModel.balanced ? 'success' : 'error'" 
            variant="subtle" 
            size="sm" 
            class="font-black text-[9px] uppercase rounded-md"
          >
            <UIcon v-if="bsModel.balanced" name="i-heroicons-check-circle" class="w-3.5 h-3.5 mr-1" />
            <UIcon v-else name="i-heroicons-exclamation-triangle" class="w-3.5 h-3.5 mr-1" />
            {{ bsModel.balanced ? 'Balanced' : `Imbalanced — ${formatINR(Math.abs(bsModel.totalAssets - bsModel.totalLiabSide))} difference` }}
          </UBadge>
          <span class="text-[8px] text-slate-400 dark:text-zinc-500 font-bold uppercase">Capital is computed dynamically as: Total Assets - Liabilities - Net Profit</span>
        </div>

        <div v-if="bsModel.isEmpty" class="bg-white dark:bg-zinc-900 p-16 rounded-xl border border-gray-100 dark:border-zinc-800 text-center text-slate-400 dark:text-zinc-500 italic">
          No Asset/Liability transactions to generate Balance Sheet.
        </div>

        <!-- Balance Sheet T-Table -->
        <UCard v-else class="w-full shadow-sm rounded-xl border border-gray-100 dark:border-zinc-800 overflow-hidden" :ui="{ body: 'p-0' }">
          <div class="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-500/20 text-white shadow-sm">
            <div class="flex items-center gap-2.5">
              <div class="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-xs">
                ⚖️
              </div>
              <div>
                <p class="text-[9px] font-black uppercase tracking-wider text-emerald-300">Balance Sheet</p>
                <p class="text-[9px] text-slate-300/80 font-medium">Double-entry balancing statement (Schedule III GAAP)</p>
              </div>
            </div>
            <div class="flex items-center gap-4 text-xs font-mono font-bold">
              <div class="text-right">
                <span class="text-slate-400 text-[10px] uppercase mr-1.5 font-sans">Liabilities Total:</span>
                <span class="text-rose-300 font-black">{{ formatINR(bsModel.totalLiabSide) }}</span>
              </div>
              <div class="h-4 w-px bg-white/20"></div>
              <div class="text-right">
                <span class="text-slate-400 text-[10px] uppercase mr-1.5 font-sans">Assets Total:</span>
                <span class="text-emerald-300 font-black">{{ formatINR(bsModel.totalAssets) }}</span>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-zinc-800">
            <!-- LIABILITIES & CAPITAL SIDE (L) -->
            <div class="flex flex-col">
              <div class="py-2 px-4 bg-slate-50/50 dark:bg-zinc-800/20 border-b border-gray-100 dark:border-zinc-800 text-[10px] font-black text-rose-700 dark:text-rose-400 uppercase tracking-widest flex items-center gap-1.5 leading-none">
                <span class="w-2 h-2 rounded-full bg-rose-500"></span> Liabilities &amp; Capital
              </div>

              <!-- Capital account details -->
              <div class="border-b border-gray-100 dark:border-zinc-800/40">
                <div class="py-1 px-4 bg-emerald-50/30 dark:bg-emerald-950/10 text-[8px] font-black text-emerald-800 dark:text-emerald-400 uppercase tracking-wider flex justify-between leading-none">
                  <span>Capital Account</span>
                  <span>Computed</span>
                </div>
                <div class="py-1.5 px-4 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300">
                  <div class="flex flex-col">
                    <span class="font-bold">Capital / Owner's Equity</span>
                    <span class="text-[8px] text-slate-400 dark:text-zinc-500 uppercase mt-0.5">Assets – Liabilities – Net Profit</span>
                  </div>
                  <span class="font-mono font-bold" :class="bsModel.capital >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'">{{ formatINR(Math.abs(bsModel.capital)) }}</span>
                </div>
                <div class="py-1.5 px-4 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-t border-gray-100 dark:border-zinc-800/30">
                  <div class="flex flex-col">
                    <span class="font-bold">{{ bsModel.netProfit >= 0 ? 'Add: Net Profit' : 'Less: Net Loss' }}</span>
                    <span class="text-[8px] text-slate-400 dark:text-zinc-500 uppercase mt-0.5">From current period P&amp;L</span>
                  </div>
                  <span class="font-mono font-bold text-violet-700 dark:text-violet-400">{{ formatINR(Math.abs(bsModel.netProfit)) }}</span>
                </div>
                <!-- Dynamic Difference in Opening Balances (Credit contra for asset debits) -->
                <div v-if="bsModel.diffObCr > 0" class="py-1.5 px-4 flex justify-between text-xs font-medium text-amber-700 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/20 border-t border-amber-100 dark:border-amber-900/30">
                  <div class="flex flex-col">
                    <span class="font-bold flex items-center gap-1">
                      <UIcon name="i-heroicons-scale" class="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      Difference in Opening Balances
                    </span>
                    <span class="text-[8px] text-amber-600/80 dark:text-amber-400/80 uppercase mt-0.5">Asset Opening Balances (Dr) awaiting contra allocation</span>
                  </div>
                  <span class="font-mono font-bold">{{ formatINR(bsModel.diffObCr) }}</span>
                </div>
                <div class="py-1.5 px-4 bg-slate-50/30 dark:bg-zinc-800/10 text-[9px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-t border-gray-100 dark:border-zinc-800/40 leading-none">
                  <span>Total Capital Pool</span>
                  <span class="font-mono text-slate-700 dark:text-zinc-300 font-black">{{ formatINR(bsModel.capital + bsModel.netProfit) }}</span>
                </div>
              </div>

              <!-- Loans & Liabilities -->
              <div v-if="bsModel.liabilities.length > 0">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>Loans &amp; Liabilities</span>
                  <span>{{ bsModel.liabilities.length }} A/Cs</span>
                </div>
                <div v-for="a in bsModel.liabilities" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netCr) }}</span>
                </div>
                <div class="py-1.5 px-4 bg-rose-50/30 dark:bg-rose-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Liabilities</span>
                  <span class="font-mono text-rose-700 dark:text-rose-400 font-bold">{{ formatINR(bsModel.totalLiab) }}</span>
                </div>
              </div>

              <!-- Sundry Creditors (Trade Payables) Accordion -->
              <div v-if="bsModel.creditors.length > 0">
                <div 
                  @click="isCreditorsExpanded = !isCreditorsExpanded"
                  class="py-1.5 px-4 bg-slate-50/40 dark:bg-zinc-800/30 text-[8px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between items-center cursor-pointer select-none leading-none hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  <div class="flex items-center gap-1">
                    <UIcon :name="isCreditorsExpanded ? 'i-heroicons-chevron-down' : 'i-heroicons-chevron-right'" class="w-3 h-3 text-slate-400" />
                    <span>Trade Payables (Sundry Creditors)</span>
                  </div>
                  <span>{{ bsModel.creditors.length }} Supplier(s)</span>
                </div>
                <div v-show="isCreditorsExpanded">
                  <div v-for="a in bsModel.creditors" :key="a.head" class="py-1.5 px-6 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                    <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                    <span class="font-mono font-bold">{{ formatINR(a.netCr) }}</span>
                  </div>
                </div>
                <div class="py-1.5 px-4 bg-amber-50/30 dark:bg-amber-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Sundry Creditors</span>
                  <span class="font-mono text-amber-700 dark:text-amber-400 font-bold">{{ formatINR(bsModel.totalCred) }}</span>
                </div>
              </div>

              <!-- Debtor Credit Balances -->
              <div v-if="bsModel.debtorCreditBalances.length > 0" class="border-b border-gray-100 dark:border-zinc-800/40">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 leading-none">Debtor Accounts (Credit Balance)</div>
                <div v-for="a in bsModel.debtorCreditBalances" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netCr) }}</span>
                </div>
              </div>

              <!-- Cash & Bank Credit Balances -->
              <div v-if="bsModel.cashBankCreditBalances.length > 0" class="border-b border-gray-100 dark:border-zinc-800/40">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 leading-none">Cash &amp; Bank (Overdraft)</div>
                <div v-for="a in bsModel.cashBankCreditBalances" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netCr) }}</span>
                </div>
              </div>

              <!-- Asset Credit Balances -->
              <div v-if="bsModel.assetCreditBalances.length > 0" class="border-b border-gray-100 dark:border-zinc-800/40">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 leading-none">Asset Accounts (Credit Balance)</div>
                <div v-for="a in bsModel.assetCreditBalances" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netCr) }}</span>
                </div>
              </div>
            </div>

            <!-- ASSETS SIDE (A) -->
            <div class="flex flex-col">
              <div class="py-2 px-4 bg-slate-50/50 dark:bg-zinc-800/20 border-b border-gray-100 dark:border-zinc-800 text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-widest flex items-center gap-1.5 leading-none">
                <span class="w-2 h-2 rounded-full bg-emerald-500"></span> Asset Side (As)
              </div>

              <!-- Dynamic Difference in Opening Balances (Debit contra for liability/capital credits) -->
              <div v-if="bsModel.diffObDr > 0" class="border-b border-amber-100 dark:border-amber-900/30">
                <div class="py-1 px-4 bg-amber-50/40 dark:bg-amber-950/20 text-[8px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-wider flex justify-between leading-none">
                  <span class="flex items-center gap-1">
                    <UIcon name="i-heroicons-scale" class="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Difference in Opening Balances
                  </span>
                  <span>Contra (Dr)</span>
                </div>
                <div class="py-1.5 px-4 flex justify-between text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50/20 dark:bg-amber-950/10">
                  <div class="flex flex-col">
                    <span class="font-bold">Opening Balance Contra</span>
                    <span class="text-[8px] text-amber-600/80 dark:text-amber-400/80 uppercase mt-0.5">Liability / Capital Credits awaiting contra allocation</span>
                  </div>
                  <span class="font-mono font-bold">{{ formatINR(bsModel.diffObDr) }}</span>
                </div>
              </div>

              <!-- Fixed / Other Assets -->
              <div v-if="bsModel.otherAssets.length > 0">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>Fixed &amp; Non-Current Assets</span>
                  <span>{{ bsModel.otherAssets.length }} A/Cs</span>
                </div>
                <div v-for="a in bsModel.otherAssets" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netDr) }}</span>
                </div>
                <div class="py-1.5 px-4 bg-sky-50/30 dark:bg-sky-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Fixed Assets</span>
                  <span class="font-mono text-sky-700 dark:text-sky-400 font-bold">{{ formatINR(bsModel.totalOtherA) }}</span>
                </div>
              </div>

              <!-- Stock & Inventory -->
              <div v-if="bsModel.stockAssets.length > 0">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>Inventories (Closing Stock)</span>
                  <span>{{ bsModel.stockAssets.length }} A/Cs</span>
                </div>
                <div v-for="a in bsModel.stockAssets" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netDr) }}</span>
                </div>
                <div class="py-1.5 px-4 bg-teal-50/30 dark:bg-teal-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Inventories</span>
                  <span class="font-mono text-teal-700 dark:text-teal-400 font-bold">{{ formatINR(bsModel.totalStock) }}</span>
                </div>
              </div>

              <!-- Tax Receivables -->
              <div v-if="bsModel.gstAssets.length > 0">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>Tax Receivables (GST Input Credit)</span>
                  <span>{{ bsModel.gstAssets.length }} A/Cs</span>
                </div>
                <div v-for="a in bsModel.gstAssets" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netDr) }}</span>
                </div>
                <div class="py-1.5 px-4 bg-violet-50/30 dark:bg-violet-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Tax Receivables</span>
                  <span class="font-mono text-violet-700 dark:text-violet-400 font-bold">{{ formatINR(bsModel.totalGST) }}</span>
                </div>
              </div>

              <!-- Sundry Debtors (Trade Receivables) Accordion -->
              <div v-if="bsModel.debtors.length > 0">
                <div 
                  @click="isDebtorsExpanded = !isDebtorsExpanded"
                  class="py-1.5 px-4 bg-slate-50/40 dark:bg-zinc-800/30 text-[8px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between items-center cursor-pointer select-none leading-none hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  <div class="flex items-center gap-1">
                    <UIcon :name="isDebtorsExpanded ? 'i-heroicons-chevron-down' : 'i-heroicons-chevron-right'" class="w-3 h-3 text-slate-400" />
                    <span>Trade Receivables (Sundry Debtors)</span>
                  </div>
                  <span>{{ bsModel.debtors.length }} Customer(s)</span>
                </div>
                <div v-show="isDebtorsExpanded">
                  <div v-for="a in bsModel.debtors" :key="a.head" class="py-1.5 px-6 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                    <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                    <span class="font-mono font-bold">{{ formatINR(a.netDr) }}</span>
                  </div>
                </div>
                <div class="py-1.5 px-4 bg-blue-50/30 dark:bg-blue-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Trade Receivables</span>
                  <span class="font-mono text-blue-700 dark:text-blue-400 font-bold">{{ formatINR(bsModel.totalDebtors) }}</span>
                </div>
              </div>

              <!-- Cash & Bank -->
              <div v-if="bsModel.cashBank.length > 0">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 flex justify-between leading-none">
                  <span>Cash &amp; Cash Equivalents</span>
                  <span>{{ bsModel.cashBank.length }} A/Cs</span>
                </div>
                <div v-for="a in bsModel.cashBank" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netDr) }}</span>
                </div>
                <div class="py-1.5 px-4 bg-emerald-50/30 dark:bg-emerald-950/10 text-[9px] font-bold text-slate-500 dark:text-zinc-400 uppercase tracking-wider flex justify-between border-b border-gray-100 dark:border-zinc-800 leading-none">
                  <span>Total Cash &amp; Cash Equivalents</span>
                  <span class="font-mono text-emerald-700 dark:text-emerald-400 font-bold">{{ formatINR(bsModel.totalCashBank) }}</span>
                </div>
              </div>

              <!-- Liability Debit Balances -->
              <div v-if="bsModel.liabilityDebitBalances.length > 0" class="border-b border-gray-100 dark:border-zinc-800/40">
                <div class="py-1.5 px-4 bg-slate-50/20 dark:bg-zinc-800/10 text-[8px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-gray-100 dark:border-zinc-800 leading-none">Liability Accounts (Debit Balance)</div>
                <div v-for="a in bsModel.liabilityDebitBalances" :key="a.head" class="py-1.5 px-4 hover:bg-slate-50/50 dark:hover:bg-zinc-805/20 flex justify-between text-xs font-medium text-slate-700 dark:text-zinc-300 border-b border-gray-100 dark:border-zinc-800/40">
                  <span @click="viewLedger(a.head)" class="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer font-bold">{{ a.head }}</span>
                  <span class="font-mono font-bold">{{ formatINR(a.netDr) }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Statement Footer Totals -->
          <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/10 text-white font-black" :class="bsModel.balanced ? 'bg-slate-800' : 'bg-gradient-to-br from-rose-600 to-pink-800'">
            <div class="flex items-center justify-between px-4 py-3">
              <span class="text-[9px] font-bold uppercase tracking-[0.2em] text-white/70">Total Capital &amp; Liabilities</span>
              <span class="text-base font-black font-mono tabular-nums leading-none">{{ formatINR(bsModel.totalLiabSide) }}</span>
            </div>
            <div class="flex items-center justify-between px-4 py-3">
              <span class="text-[9px] font-bold uppercase tracking-[0.2em] text-white/70">Total Assets</span>
              <span class="text-base font-black font-mono tabular-nums leading-none">{{ formatINR(bsModel.totalAssets) }}</span>
            </div>
          </div>
        </UCard>
      </div>

    <!-- Statement Record Modal -->
    <StatementModal
      v-model="showStatementModal"
      :account-head="selectedAccountHead"
      :initial-from-date="fromDate"
      :initial-to-date="toDate"
    />

    <!-- Year-End Closing Wizard Modal -->
    <YearEndClosingModal
      v-model="showYearEndModal"
      @closed="loadData"
    />

    <!-- SL-GL Reconciliation Diagnostic Modal -->
    <SLGLAuditModal
      v-model="showSlglModal"
      :report="slglReport"
      :loading="slglLoading"
      @refresh="fetchSlGlReconcile"
    />

    <EmailDocumentModal
      v-model="showStatementEmailModal"
      :title="`Email ${activeStatementTitle}`"
      :subtitle="activeTab === 'bs' ? 'Financial Position Summary' : 'Income & Expenditure Summary'"
      :attachment-name="activeStatementAttachment"
      :default-subject="`${activeStatementTitle} Report`"
      :default-message="`Please find attached the ${activeStatementTitle} PDF for your review.`"
      :allow-contact-suggestions="true"
      :send-handler="sendFinancialStatementEmail"
    />
    </div>
  </div>
</template>

<style scoped>
@media print {
  body {
    background: white !important;
    color: black !important;
  }
  .print\:hidden {
    display: none !important;
  }
  .print\:block {
    display: block !important;
  }
  .print\:shadow-none {
    box-shadow: none !important;
  }
  .print\:border-none {
    border: none !important;
  }
  .print\:p-0 {
    padding: 0 !important;
  }
  .print-tab-content {
    display: block !important;
    page-break-after: always;
  }
}
</style>
