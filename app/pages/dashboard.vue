<script setup lang="ts">
import { ref, onMounted, watch, computed, reactive } from 'vue'
import { useAuth } from '../composables/useAuth'
import { formatDate as sharedFormatDate, formatDateTime as sharedFormatDateTime } from '../utils/formatters'

definePageMeta({
  layout: 'default'
});

const { user, selectedFirmId, apiFetch, selectFirm } = useAuth()
const toast = useToast()

const api = {
  get: (url: string) => apiFetch('/api' + url),
  post: (url: string, body?: any) => apiFetch('/api' + url, { method: 'POST', body }),
  put: (url: string, body?: any) => apiFetch('/api' + url, { method: 'PUT', body }),
  delete: (url: string) => apiFetch('/api' + url, { method: 'DELETE' }),
}

// Navigation Tabs
const activeTab = ref<'overview' | 'team' | 'settings'>('overview')

// Summary & KPI Data
const summary = ref<any>(null)
const summaryLoading = ref(false)
const gstEnabled = ref(true)
const updatingGst = ref(false)

const activity = ref<any[]>([])
const loading = ref(false)

// Member CRUD state
const members = ref<any[]>([])
const membersLoading = ref(false)
const isMemberSlideoverOpen = ref(false)
const savingMember = ref(false)
const selectedMember = ref<any>(null)
const memberCategoryFilter = ref<'all' | 'Staff' | 'Supervisor' | 'Subcontractor'>('all')
const confirmDeleteUserId = ref<string | null>(null)
const deletingMemberId = ref<string | null>(null)

const memberForm = reactive({
  name: '',
  email: '',
  password: '',
  grade: 'Staff',
  status: 'active',
  role: 'standard',
  phone: '',
  panNumber: '',
  assignedProjectIds: '',
  coaLinkMode: 'AUTO_CREATE',
  existingLedgerHead: ''
})

const getFirmId = (firmObj: any) => {
  if (!firmObj) return ''
  if (typeof firmObj === 'string') return firmObj
  return firmObj.id || firmObj._id || ''
}

const activeFirm = computed(() => {
  if (!selectedFirmId.value || !user.value) return null
  const f = user.value.firms?.find((x: any) => getFirmId(x.firm) === selectedFirmId.value)
  return typeof f?.firm === 'object' ? f.firm : null
})

const activeFirmName = computed(() => {
  return activeFirm.value?.name || 'Selected Firm'
})

const isVaultModalOpen = ref(false)
const isChangePasswordModalOpen = ref(false)

const onPasswordChanged = (payload: { loggedOutAllDevices: boolean }) => {
  if (!payload.loggedOutAllDevices) {
    api.get('/auth/security-logs?limit=5').then(res => {
      activity.value = res.logs || []
    }).catch(() => {})
  }
}

const activeFirmGrade = computed(() => {
  if (!selectedFirmId.value || !user.value) return null
  const f = user.value.firms?.find((x: any) => getFirmId(x.firm) === selectedFirmId.value)
  return f?.grade || null
})

const isOwnerOrAdmin = computed(() => {
  return ['Owner', 'Admin'].includes(activeFirmGrade.value || '')
})

const gradeOptions = computed(() => {
  const options = [
    { label: 'Admin', value: 'Admin' },
    { label: 'Manager', value: 'Manager' },
    { label: 'Staff', value: 'Staff' },
    { label: 'Supervisor / Site Engineer', value: 'Supervisor' },
    { label: 'Subcontractor (Direct Expense / TDS)', value: 'Subcontractor' }
  ]
  if (activeFirmGrade.value === 'Owner') {
    options.unshift({ label: 'Owner', value: 'Owner' })
  }
  return options
})

const statusOptions = [
  { label: 'Active', value: 'active' },
  { label: 'Pending Approval', value: 'pending' },
  { label: 'Suspended', value: 'suspended' }
]

const roleOptions = [
  { label: 'Standard User', value: 'standard' },
  { label: 'SuperAdmin', value: 'superadmin' }
]

const filteredMembers = computed(() => {
  if (memberCategoryFilter.value === 'all') return members.value
  return members.value.filter(m => m.grade === memberCategoryFilter.value)
})

const formatINR = (n: number | undefined | null) => {
  if (n == null || isNaN(n)) return '₹0'
  return '₹' + new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0
  }).format(n)
}

const formatDate = (date: string) => {
  return sharedFormatDate(date, '')
}

const formatDateTime = (date: string) => {
  return sharedFormatDateTime(date, '')
}

const getSeverityColor = (severity: string) => {
  if (severity === 'critical' || severity === 'high') return 'error'
  if (severity === 'medium') return 'warning'
  return 'primary'
}

const getSeverityIcon = (severity: string) => {
  if (severity === 'critical' || severity === 'high') return 'i-heroicons-exclamation-triangle'
  if (severity === 'medium') return 'i-heroicons-exclamation-circle'
  return 'i-heroicons-information-circle'
}

const fetchGstStatus = async () => {
  if (!selectedFirmId.value) return
  try {
    const res = await api.get('/firms/settings/gst')
    if (res.success && res.data) {
      gstEnabled.value = res.data.gst_enabled
    }
  } catch (err: any) {
    console.error('Error fetching GST status:', err)
  }
}

const toggleGst = async (val: any) => {
  const enabled = !!val
  if (!selectedFirmId.value || !isOwnerOrAdmin.value) return
  updatingGst.value = true
  try {
    const res = await api.post('/firms/settings/gst', { enabled })
    if (res.success) {
      toast.add({ title: 'Success', description: res.message || 'GST configuration saved', color: 'success' })
      gstEnabled.value = enabled
    }
  } catch (err: any) {
    toast.add({ title: 'Error toggling GST settings', description: err.message, color: 'error' })
    gstEnabled.value = !enabled
  } finally {
    updatingGst.value = false
  }
}

const fetchMembers = async () => {
  if (!selectedFirmId.value || !isOwnerOrAdmin.value) return
  membersLoading.value = true
  try {
    const res = await api.get(`/firms/${selectedFirmId.value}/members`)
    members.value = res.members || []
  } catch (err: any) {
    toast.add({ title: 'Error fetching members', description: err.message, color: 'error' })
  } finally {
    membersLoading.value = false
  }
}

const fetchDashboardSummary = async () => {
  if (!selectedFirmId.value) return
  summaryLoading.value = true
  try {
    const res = await api.get(`/dashboard/summary?firmId=${selectedFirmId.value}`)
    if (res.success && res.data) {
      summary.value = res.data
    }
  } catch (err: any) {
    console.error('Error fetching dashboard summary:', err)
  } finally {
    summaryLoading.value = false
  }
}

