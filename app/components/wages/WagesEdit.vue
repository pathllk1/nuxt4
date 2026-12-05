<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useWages } from '~/composables/useWages'
import { useConfirm } from '~/composables/useConfirm'
import { wagePersistence } from '~/utils/wagePersistence'
import { calculateWBProfessionalTax, evaluatePtLiability, type PtLiabilityIssue } from '~/utils/taxCalculations'
import { computeEpfDeduction, computeEsicDeduction } from '~~/shared/utils/statutory-rates'

const { loading, fetchWagesByMonth, updateWage, deleteWage, downloadWageSlip, fetchBankAccounts, fetchAvailableMonths, disburseWages } = useWages()
const toast = useToast()
const { confirm } = useConfirm()

const getInitialMonth = () => {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() - 1)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

const month = ref(getInitialMonth())
const existingWages = ref<any[]>([])
const bankAccounts = ref<any[]>([])
const selectedWageIds = ref<Set<string>>(new Set())
const editedWages = ref<Record<string, any>>({})
const searchTerm = ref('')
const calculatePT = ref(false)
const showPtAlertModal = ref(false)
const ptBypassConfirmed = ref(false)
const pendingEditPtIssue = ref<PtLiabilityIssue | null>(null)
const filters = ref({
  project: 'all',
  site: 'all',
  bank: 'all'
})

const uniqueProjects = computed(() => ['all', ...new Set(existingWages.value.map(w => w.project || w.master_roll_id?.project).filter(Boolean))].sort())
const uniqueSites = computed(() => ['all', ...new Set(existingWages.value.map(w => w.site || w.master_roll_id?.site).filter(Boolean))].sort())

const filteredWages = computed(() => {
  return existingWages.value.filter(wage => {
    const term = searchTerm.value.toLowerCase()
    const empName = wage.master_roll_id?.employee_name || ''
    const matchesSearch = !term || empName.toLowerCase().includes(term) || (wage.project || '').toLowerCase().includes(term)
    
    const matchesProject = filters.value.project === 'all' || wage.project === filters.value.project || wage.master_roll_id?.project === filters.value.project
    const matchesSite = filters.value.site === 'all' || wage.site === filters.value.site || wage.master_roll_id?.site === filters.value.site
    
    return matchesSearch && matchesProject && matchesSite
  })
})

const loadData = async () => {
  try {
    const [bankRes, monthsRes] = await Promise.all([
      fetchBankAccounts(),
      fetchAvailableMonths()
    ])
    if (bankRes && bankRes.success) bankAccounts.value = bankRes.data
    if (monthsRes && monthsRes.success && monthsRes.data?.latestMonth) {
      month.value = monthsRes.data.latestMonth
    }
    await loadWages()
  } catch (err: any) {
    toast.add({ title: 'Error loading data', description: err.message, color: 'error' })
  }
}

const loadWages = async () => {
  if (!month.value) return
  try {
    const response = await fetchWagesByMonth(month.value)
    if (response && response.success) {
      existingWages.value = response.data
      const edited: Record<string, any> = {}
      response.data.forEach((wage: any) => {
        const pDay = wage.p_day_wage !== undefined && wage.p_day_wage !== null
          ? wage.p_day_wage
          : (wage.wage_days > 0 ? parseFloat((wage.gross_salary / wage.wage_days).toFixed(2)) : 0)

        edited[wage._id] = {
          ...wage,
          p_day_wage: pDay,
          professional_tax: wage.professional_tax || 0,
          master_roll_id: wage.master_roll_id?._id || wage.master_roll_id,
          _master_roll_raw: wage.master_roll_id
        }
      })
      editedWages.value = edited
      selectedWageIds.value.clear()
    }
  } catch (err: any) {
    toast.add({ title: 'Error loading wages', description: err.message, color: 'error' })
  }
}