const fetchData = async () => {
  if (!selectedFirmId.value) return

  loading.value = true
  try {
    await Promise.all([
      fetchDashboardSummary(),
      api.get('/auth/security-logs?limit=5').then(res => {
        activity.value = res.logs || []
      }).catch(() => {})
    ])

    if (isOwnerOrAdmin.value) {
      await Promise.all([
        fetchMembers(),
        fetchGstStatus()
      ])
    }
  } catch (err: any) {
    toast.add({ title: 'Error fetching dashboard data', description: err.message, color: 'error' })
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (user.value && selectedFirmId.value) {
    fetchData()
  }
})

watch([selectedFirmId, isOwnerOrAdmin], () => {
  confirmDeleteUserId.value = null
  if (selectedFirmId.value) {
    fetchData()
  } else {
    members.value = []
    summary.value = null
  }
})

const openMemberSlideover = (member: any = null, defaultGrade: string = 'Staff') => {
  selectedMember.value = member
  if (member) {
    memberForm.name = member.name
    memberForm.email = member.email
    memberForm.password = ''
    memberForm.grade = member.grade
    memberForm.status = member.status || 'active'
    memberForm.role = member.role || 'standard'
    memberForm.phone = member.phone || ''
    memberForm.panNumber = member.panNumber || ''
    memberForm.assignedProjectIds = Array.isArray(member.assignedProjectIds) ? member.assignedProjectIds.join(', ') : ''
    memberForm.coaLinkMode = 'AUTO_CREATE'
    memberForm.existingLedgerHead = member.linkedLedgerHead || ''
  } else {
    memberForm.name = ''
    memberForm.email = ''
    memberForm.password = ''
    memberForm.grade = defaultGrade
    memberForm.status = 'active'
    memberForm.role = 'standard'
    memberForm.phone = ''
    memberForm.panNumber = ''
    memberForm.assignedProjectIds = ''
    memberForm.coaLinkMode = 'AUTO_CREATE'
    memberForm.existingLedgerHead = ''
  }
  isMemberSlideoverOpen.value = true
}

const onMemberSubmit = async () => {
  savingMember.value = true
  try {
    if (selectedMember.value) {
      const payload: any = {
        name: memberForm.name,
        email: memberForm.email,
        grade: memberForm.grade,
        status: memberForm.status,
        role: memberForm.role
      }
      if (memberForm.grade === 'Supervisor' || memberForm.grade === 'Subcontractor') {
        payload.assignedProjectIds = memberForm.assignedProjectIds
          ? memberForm.assignedProjectIds.split(',').map((s: string) => s.trim()).filter(Boolean)
          : []
        if (memberForm.grade === 'Subcontractor') {
          payload.panNumber = memberForm.panNumber?.trim()?.toUpperCase() || undefined
        }
      }
      const res = await api.put(`/firms/${selectedFirmId.value}/members/${selectedMember.value.userId}`, payload)
      toast.add({ title: 'Success', description: res.message || 'Member updated successfully', color: 'success' })
    } else {
      const payload: any = {
        email: memberForm.email,
        grade: memberForm.grade,
        name: memberForm.name,
        password: memberForm.password || undefined,
        status: memberForm.status,
        role: memberForm.role
      }
      if (memberForm.grade === 'Supervisor') {
        payload.phone = memberForm.phone?.trim() || undefined
        payload.coaLinkMode = memberForm.coaLinkMode
        if (memberForm.coaLinkMode === 'LINK_EXISTING' && memberForm.existingLedgerHead) {
          payload.existingLedgerHead = memberForm.existingLedgerHead.trim()
        }
        if (memberForm.assignedProjectIds) {
          payload.assignedProjectIds = memberForm.assignedProjectIds
            .split(',')
            .map((s: string) => s.trim())
            .filter(Boolean)
        }
      } else if (memberForm.grade === 'Subcontractor') {
        payload.panNumber = memberForm.panNumber?.trim()?.toUpperCase() || undefined
        if (memberForm.assignedProjectIds) {
          payload.assignedProjectIds = memberForm.assignedProjectIds
            .split(',')
            .map((s: string) => s.trim())
            .filter(Boolean)
        }
      }
      const res = await api.post(`/firms/${selectedFirmId.value}/members`, payload)
      toast.add({ title: 'Success', description: res.message || 'Member added successfully', color: 'success' })
    }
    isMemberSlideoverOpen.value = false
    fetchMembers()
  } catch (err: any) {
    toast.add({ title: 'Error', description: err.message, color: 'error' })
  } finally {
    savingMember.value = false
  }
}

const requestDeleteMember = (userId: string) => {
  if (userId === user.value?.id) {
    toast.add({ title: 'Invalid action', description: 'You cannot remove yourself from the firm', color: 'error' })
    return
  }
  confirmDeleteUserId.value = userId
}

const confirmDeleteMember = async (userId: string) => {
  deletingMemberId.value = userId
  try {
    const res = await api.delete(`/firms/${selectedFirmId.value}/members/${userId}`)
    toast.add({ title: 'Success', description: res.message || 'Member removed', color: 'success' })
    confirmDeleteUserId.value = null
    fetchMembers()
  } catch (err: any) {
    toast.add({ title: 'Error', description: err.message, color: 'error' })
  } finally {
    deletingMemberId.value = null
  }
}
</script>