const onRateOrDaysChange = (wageId: string) => {
  const item = editedWages.value[wageId]
  if (!item) return
  const rate = item.p_day_wage || 0
  const days = item.wage_days || 0
  item.gross_salary = parseFloat((rate * days).toFixed(2))

  const rawEmp = item._master_roll_raw || existingWages.value.find(w => w._id === wageId)?.master_roll_id
  const dateOfExit = rawEmp?.date_of_exit || null

  item.epf_deduction = computeEpfDeduction(item.gross_salary, month.value, dateOfExit)
  item.esic_deduction = computeEsicDeduction(item.gross_salary, month.value, dateOfExit)

  calculateWageNet(wageId)
}

const onGrossChange = (wageId: string) => {
  const item = editedWages.value[wageId]
  if (!item) return
  if (item.wage_days > 0) {
    item.p_day_wage = parseFloat((item.gross_salary / item.wage_days).toFixed(2))
  }

  const rawEmp = item._master_roll_raw || existingWages.value.find(w => w._id === wageId)?.master_roll_id
  const dateOfExit = rawEmp?.date_of_exit || null

  item.epf_deduction = computeEpfDeduction(item.gross_salary, month.value, dateOfExit)
  item.esic_deduction = computeEsicDeduction(item.gross_salary, month.value, dateOfExit)

  calculateWageNet(wageId)
}

const calculateWageNet = (wageId: string) => {
  const item = editedWages.value[wageId]
  if (!item) return
  const gross = item.gross_salary || 0
  
  if (calculatePT.value) {
    item.professional_tax = calculateWBProfessionalTax(gross, month.value)
  }

  const epf = item.epf_deduction || 0
  const esic = item.esic_deduction || 0
  const pt = item.professional_tax || 0
  const otherDed = item.other_deduction || 0
  const advDed = item.advance_deduction || 0
  const otherBen = item.other_benefit || 0
  
  item.net_salary = parseFloat((gross - (epf + esic + pt + otherDed + advDed) + otherBen).toFixed(2))
}

watch(calculatePT, () => {
  Object.keys(editedWages.value).forEach(wageId => {
    calculateWageNet(wageId)
  })
})

const getWagePtCheck = (wageId: string) => {
  const item = editedWages.value[wageId]
  if (!item) return { expectedPt: 0, enteredPt: 0, shortfall: 0, status: 'OK' as const }
  return evaluatePtLiability(item.gross_salary || 0, item.professional_tax, month.value)
}

const ptEraThresholdLabel = computed(() => {
  return month.value >= '2026-10'
    ? 'Oct 2026+ WB PT Slab (Liable when Gross > ₹20,000)'
    : 'Pre-Oct 2026 WB PT Slab (Liable when Gross > ₹10,000)'
})

const executeSaveSingle = async (wageId: string) => {
  const item = editedWages.value[wageId]
  if (!item) return

  try {
    const res = await updateWage(wageId, item)
    if (res) {
      toast.add({ title: 'Success', description: 'Wage updated and ledger recalculated', color: 'success' })
      await loadWages()
    }
  } catch (err: any) {
    toast.add({ title: 'Update Error', description: err.message, color: 'error' })
  }
}

const handleSaveSingle = async (wageId: string) => {
  const item = editedWages.value[wageId]
  if (!item) return

  const check = evaluatePtLiability(item.gross_salary || 0, item.professional_tax, month.value)
  if (check.status !== 'OK') {
    const rawEmp = item._master_roll_raw || existingWages.value.find(w => w._id === wageId)?.master_roll_id
    pendingEditPtIssue.value = {
      id: wageId,
      employeeName: rawEmp?.employee_name || 'Employee',
      project: item.project || rawEmp?.project || '',
      site: item.site || rawEmp?.site || '',
      grossSalary: item.gross_salary || 0,
      enteredPt: check.enteredPt,
      expectedPt: check.expectedPt,
      shortfall: check.shortfall,
      status: check.status,
    }
    ptBypassConfirmed.value = false
    showPtAlertModal.value = true
    return
  }

  await executeSaveSingle(wageId)
}