<template>
  <div class="relative min-h-[calc(100vh-5rem)] w-full text-white antialiased selection:bg-white/25 selection:text-white">
    <!-- Full-Bleed Local Emerald Forest Backdrop (0% Raw Scrim, Zero External Requests) -->
    <img
      src="/images/photo-1475924156734-496f6cac6ec1.jpg"
      alt="Sunlit Emerald Forest backdrop"
      class="pointer-events-none fixed inset-0 z-0 h-full w-full select-none object-cover"
    />
    <div
      aria-hidden="true"
      class="pointer-events-none fixed inset-0 z-0 bg-black/0"
    />

    <!-- Foreground Crystal Glass Workspace (0% Fill · 0px Blur · Specular Edges) -->
    <div class="relative z-10 w-full max-w-none space-y-5 px-4 py-5 md:py-6 md:pr-6 md:pl-8">

      <!-- Top Executive Header -->
      <header class="flex flex-col justify-between gap-4 rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent p-5 shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none sm:flex-row sm:items-center">
        <div>
          <div class="flex flex-wrap items-center gap-2.5">
            <h1 class="text-2xl font-black tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              Dashboard
            </h1>
            <span
              v-if="activeFirmGrade"
              class="rounded-full border border-white/35 bg-transparent px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-emerald-200 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
            >
              {{ activeFirmGrade }}
            </span>
          </div>
          <p class="mt-1 text-xs text-white/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
            <span class="font-bold text-white">{{ activeFirmName }}</span>
            <span class="mx-1.5 text-white/60">•</span>
            <span>Welcome, {{ user?.name }}</span>
          </p>
        </div>

        <!-- Header Actions -->
        <div class="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border border-indigo-300/50 border-t-indigo-200/80 bg-indigo-500/15 px-3.5 py-2 text-xs font-bold text-indigo-100 shadow-[0_8px_24px_rgba(0,0,0,0.2)] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-200/80 hover:bg-indigo-500/25"
            @click="isChangePasswordModalOpen = true"
          >
            <UIcon name="i-heroicons-key" class="h-4 w-4 text-indigo-200" />
            <span>Change Password</span>
          </button>

          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border border-emerald-300/50 border-t-emerald-200/80 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-100 shadow-[0_8px_24px_rgba(0,0,0,0.2)] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-200/80 hover:bg-emerald-500/25"
            @click="isVaultModalOpen = true"
          >
            <UIcon name="i-heroicons-shield-check" class="h-4 w-4 text-emerald-300" />
            <span>Password Vault</span>
          </button>

          <div
            v-if="!selectedFirmId"
            class="animate-pulse rounded-full border border-amber-300/60 bg-transparent px-3.5 py-1.5 text-xs font-semibold text-amber-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
          >
            Please select a firm to view data
          </div>

          <template v-else>
            <NuxtLink
              to="/master-roll"
              class="inline-flex items-center gap-1.5 rounded-2xl border border-white/30 border-t-white/50 bg-transparent px-3.5 py-2 text-xs font-bold text-white no-underline drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all duration-200 hover:-translate-y-0.5 hover:border-white/60 hover:bg-white/[0.06]"
            >
              <UIcon name="i-heroicons-user-group" class="h-4 w-4" />
              <span>Master Roll</span>
            </NuxtLink>

            <NuxtLink
              to="/accounting/daybook"
              class="inline-flex items-center gap-1.5 rounded-2xl border border-white/45 border-t-white/70 bg-transparent px-3.5 py-2 text-xs font-bold text-emerald-200 no-underline shadow-[0_8px_24px_rgba(0,0,0,0.2)] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all duration-200 hover:-translate-y-0.5 hover:border-white/75 hover:bg-white/[0.08]"
            >
              <UIcon name="i-heroicons-document-plus" class="h-4 w-4" />
              <span>Post Voucher</span>
            </NuxtLink>
          </template>
        </div>
      </header>

      <!-- Segmented Navigation Tabs -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Dashboard Sections"
          class="flex flex-wrap items-center gap-1 rounded-2xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent p-1 shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'overview'"
            :class="activeTab === 'overview'
              ? 'border-white/55 bg-white/[0.08] font-bold text-white'
              : 'border-transparent bg-transparent font-medium text-white/85 hover:border-white/25 hover:bg-white/[0.04] hover:text-white'"
            class="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all"
            @click="activeTab = 'overview'"
          >
            <UIcon name="i-heroicons-chart-pie" class="h-4 w-4" />
            <span>Executive Overview</span>
          </button>

          <button
            v-if="isOwnerOrAdmin"
            type="button"
            role="tab"
            :aria-selected="activeTab === 'team'"
            :class="activeTab === 'team'
              ? 'border-white/55 bg-white/[0.08] font-bold text-white'
              : 'border-transparent bg-transparent font-medium text-white/85 hover:border-white/25 hover:bg-white/[0.04] hover:text-white'"
            class="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all"
            @click="activeTab = 'team'"
          >
            <UIcon name="i-heroicons-user-group" class="h-4 w-4" />
            <span>Team &amp; Subcontractors</span>
            <span class="rounded-full border border-white/30 bg-transparent px-1.5 py-0 text-[9px] font-bold text-emerald-200">
              {{ members.length }}
            </span>
          </button>

          <button
            v-if="isOwnerOrAdmin"
            type="button"
            role="tab"
            :aria-selected="activeTab === 'settings'"
            :class="activeTab === 'settings'
              ? 'border-white/55 bg-white/[0.08] font-bold text-white'
              : 'border-transparent bg-transparent font-medium text-white/85 hover:border-white/25 hover:bg-white/[0.04] hover:text-white'"
            class="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all"
            @click="activeTab = 'settings'"
          >
            <UIcon name="i-heroicons-cog-6-tooth" class="h-4 w-4" />
            <span>Firm Settings &amp; Audit</span>
          </button>
        </div>

        <div class="hidden items-center gap-2 rounded-full border border-white/25 bg-transparent px-3.5 py-1.5 text-xs font-medium text-white/95 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] md:flex">
          <span class="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.9)]"></span>
          <span>GL Double-Entry Active</span>
        </div>
      </div>

      <!-- ═══════════════════════════════════════════════════════════════════ -->
      <!-- TAB 1: EXECUTIVE OVERVIEW                                           -->
      <!-- ═══════════════════════════════════════════════════════════════════ -->
      <div v-if="activeTab === 'overview'" class="space-y-5">

        <!-- 6-Grid KPI Cards -->
        <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">

          <!-- Card 1: Gross Revenue -->
          <article class="rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent p-4 shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none transition-all duration-300 hover:-translate-y-0.5 hover:border-white/55 hover:bg-white/[0.05]">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold tracking-wider text-white/90 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Gross Turnover</span>
              <span class="flex h-8 w-8 items-center justify-center rounded-2xl border border-white/30 bg-transparent text-emerald-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                <UIcon name="i-heroicons-chart-bar" class="h-4 w-4" />
              </span>
            </div>
            <p class="mt-2.5 text-xl font-black text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {{ formatINR(summary?.metrics?.revenue) }}
            </p>
            <p class="mt-1 truncate text-[10px] text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Current Period Sales</p>
          </article>

          <!-- Card 2: Receivables (Sundry Debtors) -->
          <article class="rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent p-4 shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none transition-all duration-300 hover:-translate-y-0.5 hover:border-white/55 hover:bg-white/[0.05]">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold tracking-wider text-white/90 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Receivables (AR)</span>
              <span class="flex h-8 w-8 items-center justify-center rounded-2xl border border-white/30 bg-transparent text-sky-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                <UIcon name="i-heroicons-arrow-trending-up" class="h-4 w-4" />
              </span>
            </div>
            <p class="mt-2.5 text-xl font-black text-sky-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {{ formatINR(summary?.metrics?.receivables) }}
            </p>
            <p class="mt-1 truncate text-[10px] text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Sundry Debtors Balance</p>
          </article>

          <!-- Card 3: Payables (Sundry Creditors) -->
          <article class="rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent p-4 shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none transition-all duration-300 hover:-translate-y-0.5 hover:border-white/55 hover:bg-white/[0.05]">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold tracking-wider text-white/90 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Payables (AP)</span>
              <span class="flex h-8 w-8 items-center justify-center rounded-2xl border border-white/30 bg-transparent text-amber-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                <UIcon name="i-heroicons-arrow-trending-down" class="h-4 w-4" />
              </span>
            </div>
            <p class="mt-2.5 text-xl font-black text-amber-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {{ formatINR(summary?.metrics?.payables) }}
            </p>
            <p class="mt-1 truncate text-[10px] text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Sundry Creditors Outstanding</p>
          </article>

          <!-- Card 4: Statutory Liabilities (GST + TDS) -->
          <article class="rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent p-4 shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none transition-all duration-300 hover:-translate-y-0.5 hover:border-white/55 hover:bg-white/[0.05]">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold tracking-wider text-white/90 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Tax Liabilities</span>
              <span class="flex h-8 w-8 items-center justify-center rounded-2xl border border-white/30 bg-transparent text-rose-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                <UIcon name="i-heroicons-receipt-percent" class="h-4 w-4" />
              </span>
            </div>
            <p class="mt-2.5 text-xl font-black text-rose-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {{ formatINR(summary?.metrics?.statutoryTax) }}
            </p>
            <p class="mt-1 truncate text-[10px] text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              TDS: {{ formatINR(summary?.metrics?.tdsDue) }} | GST: {{ formatINR(summary?.metrics?.gstDue) }}
            </p>
          </article>

          <!-- Card 5: Inventory Stock Value -->
          <article class="rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent p-4 shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none transition-all duration-300 hover:-translate-y-0.5 hover:border-white/55 hover:bg-white/[0.05]">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold tracking-wider text-white/90 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Stock Valuation</span>
              <span class="flex h-8 w-8 items-center justify-center rounded-2xl border border-white/30 bg-transparent text-teal-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                <UIcon name="i-heroicons-cube" class="h-4 w-4" />
              </span>
            </div>
            <p class="mt-2.5 text-xl font-black text-teal-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {{ formatINR(summary?.metrics?.stockValue) }}
            </p>
            <p class="mt-1 truncate text-[10px] text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Live Inventory Assets</p>
          </article>

          <!-- Card 6: Workforce & Bills -->
          <article class="rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent p-4 shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none transition-all duration-300 hover:-translate-y-0.5 hover:border-white/55 hover:bg-white/[0.05]">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold tracking-wider text-white/90 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Muster Roll</span>
              <span class="flex h-8 w-8 items-center justify-center rounded-2xl border border-white/30 bg-transparent text-indigo-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                <UIcon name="i-heroicons-user-group" class="h-4 w-4" />
              </span>
            </div>
            <p class="mt-2.5 text-xl font-black text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {{ summary?.metrics?.activeWorkers ?? 0 }} <span class="text-xs font-semibold text-white/80">Workers</span>
            </p>
            <p class="mt-1 truncate text-[10px] text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">{{ summary?.metrics?.activeBillsCount ?? 0 }} Registered Bills</p>
          </article>
        </div>

        <!-- Compliance & Balance Status Alert -->
        <div class="flex flex-col items-center justify-between gap-2 rounded-2xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent p-3.5 text-xs shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none sm:flex-row">
          <div class="flex items-center gap-2 font-medium text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
            <UIcon name="i-heroicons-check-badge" class="h-5 w-5 shrink-0 text-emerald-200" />
            <span>Accounting Engine Status: <strong class="text-emerald-200">Double-Entry Invariant Verified</strong> across all journals</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-full border border-emerald-300/50 bg-transparent px-2.5 py-0.5 text-[10px] font-bold text-emerald-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              FY: {{ summary?.financialYear || '2026-27' }}
            </span>
            <span
              class="rounded-full border bg-transparent px-2.5 py-0.5 text-[10px] font-bold drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
              :class="summary?.compliance?.isPeriodLocked ? 'border-rose-300/60 text-rose-200' : 'border-white/40 text-white'"
            >
              {{ summary?.compliance?.isPeriodLocked ? 'PERIOD LOCKED' : 'OPEN FOR POSTING' }}
            </span>
          </div>
        </div>

        <!-- 2-Column Section: Recent Activity & Quick Navigation -->
        <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">

          <!-- Left 2 Cols: Recent Financial Vouchers Activity -->
          <section class="overflow-hidden rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none lg:col-span-2">
            <div class="flex items-center justify-between border-b border-white/20 px-5 py-3.5">
              <div class="flex items-center gap-2">
                <UIcon name="i-heroicons-queue-list" class="h-4 w-4 text-emerald-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]" />
                <h3 class="text-sm font-bold tracking-wider text-white uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Recent Financial Activity</h3>
              </div>
              <NuxtLink
                to="/accounting/daybook"
                class="rounded-xl border border-white/30 bg-transparent px-3 py-1 text-xs font-bold text-white no-underline drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all hover:border-white/60 hover:bg-white/[0.08]"
              >
                View Daybook
              </NuxtLink>
            </div>

            <div v-if="summary?.recentVouchers?.length > 0" class="divide-y divide-white/15">
              <div
                v-for="v in summary.recentVouchers"
                :key="v._id"
                class="flex items-center justify-between p-3.5 transition-colors duration-200 hover:bg-white/[0.05]"
              >
                <div class="flex min-w-0 items-center gap-3">
                  <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-transparent text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    <UIcon
                      :name="v.voucherType === 'SALES' ? 'i-heroicons-arrow-up-right' : v.voucherType === 'PURCHASE' ? 'i-heroicons-arrow-down-left' : 'i-heroicons-arrows-right-left'"
                      class="h-4 w-4"
                    />
                  </div>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <p class="truncate text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">{{ v.accountHead }}</p>
                      <span
                        class="rounded-full border border-white/30 bg-transparent px-2 py-0 text-[9px] font-bold uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
                        :class="v.voucherType === 'SALES' ? 'text-emerald-200' : v.voucherType === 'PURCHASE' ? 'text-sky-200' : 'text-white/90'"
                      >
                        {{ v.voucherType }}
                      </span>
                    </div>
                    <p class="mt-0.5 truncate text-[11px] text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                      <span class="font-mono text-[10px] text-white/95">{{ v.voucherNo }}</span>
                      <span v-if="v.narration" class="ml-1.5">• {{ v.narration }}</span>
                    </p>
                  </div>
                </div>

                <div class="ml-3 shrink-0 text-right">
                  <p v-if="v.debitAmount > 0" class="text-xs font-extrabold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                    {{ formatINR(v.debitAmount) }} <span class="font-mono text-[9px] text-white/75">DR</span>
                  </p>
                  <p v-else class="text-xs font-extrabold text-emerald-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                    {{ formatINR(v.creditAmount) }} <span class="font-mono text-[9px] text-emerald-200/85">CR</span>
                  </p>
                  <p class="mt-0.5 text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">{{ formatDate(v.transactionDate) }}</p>
                </div>
              </div>
            </div>

            <div v-else class="py-12 text-center text-xs text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              No recent voucher transactions recorded yet.
            </div>
          </section>

          <!-- Right 1 Col: Quick Module Hub -->
          <section class="overflow-hidden rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none">
            <div class="flex items-center gap-2 border-b border-white/20 px-5 py-3.5">
              <UIcon name="i-heroicons-squares-2x2" class="h-4 w-4 text-emerald-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]" />
              <h3 class="text-sm font-bold tracking-wider text-white uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Module Shortcuts</h3>
            </div>

            <div class="space-y-2 p-3.5">
              <NuxtLink to="/accounting/statements" class="group flex items-center justify-between rounded-2xl border border-white/20 bg-transparent p-2.5 no-underline transition-all hover:border-white/50 hover:bg-white/[0.06]">
                <div class="flex items-center gap-2.5">
                  <span class="flex h-8 w-8 items-center justify-center rounded-xl border border-white/30 bg-transparent text-sky-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    <UIcon name="i-heroicons-presentation-chart-line" class="h-4 w-4" />
                  </span>
                  <div>
                    <p class="text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">P&amp;L &amp; Balance Sheet</p>
                    <p class="text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Audited Financial Statements</p>
                  </div>
                </div>
                <UIcon name="i-heroicons-chevron-right" class="h-4 w-4 text-white/75 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
              </NuxtLink>

              <NuxtLink to="/accounting/gst-returns" class="group flex items-center justify-between rounded-2xl border border-white/20 bg-transparent p-2.5 no-underline transition-all hover:border-white/50 hover:bg-white/[0.06]">
                <div class="flex items-center gap-2.5">
                  <span class="flex h-8 w-8 items-center justify-center rounded-xl border border-white/30 bg-transparent text-emerald-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    <UIcon name="i-heroicons-document-currency-rupee" class="h-4 w-4" />
                  </span>
                  <div>
                    <p class="text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">GST Returns Engine</p>
                    <p class="text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">GSTR-1, GSTR-3B &amp; 2A Match</p>
                  </div>
                </div>
                <UIcon name="i-heroicons-chevron-right" class="h-4 w-4 text-white/75 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
              </NuxtLink>

              <NuxtLink to="/accounting/tds-manager" class="group flex items-center justify-between rounded-2xl border border-white/20 bg-transparent p-2.5 no-underline transition-all hover:border-white/50 hover:bg-white/[0.06]">
                <div class="flex items-center gap-2.5">
                  <span class="flex h-8 w-8 items-center justify-center rounded-xl border border-white/30 bg-transparent text-amber-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    <UIcon name="i-heroicons-building-library" class="h-4 w-4" />
                  </span>
                  <div>
                    <p class="text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">TDS Return Manager</p>
                    <p class="text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Sec 194C &amp; Form 26Q Filing</p>
                  </div>
                </div>
                <UIcon name="i-heroicons-chevron-right" class="h-4 w-4 text-white/75 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
              </NuxtLink>

              <NuxtLink to="/accounting/subcontractor-monitoring" class="group flex items-center justify-between rounded-2xl border border-white/20 bg-transparent p-2.5 no-underline transition-all hover:border-white/50 hover:bg-white/[0.06]">
                <div class="flex items-center gap-2.5">
                  <span class="flex h-8 w-8 items-center justify-center rounded-xl border border-white/30 bg-transparent text-amber-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    <UIcon name="i-heroicons-wrench-screwdriver" class="h-4 w-4" />
                  </span>
                  <div>
                    <p class="text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Subcontractor Payouts</p>
                    <p class="text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Wallets &amp; TDS u/s 194C</p>
                  </div>
                </div>
                <UIcon name="i-heroicons-chevron-right" class="h-4 w-4 text-white/75 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
              </NuxtLink>

              <NuxtLink to="/inventory" class="group flex items-center justify-between rounded-2xl border border-white/20 bg-transparent p-2.5 no-underline transition-all hover:border-white/50 hover:bg-white/[0.06]">
                <div class="flex items-center gap-2.5">
                  <span class="flex h-8 w-8 items-center justify-center rounded-xl border border-white/30 bg-transparent text-teal-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    <UIcon name="i-heroicons-cube" class="h-4 w-4" />
                  </span>
                  <div>
                    <p class="text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Stock &amp; Inventory</p>
                    <p class="text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Item Registry &amp; Delivery Notes</p>
                  </div>
                </div>
                <UIcon name="i-heroicons-chevron-right" class="h-4 w-4 text-white/75 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
              </NuxtLink>

              <NuxtLink to="/master-roll" class="group flex items-center justify-between rounded-2xl border border-white/20 bg-transparent p-2.5 no-underline transition-all hover:border-white/50 hover:bg-white/[0.06]">
                <div class="flex items-center gap-2.5">
                  <span class="flex h-8 w-8 items-center justify-center rounded-xl border border-white/30 bg-transparent text-indigo-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    <UIcon name="i-heroicons-users" class="h-4 w-4" />
                  </span>
                  <div>
                    <p class="text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Muster Roll &amp; Wages</p>
                    <p class="text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Attendance &amp; Site Slips</p>
                  </div>
                </div>
                <UIcon name="i-heroicons-chevron-right" class="h-4 w-4 text-white/75 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
              </NuxtLink>
            </div>
          </section>
        </div>

      </div>

      <!-- ═══════════════════════════════════════════════════════════════════ -->
      <!-- TAB 2: TEAM & SUBCONTRACTORS                                        -->
      <!-- ═══════════════════════════════════════════════════════════════════ -->
      <div v-else-if="activeTab === 'team'" class="space-y-4">
        <section class="overflow-hidden rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none">
          <div class="flex flex-col justify-between gap-3 border-b border-white/20 px-5 py-4 sm:flex-row sm:items-center">
            <div>
              <h3 class="text-sm font-bold tracking-wider text-white uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                Firm Team Members &amp; Subcontractors
              </h3>
              <p class="mt-0.5 text-[11px] text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                Manage credentials, site supervisors, and 194C subcontractor tax links
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300/50 bg-transparent px-3 py-1.5 text-xs font-bold text-amber-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all hover:border-amber-200 hover:bg-white/[0.06]"
                @click="openMemberSlideover(null, 'Subcontractor')"
              >
                <UIcon name="i-heroicons-wrench-screwdriver" class="h-4 w-4" />
                <span>Register Subcontractor</span>
              </button>
              <button
                type="button"
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/45 border-t-white/70 bg-transparent px-3 py-1.5 text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all hover:border-white/75 hover:bg-white/[0.08]"
                @click="openMemberSlideover()"
              >
                <UIcon name="i-heroicons-plus" class="h-4 w-4" />
                <span>Add Member</span>
              </button>
            </div>
          </div>

          <!-- Category Filters -->
          <div class="flex flex-wrap items-center gap-1.5 border-b border-white/15 bg-transparent px-5 py-3 text-xs">
            <span class="mr-1 text-[11px] font-bold text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Filter:</span>
            <button
              type="button"
              :class="memberCategoryFilter === 'all' ? 'border-white/55 bg-white/[0.08] font-bold text-white' : 'border-transparent bg-transparent font-medium text-white/85 hover:border-white/30 hover:bg-white/[0.04]'"
              class="cursor-pointer rounded-xl border px-3 py-1 text-xs drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all"
              @click="memberCategoryFilter = 'all'"
            >
              All Members
            </button>
            <button
              type="button"
              :class="memberCategoryFilter === 'Staff' ? 'border-white/55 bg-white/[0.08] font-bold text-white' : 'border-transparent bg-transparent font-medium text-white/85 hover:border-white/30 hover:bg-white/[0.04]'"
              class="cursor-pointer rounded-xl border px-3 py-1 text-xs drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all"
              @click="memberCategoryFilter = 'Staff'"
            >
              Staff
            </button>
            <button
              type="button"
              :class="memberCategoryFilter === 'Supervisor' ? 'border-amber-300/60 bg-white/[0.08] font-bold text-amber-200' : 'border-transparent bg-transparent font-medium text-white/85 hover:border-white/30 hover:bg-white/[0.04]'"
              class="cursor-pointer rounded-xl border px-3 py-1 text-xs drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all"
              @click="memberCategoryFilter = 'Supervisor'"
            >
              Site Supervisors
            </button>
            <button
              type="button"
              :class="memberCategoryFilter === 'Subcontractor' ? 'border-sky-300/60 bg-white/[0.08] font-bold text-sky-200' : 'border-transparent bg-transparent font-medium text-white/85 hover:border-white/30 hover:bg-white/[0.04]'"
              class="cursor-pointer rounded-xl border px-3 py-1 text-xs drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition-all"
              @click="memberCategoryFilter = 'Subcontractor'"
            >
              Subcontractors (194C)
            </button>
          </div>

          <!-- Pure Crystal Glass Table -->
          <div class="overflow-x-auto bg-transparent">
            <table class="min-w-full divide-y divide-white/15 text-left text-xs">
              <thead class="border-b border-white/20 bg-transparent text-[11px] font-bold tracking-wider text-white uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                <tr>
                  <th scope="col" class="px-5 py-3.5">Member</th>
                  <th scope="col" class="px-5 py-3.5">Grade &amp; Ledger Link</th>
                  <th scope="col" class="px-5 py-3.5">System Role</th>
                  <th scope="col" class="px-5 py-3.5">Status</th>
                  <th scope="col" class="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-white/15 text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                <tr v-if="membersLoading">
                  <td colspan="5" class="px-5 py-10 text-center text-xs text-white/85">
                    Loading firm members...
                  </td>
                </tr>
                <tr v-else-if="filteredMembers.length === 0">
                  <td colspan="5" class="px-5 py-10 text-center text-xs text-white/85">
                    No members match the selected filter.
                  </td>
                </tr>
                <tr
                  v-for="m in filteredMembers"
                  v-else
                  :key="m.userId"
                  class="transition-colors duration-200 hover:bg-white/[0.05]"
                >
                  <td class="px-5 py-3.5">
                    <div class="flex items-center gap-2.5">
                      <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/35 bg-transparent text-xs font-bold text-white">
                        {{ (m.name || 'U').charAt(0).toUpperCase() }}
                      </div>
                      <div>
                        <p class="text-xs font-bold text-white">{{ m.name }}</p>
                        <p class="text-[10px] text-white/80">{{ m.email }}</p>
                      </div>
                    </div>
                  </td>

                  <td class="px-5 py-3.5">
                    <span
                      class="rounded-full border border-white/30 bg-transparent px-2 py-0.5 text-[9px] font-bold uppercase"
                      :class="m.grade === 'Supervisor' ? 'text-amber-200' : m.grade === 'Subcontractor' ? 'text-sky-200' : m.grade === 'Owner' ? 'text-rose-200' : m.grade === 'Admin' ? 'text-emerald-200' : 'text-white'"
                    >
                      {{ m.grade }}
                    </span>
                    <div v-if="m.linkedLedgerHead" class="mt-0.5 max-w-[200px] truncate font-mono text-[10px] text-white/85" :title="m.linkedLedgerHead">
                      {{ m.linkedLedgerHead }}
                    </div>
                    <div v-if="m.panNumber" class="font-mono text-[10px] text-white/80">
                      PAN: {{ m.panNumber }}
                    </div>
                  </td>

                  <td class="px-5 py-3.5">
                    <span
                      class="rounded-full border border-white/30 bg-transparent px-2 py-0.5 text-[9px] font-black uppercase"
                      :class="m.role === 'superadmin' ? 'text-emerald-200' : 'text-white/90'"
                    >
                      {{ m.role }}
                    </span>
                  </td>

                  <td class="px-5 py-3.5">
                    <span
                      class="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-transparent px-2 py-0.5 text-[9px] font-bold uppercase"
                      :class="m.status === 'active' ? 'text-emerald-200' : m.status === 'pending' ? 'text-amber-200' : 'text-rose-200'"
                    >
                      <span
                        class="h-1.5 w-1.5 rounded-full"
                        :class="m.status === 'active' ? 'bg-emerald-300' : m.status === 'pending' ? 'bg-amber-300' : 'bg-rose-300'"
                      ></span>
                      {{ m.status }}
                    </span>
                  </td>

                  <td class="px-5 py-3.5 text-right">
                    <div
                      v-if="String(m.userId) !== String(user?.id) && !(m.grade === 'Owner' && activeFirmGrade !== 'Owner')"
                      class="inline-flex items-center justify-end gap-1.5"
                    >
                      <template v-if="confirmDeleteUserId === m.userId">
                        <span class="text-[10px] font-semibold text-rose-200">Remove?</span>
                        <button
                          type="button"
                          :disabled="deletingMemberId === m.userId"
                          class="cursor-pointer rounded-lg border border-rose-300/60 bg-transparent px-2 py-1 text-[10px] font-bold text-rose-200 transition hover:bg-white/[0.08] disabled:opacity-50"
                          @click="confirmDeleteMember(m.userId)"
                        >
                          {{ deletingMemberId === m.userId ? '...' : 'Confirm' }}
                        </button>
                        <button
                          type="button"
                          class="cursor-pointer rounded-lg border border-white/30 bg-transparent px-2 py-1 text-[10px] font-medium text-white/90 transition hover:bg-white/[0.06]"
                          @click="confirmDeleteUserId = null"
                        >
                          Cancel
                        </button>
                      </template>
                      <template v-else>
                        <button
                          type="button"
                          aria-label="Edit member"
                          class="cursor-pointer rounded-lg border border-white/25 bg-transparent p-1.5 text-white transition hover:border-white/55 hover:bg-white/[0.08]"
                          @click="openMemberSlideover(m)"
                        >
                          <UIcon name="i-heroicons-pencil-square" class="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove member"
                          class="cursor-pointer rounded-lg border border-rose-300/40 bg-transparent p-1.5 text-rose-200 transition hover:border-rose-200 hover:bg-white/[0.08]"
                          @click="requestDeleteMember(m.userId)"
                        >
                          <UIcon name="i-heroicons-trash" class="h-4 w-4" />
                        </button>
                      </template>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <!-- ═══════════════════════════════════════════════════════════════════ -->
      <!-- TAB 3: FIRM SETTINGS & AUDIT                                        -->
      <!-- ═══════════════════════════════════════════════════════════════════ -->
      <div v-else-if="activeTab === 'settings'" class="space-y-4">
        <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">

          <!-- Firm Settings Card -->
          <section class="overflow-hidden rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none">
            <div class="border-b border-white/20 px-5 py-3.5">
              <h3 class="text-sm font-bold tracking-wider text-white uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Statutory &amp; GST Configuration</h3>
              <p class="mt-0.5 text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Toggle tax rates, HSN requirements, and statutory ledger posting</p>
            </div>

            <div class="p-4">
              <div class="flex items-center justify-between gap-3 rounded-2xl border border-white/25 bg-transparent p-4">
                <div>
                  <h4 class="text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">GST Billing &amp; Tax Calculation</h4>
                  <p class="mt-0.5 text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Automate CGST/SGST/IGST posting on Sales and Purchases</p>
                </div>
                <UCheckbox
                  :model-value="gstEnabled"
                  :disabled="updatingGst"
                  size="md"
                  @update:model-value="toggleGst"
                />
              </div>
            </div>
          </section>

          <!-- Your Firms List -->
          <section class="overflow-hidden rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none">
            <div class="flex items-center justify-between border-b border-white/20 px-5 py-3.5">
              <h3 class="text-sm font-bold tracking-wider text-white uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Switch Active Firm</h3>
              <span class="text-xs text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">{{ user?.firms?.length || 0 }} Associated Firms</span>
            </div>

            <div class="space-y-2 p-4">
              <div
                v-for="f in user?.firms"
                :key="getFirmId(f.firm)"
                class="flex items-center justify-between rounded-2xl border p-2.5 transition-all"
                :class="getFirmId(f.firm) === selectedFirmId
                  ? 'border-white/55 bg-white/[0.06]'
                  : 'border-white/20 bg-transparent hover:border-white/45 hover:bg-white/[0.04]'"
              >
                <div class="flex items-center gap-3">
                  <div class="flex h-7 w-7 items-center justify-center rounded-xl border border-white/30 bg-transparent text-emerald-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    <UIcon name="i-heroicons-building-office-2" class="h-4 w-4" />
                  </div>
                  <span class="text-xs font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">{{ typeof f.firm === 'object' ? f.firm.name : 'Selected Firm' }}</span>
                </div>
                <div class="flex items-center gap-2">
                  <span class="rounded-full border border-white/30 bg-transparent px-2 py-0.5 text-[9px] font-bold text-emerald-200 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                    {{ f.grade }}
                  </span>
                  <button
                    v-if="getFirmId(f.firm) !== selectedFirmId"
                    type="button"
                    class="cursor-pointer rounded-xl border border-white/35 bg-transparent px-2.5 py-1 text-[10px] font-bold text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] transition hover:border-white/65 hover:bg-white/[0.08]"
                    @click="selectFirm(getFirmId(f.firm))"
                  >
                    Switch
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        <!-- Security & Audit Trail -->
        <section class="overflow-hidden rounded-3xl border border-white/25 border-t-white/45 border-l-white/30 bg-transparent shadow-[0_8px_32px_rgba(0,0,0,0.2)] ring-1 ring-inset ring-white/10 backdrop-blur-none">
          <div class="flex items-center justify-between border-b border-white/20 px-5 py-3.5">
            <h3 class="text-sm font-bold tracking-wider text-white uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Security &amp; Authentication Logs</h3>
            <span class="text-[10px] font-medium text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">Recent 5 Events</span>
          </div>

          <div v-if="activity.length > 0" class="divide-y divide-white/15 p-2">
            <div
              v-for="log in activity"
              :key="log._id"
              class="flex items-center gap-3 rounded-2xl p-2.5 transition hover:bg-white/[0.05]"
            >
              <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/30 bg-transparent drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
                <UIcon
                  :name="getSeverityIcon(log.severity)"
                  :class="log.severity === 'high' || log.severity === 'critical' ? 'h-4 w-4 text-rose-200' : log.severity === 'medium' ? 'h-4 w-4 text-amber-200' : 'h-4 w-4 text-emerald-200'"
                />
              </div>
              <div class="min-w-0 flex-1">
                <p class="truncate text-xs font-bold capitalize text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">{{ log.action?.replace(/_/g, ' ') }}</p>
                <p class="mt-0.5 text-[10px] text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">{{ formatDateTime(log.timestamp) }}</p>
              </div>
              <span
                class="rounded-full border border-white/30 bg-transparent px-2 py-0.5 text-[9px] font-bold uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
                :class="getSeverityColor(log.severity) === 'error' ? 'text-rose-200' : getSeverityColor(log.severity) === 'warning' ? 'text-amber-200' : 'text-emerald-200'"
              >
                {{ log.severity }}
              </span>
            </div>
          </div>
          <div v-else class="py-8 text-center text-xs text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
            No security events recorded recently.
          </div>
        </section>
      </div>

      <!-- ═══════════════════════════════════════════════════════════════════ -->
      <!-- SLIDEOVER: Member & Subcontractor Registration                      -->
      <!-- ═══════════════════════════════════════════════════════════════════ -->
      <USlideover
        v-model:open="isMemberSlideoverOpen"
        :title="selectedMember ? 'Edit Firm Member' : 'Register Member / Subcontractor'"
        :description="selectedMember ? 'Modify member permissions and assigned sites' : 'Create user credentials, assign firm grade, and configure statutory accounting'"
        class="max-w-md sm:max-w-lg"
      >
        <template #body>
          <form class="space-y-4 px-1 py-2" @submit.prevent="onMemberSubmit">

            <UFormField v-if="!selectedMember" label="Full Legal Name" class="w-full">
              <UInput v-model="memberForm.name" placeholder="e.g. Ramesh Kumar / Sharma Constructions" required class="w-full" />
            </UFormField>

            <UFormField label="Email Address" class="w-full">
              <UInput v-model="memberForm.email" type="email" placeholder="name@company.com" required :disabled="!!selectedMember" class="w-full" />
            </UFormField>

            <UFormField v-if="!selectedMember" label="Temporary Password" class="w-full">
              <UInput v-model="memberForm.password" type="password" placeholder="Minimum 8 characters" class="w-full" />
            </UFormField>

            <UFormField label="Firm Grade / Account Type" class="w-full">
              <USelect v-model="memberForm.grade" :items="gradeOptions" class="w-full" />
            </UFormField>

            <!-- Supervisor Site Imprest Settings -->
            <div v-if="memberForm.grade === 'Supervisor'" class="space-y-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-800 dark:bg-amber-950/30">
              <div class="flex items-start gap-2">
                <span class="shrink-0 text-base">👛</span>
                <div>
                  <p class="text-xs font-bold text-amber-900 dark:text-amber-200">Site Imprest Float Account</p>
                  <p class="mt-0.5 text-[11px] leading-snug text-amber-800 dark:text-amber-300">
                    A dedicated petty cash ledger head <code class="rounded bg-amber-100 px-1 font-mono font-bold dark:bg-amber-900/60">Advance - {{ memberForm.name || 'Supervisor' }} (Site)</code> will be automatically provisioned in Chart of Accounts under <strong>Loans &amp; Advances</strong>.
                  </p>
                </div>
              </div>

              <UFormField v-if="!selectedMember" label="Mobile Number" class="w-full">
                <UInput v-model="memberForm.phone" placeholder="e.g. 9876543210" class="w-full" />
              </UFormField>

              <UFormField label="Assigned Projects / Sites (comma-separated)" class="w-full">
                <UInput v-model="memberForm.assignedProjectIds" placeholder="e.g. Site-A, Tower-1, Bridge-Project" class="w-full" />
              </UFormField>

              <div v-if="selectedMember && selectedMember.linkedLedgerHead" class="pt-1 text-xs text-slate-600 dark:text-slate-300">
                <span>Linked Imprest Head: </span>
                <span class="font-mono font-bold text-slate-800 dark:text-slate-100">{{ selectedMember.linkedLedgerHead }}</span>
              </div>
            </div>

            <!-- Subcontractor Direct Expense & TDS Settings -->
            <div v-if="memberForm.grade === 'Subcontractor'" class="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 dark:border-indigo-800 dark:bg-indigo-950/30">
              <div class="flex items-start gap-2">
                <span class="shrink-0 text-base">🏗️</span>
                <div>
                  <p class="text-xs font-bold text-indigo-900 dark:text-indigo-200">Subcontractor Statutory &amp; TDS Setup</p>
                  <p class="mt-0.5 text-[11px] leading-snug text-indigo-800 dark:text-indigo-300">
                    A dedicated Direct Expense head <code class="rounded bg-indigo-100 px-1 font-mono font-bold dark:bg-indigo-900/60">Subcontract - {{ memberForm.name || 'Contractor' }}</code> will be auto-created in Chart of Accounts. All site slips will be sandboxed with <strong>zero impact on Core GL</strong>.
                  </p>
                </div>
              </div>

              <UFormField label="Income Tax PAN (for Section 194C TDS Rate)" class="w-full">
                <UInput v-model="memberForm.panNumber" placeholder="e.g. ABCDE1234F (1% Indv, 2% Co, 20% None)" class="w-full font-mono uppercase" />
              </UFormField>

              <UFormField label="Assigned Projects / Sites (comma-separated)" class="w-full">
                <UInput v-model="memberForm.assignedProjectIds" placeholder="e.g. Metro-Site-4, Flyover-North" class="w-full" />
              </UFormField>

              <div v-if="selectedMember && selectedMember.linkedLedgerHead" class="pt-1 text-xs text-slate-600 dark:text-slate-300">
                <span>Linked Direct Expense Head: </span>
                <span class="font-mono font-bold text-slate-800 dark:text-slate-100">{{ selectedMember.linkedLedgerHead }}</span>
              </div>
            </div>

            <UFormField v-if="user?.role === 'superadmin'" label="System Role" class="w-full">
              <USelect v-model="memberForm.role" :items="roleOptions" class="w-full" />
            </UFormField>

            <UFormField label="Account Status" class="w-full">
              <USelect v-model="memberForm.status" :items="statusOptions" class="w-full" />
            </UFormField>
          </form>
        </template>

        <template #footer>
          <div class="flex w-full items-center justify-end gap-2">
            <UButton variant="ghost" label="Cancel" color="neutral" class="font-bold" @click="isMemberSlideoverOpen = false" />
            <UButton type="submit" label="Save Member" :loading="savingMember" color="primary" class="cursor-pointer font-bold" @click="onMemberSubmit" />
          </div>
        </template>
      </USlideover>

      <VaultPasswordVaultModal v-model:open="isVaultModalOpen" />
      <AuthChangePasswordModal v-model:open="isChangePasswordModalOpen" @changed="onPasswordChanged" />

    </div>
  </div>
</template>