const applyPtToEditRowAndReview = () => {
  const issue = pendingEditPtIssue.value
  if (!issue) return
  const item = editedWages.value[issue.id]
  if (!item) return

  item.professional_tax = issue.expectedPt
  calculateWageNet(issue.id)

  showPtAlertModal.value = false
  ptBypassConfirmed.value = false

  toast.add({
    title: 'WB Professional Tax Applied',
    description: `Applied ₹${issue.expectedPt.toLocaleString()} PT for ${issue.employeeName}. Review Net Salary and click Save to persist.`,
    color: 'success'
  })
}

const confirmBypassPtAndUpdate = async () => {
  const issue = pendingEditPtIssue.value
  if (!issue || !ptBypassConfirmed.value) return
  showPtAlertModal.value = false
  await executeSaveSingle(issue.id)
}

const handleDeleteSingle = async (wageId: string) => {
  const confirmed = await confirm({
    title: 'Delete Wage Record',
    message: 'Are you sure you want to delete this wage record?',
    warningText: 'Associated ledger entries will be removed.',
    variant: 'danger',
    confirmLabel: 'Delete Record',
  })
  if (!confirmed) return
  try {
    const res = await deleteWage(wageId)
    if (res) {
      toast.add({ title: 'Success', description: 'Wage record deleted', color: 'success' })
      await loadWages()
    }
  } catch (err: any) {
    toast.add({ title: 'Delete Error', description: err.message, color: 'error' })
  }
}

const onDownloadSlip = async (wage: any) => {
  try {
    const name = wage.master_roll_id?.employee_name || 'Employee'
    await downloadWageSlip(wage._id, name)
    toast.add({ title: 'Success', description: 'Wage slip downloaded', color: 'success' })
  } catch (err: any) {
    toast.add({ title: 'Error', description: err.message, color: 'error' })
  }
}

const formatCurrency = (val: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0)

const partiallyPaidWages = computed(() => {
  return existingWages.value.filter(w => w.payment_status === 'PARTIALLY_PAID' || (w.balance_due && w.balance_due > 0))
})

const totalBalanceDue = computed(() => {
  return partiallyPaidWages.value.reduce((sum, w) => sum + (w.balance_due || 0), 0)
})

const handleDisburseSingle = async (wage: any) => {
  const name = wage.master_roll_id?.employee_name || 'this employee'
  const due = wage.balance_due || (wage.net_salary - (wage.paid_amount || 0)) || 0
  const confirmed = await confirm({
    title: 'Disburse Wage Balance',
    message: `Disburse remaining balance of ₹${due.toLocaleString()} for ${name}?`,
    warningText: 'This will post a Payment Voucher and record the payment in Unified Accounting and Banking.',
    variant: 'primary',
    confirmLabel: 'Disburse Payment',
  })
  if (!confirmed) return
  try {
    const res = await disburseWages({ wageId: wage._id })
    if (res && res.success) {
      toast.add({ title: 'Success', description: `Disbursed balance of ₹${due.toLocaleString()} for ${name}`, color: 'success' })
      await loadWages()
    }
  } catch (err: any) {
    toast.add({ title: 'Disbursement Error', description: err.message, color: 'error' })
  }
}

const handleDisburseAll = async () => {
  const count = partiallyPaidWages.value.length
  const total = totalBalanceDue.value
  const confirmed = await confirm({
    title: 'Disburse All Partial Balances',
    message: `Disburse remaining balance for all ${count} partially paid employee(s) totalling ₹${total.toLocaleString()}?`,
    warningText: 'This will generate Payment Vouchers and settle their balances.',
    variant: 'primary',
    confirmLabel: 'Disburse All',
  })
  if (!confirmed) return
  try {
    const ids = partiallyPaidWages.value.map(w => w._id)
    const res = await disburseWages({ wageIds: ids })
    if (res && res.success) {
      toast.add({ title: 'Success', description: `Disbursed ₹${total.toLocaleString()} across ${count} employee(s)`, color: 'success' })
      await loadWages()
    }
  } catch (err: any) {
    toast.add({ title: 'Disbursement Error', description: err.message, color: 'error' })
  }
}

onMounted(() => {
  loadData()
})
</script>

<template>
  <div class="flex flex-col h-full gap-2">
    <!-- Filters Toolbar -->
    <div class="bg-white dark:bg-gray-900 p-3 rounded-lg shadow-sm border border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
      <div class="flex items-center gap-3">
        <div class="flex items-center gap-2">
          <label class="text-xs font-bold text-gray-500 uppercase">Month</label>
          <input type="month" v-model="month" @change="loadWages" class="px-2.5 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-xs font-bold" />
        </div>
        <UButton size="xs" variant="ghost" icon="i-heroicons-arrow-path" :loading="loading" @click="loadWages">Reload Wages</UButton>
        
        <!-- Toggle: Calculate PT (WB Slab) -->
        <button 
          type="button" 
          @click="calculatePT = !calculatePT" 
          class="flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-bold transition-all cursor-pointer"
          :class="calculatePT ? 'bg-amber-500 text-white border-amber-600 shadow-sm' : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'"
          title="Toggle West Bengal Professional Tax auto-calculation on P.Tax"
        >
          <UIcon :name="calculatePT ? 'i-heroicons-check-circle' : 'i-heroicons-minus-circle'" class="w-3.5 h-3.5" />
          <span>Calculate PT</span>
          <span class="text-[8.5px] font-black uppercase px-1 py-0.5 rounded" :class="calculatePT ? 'bg-amber-600 text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400'">WB Slab</span>
        </button>
      </div>

      <div class="flex items-center gap-2">
        <input type="text" v-model="searchTerm" placeholder="Search staff name..." class="px-3 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-xs w-48" />
        <select v-model="filters.project" class="px-2 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-xs">
          <option v-for="p in uniqueProjects" :key="p" :value="p">{{ p === 'all' ? 'All Projects' : p }}</option>
        </select>
        <select v-model="filters.site" class="px-2 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-xs">
          <option v-for="s in uniqueSites" :key="s" :value="s">{{ s === 'all' ? 'All Sites' : s }}</option>
        </select>
      </div>
    </div>

    <!-- Partially Paid / Dues Alert Banner -->
    <div v-if="partiallyPaidWages.length > 0" class="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 flex items-center justify-between gap-3 text-xs shrink-0">
      <div class="flex items-center gap-2">
        <UIcon name="i-heroicons-exclamation-triangle" class="w-5 h-5 text-amber-500 shrink-0" />
        <div>
          <span class="font-bold text-amber-700 dark:text-amber-300">
            {{ partiallyPaidWages.length }} employee(s) have unpaid salary balance (total ₹{{ totalBalanceDue.toLocaleString() }})
          </span>
          <span class="text-gray-500 dark:text-gray-400 ml-1">
            due to wage rate/attendance edits after initial disbursement.
          </span>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <UButton size="xs" color="warning" variant="solid" icon="i-heroicons-banknotes" @click="handleDisburseAll">
          Disburse All Dues (₹{{ totalBalanceDue.toLocaleString() }})
        </UButton>
      </div>
    </div>

    <!-- Table -->
    <div class="flex-1 bg-white dark:bg-gray-900 rounded-lg shadow-sm border border-gray-200 dark:border-gray-800 overflow-hidden min-h-0 relative">
      <div v-if="loading" class="absolute inset-0 z-20 flex items-center justify-center bg-white/60 dark:bg-gray-950/60 backdrop-blur-[2px]">
        <UIcon name="i-heroicons-arrow-path" class="w-8 h-8 animate-spin text-primary" />
      </div>

      <div class="overflow-auto h-full scrollbar-thin">
        <table class="w-full text-left border-collapse text-xs">
          <thead class="sticky top-0 z-10 bg-gray-900 text-gray-400 text-[10px] font-bold uppercase tracking-wider border-b border-gray-800">
            <tr>
              <th class="p-2 w-44">Employee</th>
              <th class="p-2 w-20 text-center text-indigo-400">Rate / Day</th>
              <th class="p-2 w-16 text-center text-indigo-400">Wage Days</th>
              <th class="p-2 w-24 text-right">Gross Salary</th>
              <th class="p-2 w-16 text-center">EPF</th>
              <th class="p-2 w-16 text-center">ESIC</th>
              <th class="p-2 w-14 text-center" :class="calculatePT ? 'text-amber-400 font-bold' : ''">P.Tax</th>
              <th class="p-2 w-16 text-center">Other Ded</th>
              <th class="p-2 w-24 text-center text-rose-400">Adv. Deduction</th>
              <th class="p-2 w-28 text-right text-emerald-400 font-black">Net Salary</th>
              <th class="p-2 w-36 text-center">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-800 font-mono">
            <tr v-for="wage in filteredWages" :key="wage._id" class="hover:bg-gray-50 dark:hover:bg-gray-800/50">
              <td class="p-2 font-sans border-r border-gray-50 dark:border-gray-800">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <div class="font-bold text-gray-900 dark:text-gray-100 truncate">{{ wage.master_roll_id?.employee_name || 'N/A' }}</div>
                  
                  <!-- Advance available badge -->
                  <span v-if="((wage.advance_balance || 0) + (wage.advance_deduction || 0)) > 0" class="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[8px] font-black bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/50 shrink-0" :title="'Max allowable advance repayment: ₹' + ((wage.advance_balance || 0) + (wage.advance_deduction || 0))">
                    Adv Avail: ₹{{ (wage.advance_balance || 0) + (wage.advance_deduction || 0) }}
                  </span>

                  <!-- Partially Paid / Balance Due Badge -->
                  <span 
                    v-if="wage.payment_status === 'PARTIALLY_PAID' || (wage.balance_due && wage.balance_due > 0)" 
                    class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40 shrink-0" 
                    :title="'Partially paid. Paid: ₹' + (wage.paid_amount || 0).toLocaleString() + ', Remaining Due: ₹' + (wage.balance_due || 0).toLocaleString()"
                  >
                    <UIcon name="i-heroicons-exclamation-circle" class="w-3 h-3 text-amber-500" />
                    <span>Due: ₹{{ (wage.balance_due || 0).toLocaleString() }}</span>
                  </span>

                  <span 
                    v-else-if="wage.payment_status === 'PAID'" 
                    class="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[8px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0"
                  >
                    Paid
                  </span>
                </div>
                <div class="text-[9px] text-gray-500 uppercase truncate">{{ wage.project }} • {{ wage.site }}</div>
              </td>
              <td class="p-1.5 border-r border-gray-50 dark:border-gray-800 text-center">
                <div class="flex items-center justify-center gap-1 bg-gray-50 dark:bg-gray-800 px-1 py-0.5 rounded border border-gray-200 dark:border-gray-700">
                  <span class="text-[9px] text-gray-400 font-bold">₹</span>
                  <input 
                    type="number" 
                    v-model.number="editedWages[wage._id].p_day_wage" 
                    @input="onRateOrDaysChange(wage._id)" 
                    class="w-16 bg-transparent border-none text-center text-xs font-black text-indigo-600 dark:text-indigo-400 focus:ring-0 p-0" 
                    placeholder="Rate"
                  />
                </div>
              </td>
              <td class="p-1.5 border-r border-gray-50 dark:border-gray-800 text-center">
                <input 
                  type="number" 
                  v-model.number="editedWages[wage._id].wage_days" 
                  @input="onRateOrDaysChange(wage._id)" 
                  class="w-14 px-1 py-0.5 text-center bg-gray-50 dark:bg-gray-800 border rounded font-bold focus:ring-0 text-xs" 
                />
              </td>
              <td class="p-1.5 border-r border-gray-50 dark:border-gray-800 text-right">
                <input 
                  type="number" 
                  v-model.number="editedWages[wage._id].gross_salary" 
                  @input="onGrossChange(wage._id)" 
                  class="w-20 px-1 py-0.5 text-right bg-gray-50 dark:bg-gray-800 border rounded font-bold font-mono focus:ring-0 text-xs" 
                />
              </td>
              <td class="p-1.5 border-r border-gray-50 dark:border-gray-800 text-center">
                <input 
                  type="number" 
                  v-model.number="editedWages[wage._id].epf_deduction" 
                  @input="calculateWageNet(wage._id)" 
                  class="w-16 px-1 py-0.5 text-center bg-gray-50 dark:bg-gray-800 border rounded text-xs" 
                />
              </td>
              <td class="p-1.5 border-r border-gray-50 dark:border-gray-800 text-center">
                <input 
                  type="number" 
                  v-model.number="editedWages[wage._id].esic_deduction" 
                  @input="calculateWageNet(wage._id)" 
                  class="w-16 px-1 py-0.5 text-center bg-gray-50 dark:bg-gray-800 border rounded text-xs" 
                />
              </td>
              <td
                class="p-1.5 border-r border-gray-50 dark:border-gray-800 text-center"
                :class="getWagePtCheck(wage._id).status !== 'OK'
                  ? 'bg-rose-50/90 dark:bg-rose-950/30 ring-1 ring-inset ring-rose-400'
                  : (calculatePT ? 'bg-amber-500/10 dark:bg-amber-500/20' : '')"
                :title="getWagePtCheck(wage._id).status !== 'OK' ? `WB PT Due: Expected ₹${getWagePtCheck(wage._id).expectedPt}` : ''"
              >
                <input 
                  type="number" 
                  v-model.number="editedWages[wage._id].professional_tax" 
                  @input="calculateWageNet(wage._id)" 
                  class="w-14 px-1 py-0.5 text-center bg-gray-50 dark:bg-gray-800 border rounded text-xs" 
                  :class="getWagePtCheck(wage._id).status !== 'OK'
                    ? 'text-rose-600 dark:text-rose-400 font-black border-rose-400'
                    : (calculatePT ? 'text-amber-600 dark:text-amber-400 font-bold border-amber-300' : 'text-gray-700 dark:text-gray-300')" 
                  placeholder="0" 
                />
                <div v-if="getWagePtCheck(wage._id).status !== 'OK'" class="text-[8px] font-black text-rose-600 dark:text-rose-400 leading-none mt-0.5">
                  Due ₹{{ getWagePtCheck(wage._id).expectedPt }}
                </div>
              </td>
              <td class="p-1.5 border-r border-gray-50 dark:border-gray-800 text-center">
                <input 
                  type="number" 
                  v-model.number="editedWages[wage._id].other_deduction" 
                  @input="calculateWageNet(wage._id)" 
                  class="w-14 px-1 py-0.5 text-center bg-gray-50 dark:bg-gray-800 border rounded text-xs text-orange-600" 
                  placeholder="0" 
                />
              </td>
              <td class="p-1.5 border-r border-gray-50 dark:border-gray-800 text-center" :class="{'bg-rose-50/20 dark:bg-rose-950/10': ((wage.advance_balance || 0) + (wage.advance_deduction || 0)) > 0}">
                <input 
                  type="number" 
                  v-model.number="editedWages[wage._id].advance_deduction" 
                  @input="calculateWageNet(wage._id)" 
                  class="w-18 px-1 py-0.5 text-center bg-gray-50 dark:bg-gray-800 border rounded font-bold text-rose-600 text-xs" 
                  :class="editedWages[wage._id]?.advance_deduction > ((wage.advance_balance || 0) + (wage.advance_deduction || 0)) ? 'border-red-500 ring-1 ring-red-500' : 'border-rose-200 dark:border-rose-800'" 
                  :placeholder="'Max: ' + ((wage.advance_balance || 0) + (wage.advance_deduction || 0))" 
                />
              </td>
              <td class="p-2 text-right font-mono text-xs border-r border-gray-50 dark:border-gray-800">
                <div class="font-black text-emerald-600 dark:text-emerald-400">
                  ₹{{ Math.round(editedWages[wage._id]?.net_salary || 0).toLocaleString() }}
                </div>
                <div v-if="wage.payment_status === 'PARTIALLY_PAID' || (wage.balance_due && wage.balance_due > 0)" class="text-[8.5px] text-amber-600 dark:text-amber-400 font-sans font-medium whitespace-nowrap">
                  Paid: ₹{{ (wage.paid_amount || 0).toLocaleString() }} | Due: ₹{{ (wage.balance_due || 0).toLocaleString() }}
                </div>
              </td>
              <td class="p-2 text-center font-sans flex items-center justify-center gap-1">
                <!-- 1-Click Disburse Balance Button -->
                <UButton 
                  v-if="wage.payment_status === 'PARTIALLY_PAID' || (wage.balance_due && wage.balance_due > 0)" 
                  size="xs" 
                  color="warning" 
                  variant="solid" 
                  icon="i-heroicons-banknotes" 
                  :title="'Disburse balance ₹' + (wage.balance_due || 0).toLocaleString()" 
                  @click="handleDisburseSingle(wage)"
                >
                  Pay ₹{{ wage.balance_due }}
                </UButton>

                <UButton size="xs" color="success" icon="i-heroicons-check" title="Save Changes" @click="handleSaveSingle(wage._id)" />
                <UButton size="xs" variant="ghost" icon="i-heroicons-arrow-down-tray" title="Download Slip" @click="onDownloadSlip(wage)" />
                <UButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" title="Delete Wage" @click="handleDeleteSingle(wage._id)" />
              </td>
            </tr>
          </tbody>
        </table>
        <div v-if="filteredWages.length === 0 && !loading" class="p-8 text-center text-gray-400 font-bold uppercase tracking-widest text-xs">
          No wage records found for {{ month }}.
        </div>
      </div>
    </div>

    <!-- Strict Red-Alert Professional Tax Confirmation Modal (Edit) -->
    <UModal v-model:open="showPtAlertModal" :ui="{ content: 'w-full sm:max-w-lg' }">
      <template #header>
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <UIcon name="i-heroicons-exclamation-triangle" class="w-6 h-6" />
          </div>
          <div>
            <h3 class="text-sm sm:text-base font-black uppercase tracking-tight text-rose-700 dark:text-rose-400">
              Statutory Alert: Professional Tax Missing
            </h3>
            <p class="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
              {{ ptEraThresholdLabel }}
            </p>
          </div>
        </div>
      </template>

      <template #body>
        <div v-if="pendingEditPtIssue" class="space-y-4 text-xs">
          <div class="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 space-y-1.5">
            <p class="font-bold">
              <strong>{{ pendingEditPtIssue.employeeName }}</strong> has Gross Salary <span class="font-mono">₹{{ Math.round(pendingEditPtIssue.grossSalary).toLocaleString() }}</span> for <span class="font-mono">{{ month }}</span>, requiring <span class="font-mono font-black">₹{{ pendingEditPtIssue.expectedPt.toLocaleString() }}</span> WB PT (currently <span class="font-mono">₹{{ pendingEditPtIssue.enteredPt.toLocaleString() }}</span>).
            </p>
            <p class="text-[11px] text-rose-700 dark:text-rose-300">
              Saving without statutory PT will under-deduct liability and recalculate General Ledger entries without PT.
            </p>
          </div>

          <label class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 cursor-pointer select-none">
            <input type="checkbox" v-model="ptBypassConfirmed" class="mt-0.5 rounded accent-rose-600 w-4 h-4" />
            <span class="text-[11px] font-bold text-slate-700 dark:text-zinc-200 leading-snug">
              I confirm this employee is exempt from West Bengal Professional Tax (e.g., non-West Bengal site or statutory exemption).
            </span>
          </label>

          <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-zinc-700">
            <UButton color="neutral" variant="outline" label="Cancel" @click="showPtAlertModal = false" />
            <UButton
              color="error"
              variant="soft"
              icon="i-heroicons-shield-exclamation"
              :disabled="!ptBypassConfirmed || loading"
              :loading="loading"
              label="Update Anyway Without PT"
              @click="confirmBypassPtAndUpdate"
            />
            <UButton
              color="success"
              icon="i-heroicons-check-circle"
              :label="`Apply ₹${pendingEditPtIssue.expectedPt} PT & Review`"
              @click="applyPtToEditRowAndReview"
            />
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
