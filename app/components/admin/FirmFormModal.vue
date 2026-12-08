<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useAuth } from '../../composables/useAuth'
import { useGstinLookup } from '../../composables/useGstinLookup'
import {
  BUSINESS_TYPE_OPTIONS,
  derivePanFromGstin,
  deriveStateFromGstin,
  isValidGstinFormat,
  isValidIfscFormat,
  isValidPanFormat,
  normalizeBusinessType,
  pickAllowedFirmFields,
  suggestFirmCode,
} from '../../../shared/utils/firm-onboarding'

const props = defineProps<{
  open?: boolean
  firm?: any
  existingUsers?: Array<{ id?: string; _id?: string; name: string; email: string }>
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'success'): void
}>()

const { apiFetch } = useAuth()
const { lookupGstin } = useGstinLookup()
const toast = useToast()

const loading = ref(false)
const currentStep = ref(1)
const quickGstin = ref('')
const quickLookupLoading = ref(false)
const fetchingGst = ref<Record<number, boolean>>({})
const showOwnerPassword = ref(false)

interface LocationDraft {
  gst_number: string
  state: string
  state_code: string
  registration_type: 'PPOB' | 'APOB'
  address: string
  city: string
  pincode: string
  is_default: boolean
}

function generateStrongPassword(length = 14): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*'
  const bytes = new Uint8Array(length)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  return Array.from(bytes, (b) => charset[b % charset.length]).join('')
}

function createEmptyLocation(isDefault = true): LocationDraft {
  return {
    gst_number: '',
    state: '',
    state_code: '',
    registration_type: isDefault ? 'PPOB' : 'APOB',
    address: '',
    city: '',
    pincode: '',
    is_default: isDefault,
  }
}

function createEmptyForm() {
  return {
    gst_enabled: true,
    name: '',
    legal_name: '',
    code: '',
    description: '',
    phone_number: '',
    secondary_phone: '',
    email: '',
    website: '',
    business_type: 'Private Limited',
    industry_type: '',
    establishment_year: new Date().getFullYear(),
    employee_count: 0,
    registration_number: '',
    registration_date: '',
    cin_number: '',
    pan_number: '',
    status: 'approved',
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    fiscal_year_start: '04-01',
    invoice_prefix: 'INV',
    quote_prefix: 'QT',
    po_prefix: 'PO',
    payment_terms: 'Net 30',
    enable_e_invoice: false,

    bank_name: '',
    bank_account_number: '',
    bank_branch: '',
    ifsc_code: '',
    provision_bank_account: false,

    locations: [createEmptyLocation(true)] as LocationDraft[],

    owner_mode: 'create' as 'create' | 'existing' | 'skip',
    existing_owner_user_id: '',
    admin_account: {
      name: '',
      email: '',
      password: generateStrongPassword(),
    },
  }
}

const form = reactive(createEmptyForm())

const isEditMode = computed(() => Boolean(props.firm?._id || props.firm?.id))

const steps = computed(() => [
  { id: 1, title: 'Identity & GST', icon: 'i-heroicons-building-office-2' },
  { id: 2, title: 'Contact & Branches', icon: 'i-heroicons-map-pin' },
  { id: 3, title: 'Billing & Bank', icon: 'i-heroicons-banknotes' },
  { id: 4, title: isEditMode.value ? 'Review & Save' : 'Owner & Provision', icon: 'i-heroicons-user-plus' },
])

const populateForm = () => {
  const fresh = createEmptyForm()
  Object.assign(form, fresh)
  quickGstin.value = ''
  currentStep.value = 1
  showOwnerPassword.value = false

  if (props.firm) {
    const allowed = pickAllowedFirmFields(props.firm)
    Object.assign(form, allowed)
    form.gst_enabled = props.firm.gst_enabled !== false
    form.business_type = normalizeBusinessType(props.firm.business_type)
    form.currency = props.firm.currency || 'INR'
    form.timezone = props.firm.timezone || 'Asia/Kolkata'
    form.fiscal_year_start = props.firm.fiscal_year_start || '04-01'
    form.invoice_prefix = props.firm.invoice_prefix || 'INV'
    form.quote_prefix = props.firm.quote_prefix || 'QT'
    form.po_prefix = props.firm.po_prefix || 'PO'
    form.payment_terms = props.firm.payment_terms || 'Net 30'
    form.status = props.firm.status || 'approved'

    if (Array.isArray(props.firm.locations) && props.firm.locations.length > 0) {
      form.locations = props.firm.locations.map((l: any, idx: number) => ({
        gst_number: l.gst_number || '',
        state: l.state || '',
        state_code: l.state_code || deriveStateFromGstin(l.gst_number || '').stateCode,
        registration_type: l.registration_type === 'APOB' ? 'APOB' : 'PPOB',
        address: l.address || '',
        city: l.city || '',
        pincode: l.pincode || '',
        is_default: l.is_default ?? idx === 0,
      }))
      quickGstin.value = form.locations.find((l) => l.is_default)?.gst_number || form.locations[0]?.gst_number || ''
    }
  }
}

watch(
  [() => props.open, () => props.firm],
  ([isOpen]) => {
    if (isOpen) populateForm()
  },
  { immediate: true }
)

const quickGstinMeta = computed(() => {
  const g = quickGstin.value.trim().toUpperCase()
  const { stateCode, stateName } = deriveStateFromGstin(g)
  return {
    valid: isValidGstinFormat(g),
    stateCode,
    stateName,
    pan: g.length >= 12 ? derivePanFromGstin(g) : '',
  }
})

const autoSuggestCode = () => {
  const suggested = suggestFirmCode(form.name || form.legal_name)
  if (suggested) form.code = suggested
}

const applyGstPayloadToFirmAndLocation = (data: any, gstin: string, locIndex: number) => {
  const loc = form.locations[locIndex]
  if (!loc) return

  const businessName = data.trade_name || data.tradeName || data.tradeNam || data.bnm || data.name || ''
  const legalName = data.legal_name || data.legalName || data.lgnm || businessName

  if (loc.is_default || !form.name) {
    if (businessName || legalName) form.name = businessName || legalName
    if (legalName) form.legal_name = legalName
    if (!form.code && (businessName || legalName)) {
      form.code = suggestFirmCode(businessName || legalName)
    }
    const derivedPan = derivePanFromGstin(gstin)
    if (derivedPan) form.pan_number = derivedPan

    if (data.registration_date) {
      form.registration_date = String(data.registration_date)
      const parts = String(data.registration_date).split(/[/-]/)
      const yr = Number(parts[parts.length - 1])
      if (Number.isFinite(yr) && yr > 1900 && yr <= new Date().getFullYear() + 1) {
        form.establishment_year = yr
      }
    } else if (data.establishment_year) {
      form.establishment_year = Number(data.establishment_year)
    }

    if (data.business_type || data.business_constitution) {
      form.business_type = normalizeBusinessType(data.business_type || data.business_constitution)
    }

    if (Array.isArray(data.business_activity_nature) && data.business_activity_nature.length > 0) {
      form.industry_type = data.business_activity_nature.join(', ')
    } else if (data.industry_type) {
      form.industry_type = data.industry_type
    }
  }

  const addrObj =
    data.place_of_business_principal?.address || data.pradr?.addr || data.principalAddress || data.address || {}
  const derivedState = deriveStateFromGstin(gstin)

  loc.gst_number = gstin
  loc.state_code = data.state_code || derivedState.stateCode
  loc.state = data.state || addrObj.state || addrObj.stcd || derivedState.stateName || ''
  loc.city = data.city || addrObj.district || addrObj.dst || ''
  loc.pincode = String(data.pincode || addrObj.pin_code || addrObj.pncd || '').trim()

  const addrParts = [
    addrObj.door_num || addrObj.bno,
    addrObj.building_name || addrObj.bnm,
    addrObj.street || addrObj.st,
    addrObj.location || addrObj.loc,
    addrObj.district || addrObj.dst,
    addrObj.state || addrObj.stcd,
  ].filter(Boolean)

  if (typeof data.address === 'string' && data.address.trim()) {
    loc.address = data.address.trim()
  } else if (addrParts.length > 0) {
    loc.address = addrParts.join(', ')
  } else if (typeof addrObj === 'string') {
    loc.address = addrObj
  }
}

const runQuickGstLookup = async () => {
  const gstin = quickGstin.value.trim().toUpperCase()
  if (!isValidGstinFormat(gstin)) {
    toast.add({
      title: 'Invalid GSTIN',
      description: 'Enter a valid 15-character GSTIN (e.g. 27AABCA1234F1Z5).',
      color: 'error',
    })
    return
  }

  quickLookupLoading.value = true
  try {
    const res = await lookupGstin(gstin, { endpoint: '/api/admin/firms/lookup-gst' })
    if (res?.success && res.data) {
      if (form.locations.length === 0) form.locations.push(createEmptyLocation(true))
      const defaultIdx = Math.max(0, form.locations.findIndex((l) => l.is_default))
      applyGstPayloadToFirmAndLocation(res.data, gstin, defaultIdx)
      toast.add({
        title: 'GST Verified & Auto-Filled',
        description: `Populated identity & PPOB address for ${form.legal_name || form.name}.`,
        color: 'success',
      })
    }
  } catch (err: any) {
    toast.add({ title: 'GST Lookup Failed', description: err?.message || 'Unable to verify GSTIN', color: 'error' })
  } finally {
    quickLookupLoading.value = false
  }
}

const onLocationGstinChange = (index: number) => {
  const loc = form.locations[index]
  if (!loc) return
  loc.gst_number = (loc.gst_number || '').toUpperCase()
  const { stateCode, stateName } = deriveStateFromGstin(loc.gst_number)
  loc.state_code = stateCode
  if (!loc.state && stateName) {
    loc.state = stateName
  }
}

const fetchLocationGst = async (index: number) => {
  const gstin = (form.locations[index]?.gst_number || '').trim().toUpperCase()
  if (!isValidGstinFormat(gstin)) {
    toast.add({ title: 'Invalid GSTIN', description: 'Enter a valid 15-character GSTIN.', color: 'error' })
    return
  }
  fetchingGst.value[index] = true
  try {
    const res = await lookupGstin(gstin, { endpoint: '/api/admin/firms/lookup-gst' })
    if (res?.success && res.data) {
      applyGstPayloadToFirmAndLocation(res.data, gstin, index)
      toast.add({ title: 'Branch Verified', description: `Updated branch ${index + 1} details.`, color: 'success' })
    }
  } catch (err: any) {
    toast.add({ title: 'Lookup Failed', description: err?.message || 'GST lookup failed', color: 'error' })
  } finally {
    fetchingGst.value[index] = false
  }
}

const addLocation = () => {
  form.locations.push(createEmptyLocation(false))
}

const removeLocation = (index: number) => {
  if (form.locations[index]?.is_default) {
    toast.add({ title: 'Protected Branch', description: 'Cannot remove default PPOB location.', color: 'warning' })
    return
  }
  form.locations.splice(index, 1)
}

const setDefaultLocation = (index: number) => {
  form.locations.forEach((loc, i) => {
    loc.is_default = i === index
    if (i === index) loc.registration_type = 'PPOB'
  })
}

const existingUserItems = computed(() => {
  return (props.existingUsers || []).map((u) => ({
    label: `${u.name} (${u.email})`,
    value: u.id || u._id || '',
  }))
})

const selectedExistingOwnerLabel = computed(() => {
  const found = (props.existingUsers || []).find((u) => (u.id || u._id) === form.existing_owner_user_id)
  return found ? `${found.name} (${found.email})` : 'Not selected'
})

const canProvisionBank = computed(() => {
  return Boolean(form.bank_name.trim() && form.bank_account_number.trim() && form.ifsc_code.trim())
})

const validateStep = (step: number): boolean => {
  if (step === 1) {
    if (!form.name.trim()) {
      toast.add({ title: 'Required Field', description: 'Firm Display Name is required.', color: 'warning' })
      return false
    }
    if (form.pan_number.trim() && !isValidPanFormat(form.pan_number)) {
      toast.add({ title: 'Invalid PAN', description: 'PAN must be 10 characters (e.g. AABCA1234F).', color: 'warning' })
      return false
    }
  }
  if (step === 2) {
    if (!form.phone_number.trim() || !form.email.trim()) {
      toast.add({ title: 'Required Fields', description: 'Primary Phone and Official Email are required.', color: 'warning' })
      return false
    }
  }
  if (step === 3) {
    if (form.ifsc_code.trim() && !isValidIfscFormat(form.ifsc_code)) {
      toast.add({ title: 'Invalid IFSC', description: 'IFSC must be 11 characters (e.g. HDFC0001234).', color: 'warning' })
      return false
    }
  }
  if (step === 4 && !isEditMode.value) {
    if (form.owner_mode === 'create') {
      if (!form.admin_account.email.trim()) {
        toast.add({ title: 'Owner Email Required', description: 'Enter owner email or switch mode to Existing / Skip.', color: 'warning' })
        return false
      }
      if (form.admin_account.password.length < 8) {
        toast.add({ title: 'Weak Password', description: 'Temporary password must be at least 8 characters.', color: 'warning' })
        return false
      }
    } else if (form.owner_mode === 'existing' && !form.existing_owner_user_id) {
      toast.add({ title: 'Select Existing User', description: 'Pick a user to assign as Firm Owner.', color: 'warning' })
      return false
    }
  }
  return true
}

const nextStep = () => {
  if (!validateStep(currentStep.value)) return
  if (currentStep.value < 4) currentStep.value++
}

const goToStep = (step: number) => {
  if (isEditMode.value || step <= currentStep.value) {
    currentStep.value = step
    return
  }
  for (let s = currentStep.value; s < step; s++) {
    if (!validateStep(s)) return
  }
  currentStep.value = step
}

const onSubmit = async () => {
  for (let s = 1; s <= 4; s++) {
    if (!validateStep(s)) {
      currentStep.value = s
      return
    }
  }

  loading.value = true
  try {
    const firmPayload = pickAllowedFirmFields(form)
    const body: Record<string, any> = {
      ...firmPayload,
      gst_enabled: form.gst_enabled,
    }

    if (!isEditMode.value) {
      body.owner_mode = form.owner_mode
      body.existing_owner_user_id = form.owner_mode === 'existing' ? form.existing_owner_user_id : undefined
      body.admin_account = form.owner_mode === 'create' ? form.admin_account : undefined
      body.provision_bank_account = canProvisionBank.value && form.provision_bank_account
    }

    const res: any = isEditMode.value
      ? await apiFetch(`/api/admin/firms/${props.firm._id || props.firm.id}`, { method: 'PUT', body })
      : await apiFetch('/api/admin/firms', { method: 'POST', body })

    if (res.success) {
      toast.add({ title: 'Success', description: res.message || 'Firm saved successfully', color: 'success' })
      emit('success')
      emit('close')
    }
  } catch (err: any) {
    toast.add({
      title: 'Save Failed',
      description: err?.data?.statusMessage || err?.message || 'Failed to save firm',
      color: 'error',
    })
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <UModal
    :open="open"
    @update:open="(val) => { if (!val) emit('close') }"
    :ui="{ content: 'sm:max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden' }"
  >
    <template #content>
      <div class="flex flex-col max-h-[90vh]">
        <!-- Gradient Modal Header -->
        <div class="px-6 py-4 bg-gradient-to-r from-indigo-700 via-indigo-600 to-blue-600 text-white flex items-center justify-between shrink-0">
          <div>
            <h2 class="text-sm font-black uppercase tracking-wider flex items-center gap-2">
              <UIcon name="i-heroicons-building-office-2" class="w-4.5 h-4.5" />
              <span>{{ isEditMode ? `Edit Firm: ${firm?.name}` : 'Register New Tenant Firm' }}</span>
            </h2>
            <p class="text-[11px] text-indigo-100 mt-0.5">
              {{ isEditMode ? 'Update firm identity, GST branches, billing defaults, and status' : 'Guided 4-step tenant onboarding with 1-click GSTIN auto-fill & owner provisioning' }}
            </p>
          </div>
          <UButton @click="emit('close')" icon="i-heroicons-x-mark" size="xs" color="neutral" variant="ghost" class="text-white hover:bg-white/20 cursor-pointer" />
        </div>

        <!-- Step Indicator Bar -->
        <div class="px-6 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
          <button
            v-for="s in steps"
            :key="s.id"
            type="button"
            @click="goToStep(s.id)"
            class="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer shrink-0 border"
            :class="currentStep === s.id
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
              : currentStep > s.id || isEditMode
                ? 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                : 'bg-transparent text-slate-400 border-transparent'"
          >
            <span class="w-4 h-4 rounded-full text-[10px] font-black flex items-center justify-center" :class="currentStep === s.id ? 'bg-white/20' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'">
              {{ s.id }}
            </span>
            <span>{{ s.title }}</span>
          </button>
        </div>

        <!-- Step Body -->
        <div class="p-6 overflow-y-auto flex-1 space-y-5 text-xs">
          <!-- STEP 1: TAX MODE, 1-CLICK GSTIN & CORE IDENTITY -->
          <div v-if="currentStep === 1" class="space-y-5">
            <!-- Tax Mode + Quick GSTIN Banner -->
            <div class="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/25 space-y-3">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 class="font-black text-xs uppercase tracking-wider text-indigo-900 dark:text-indigo-200">Tax Mode &amp; 1-Click GSTIN Auto-Fill</h4>
                  <p class="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">Choose GST mode; verify a GSTIN to auto-populate legal name, PAN, constitution, and PPOB address.</p>
                </div>
                <div class="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1 rounded-lg border border-indigo-200 dark:border-indigo-800 shrink-0">
                  <UButton
                    type="button"
                    size="xs"
                    :color="form.gst_enabled ? 'primary' : 'neutral'"
                    :variant="form.gst_enabled ? 'solid' : 'ghost'"
                    label="GST Registered"
                    @click="form.gst_enabled = true"
                  />
                  <UButton
                    type="button"
                    size="xs"
                    :color="!form.gst_enabled ? 'warning' : 'neutral'"
                    :variant="!form.gst_enabled ? 'solid' : 'ghost'"
                    label="Unregistered / Non-GST"
                    @click="form.gst_enabled = false; form.enable_e_invoice = false"
                  />
                </div>
              </div>

              <div v-if="form.gst_enabled" class="flex flex-col sm:flex-row sm:items-center gap-2">
                <UInput
                  v-model="quickGstin"
                  maxlength="15"
                  placeholder="Enter 15-char Primary GSTIN (e.g. 27AABCA1234F1Z5)"
                  class="flex-1 font-mono uppercase"
                  @update:model-value="(v: string) => quickGstin = v.toUpperCase()"
                />
                <UButton
                  type="button"
                  size="sm"
                  color="primary"
                  icon="i-heroicons-magnifying-glass"
                  :loading="quickLookupLoading"
                  label="Verify & Auto-Fill"
                  class="font-bold cursor-pointer"
                  @click="runQuickGstLookup"
                />
              </div>

              <div v-if="form.gst_enabled && quickGstin" class="flex flex-wrap items-center gap-2 text-[11px]">
                <UBadge :color="quickGstinMeta.valid ? 'success' : 'warning'" variant="subtle" size="xs">
                  {{ quickGstinMeta.valid ? 'Valid GSTIN Format' : 'Enter 15-char valid GSTIN' }}
                </UBadge>
                <span v-if="quickGstinMeta.stateCode" class="font-mono text-slate-600 dark:text-slate-300">
                  State: <strong>{{ quickGstinMeta.stateCode }}{{ quickGstinMeta.stateName ? ` — ${quickGstinMeta.stateName}` : '' }}</strong>
                </span>
                <span v-if="quickGstinMeta.pan" class="font-mono text-slate-600 dark:text-slate-300">
                  Derived PAN: <strong>{{ quickGstinMeta.pan }}</strong>
                </span>
              </div>
            </div>

            <!-- Core Identity Grid -->
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <UFormField label="Firm Display Name" required>
                <UInput v-model="form.name" placeholder="Acme Infra Pvt Ltd" class="w-full" />
              </UFormField>

              <UFormField label="Legal Name">
                <UInput v-model="form.legal_name" placeholder="Registered legal entity name" class="w-full" />
              </UFormField>

              <UFormField label="Unique Code">
                <div class="flex items-center gap-1">
                  <UInput v-model="form.code" placeholder="ACME01" class="flex-1 font-mono uppercase" @update:model-value="(v: string) => form.code = v.toUpperCase()" />
                  <UButton type="button" size="xs" variant="soft" color="neutral" label="Auto" @click="autoSuggestCode" />
                </div>
              </UFormField>

              <UFormField label="Business Constitution">
                <USelect v-model="form.business_type" :items="[...BUSINESS_TYPE_OPTIONS]" class="w-full" />
              </UFormField>

              <UFormField label="Industry / Sector">
                <UInput v-model="form.industry_type" placeholder="EPC, Civil Works, Manufacturing..." class="w-full" />
              </UFormField>

              <UFormField label="Tenant Status">
                <USelect
                  v-model="form.status"
                  :items="[{ label: 'Approved (Active)', value: 'approved' }, { label: 'Pending Approval', value: 'pending' }, { label: 'Suspended', value: 'suspended' }]"
                  class="w-full"
                />
              </UFormField>

              <UFormField label="PAN Number">
                <UInput v-model="form.pan_number" maxlength="10" placeholder="AABCA1234F" class="w-full font-mono uppercase" @update:model-value="(v: string) => form.pan_number = v.toUpperCase()" />
              </UFormField>

              <UFormField label="CIN / LLPIN">
                <UInput v-model="form.cin_number" maxlength="21" placeholder="21-char CIN" class="w-full font-mono uppercase" @update:model-value="(v: string) => form.cin_number = v.toUpperCase()" />
              </UFormField>

              <UFormField label="Establishment Year">
                <UInput v-model.number="form.establishment_year" type="number" class="w-full" />
              </UFormField>
            </div>

            <UFormField label="Firm Description">
              <UTextarea v-model="form.description" placeholder="Brief overview of firm operations..." class="w-full" :rows="2" />
            </UFormField>
          </div>

          <!-- STEP 2: CONTACT & MULTI-BRANCH LOCATIONS -->
          <div v-else-if="currentStep === 2" class="space-y-5">
            <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
              <UFormField label="Primary Phone" required>
                <UInput v-model="form.phone_number" placeholder="+91 98..." class="w-full" />
              </UFormField>

              <UFormField label="Secondary Phone">
                <UInput v-model="form.secondary_phone" placeholder="Optional" class="w-full" />
              </UFormField>

              <UFormField label="Official Email" required>
                <UInput v-model="form.email" type="email" placeholder="accounts@firm.com" class="w-full" />
              </UFormField>

              <UFormField label="Website">
                <UInput v-model="form.website" placeholder="https://..." class="w-full" />
              </UFormField>
            </div>

            <!-- Locations -->
            <div v-if="form.gst_enabled" class="space-y-3">
              <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <div>
                  <h4 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">GST Registration Branches (PPOB &amp; APOB)</h4>
                  <p class="text-[10px] text-slate-400">Editing GSTIN will never erase manually typed addresses unless you click Fetch.</p>
                </div>
                <UButton type="button" size="xs" variant="outline" icon="i-heroicons-plus" label="Add APOB Branch" @click="addLocation" />
              </div>

              <div
                v-for="(loc, index) in form.locations"
                :key="index"
                class="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200/70 dark:border-slate-800 space-y-3"
              >
                <div class="flex items-center justify-between flex-wrap gap-2">
                  <div class="flex items-center gap-2">
                    <UBadge :color="loc.is_default ? 'primary' : 'neutral'" variant="subtle" size="xs" class="font-bold">
                      {{ loc.is_default ? 'Principal Place (PPOB)' : `Additional Branch #${index + 1} (APOB)` }}
                    </UBadge>
                    <UBadge v-if="loc.state_code" color="info" variant="outline" size="xs" class="font-mono">
                      Code: {{ loc.state_code }}
                    </UBadge>
                    <UButton v-if="!loc.is_default" type="button" size="xs" variant="ghost" label="Make Default PPOB" @click="setDefaultLocation(index)" />
                  </div>
                  <UButton v-if="form.locations.length > 1" type="button" size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="removeLocation(index)" />
                </div>

                <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <UFormField label="GSTIN">
                    <div class="flex items-center gap-1">
                      <UInput v-model="loc.gst_number" maxlength="15" placeholder="27AAAAA0000A1Z5" class="w-full font-mono uppercase" @update:model-value="onLocationGstinChange(index)" />
                      <UButton type="button" size="xs" variant="soft" color="primary" icon="i-heroicons-magnifying-glass" :loading="fetchingGst[index]" @click="fetchLocationGst(index)" />
                    </div>
                  </UFormField>

                  <UFormField label="State">
                    <UInput v-model="loc.state" placeholder="State" class="w-full" />
                  </UFormField>

                  <UFormField label="City / District">
                    <UInput v-model="loc.city" placeholder="City" class="w-full" />
                  </UFormField>

                  <UFormField label="Pincode">
                    <UInput v-model="loc.pincode" maxlength="6" placeholder="400001" class="w-full font-mono" />
                  </UFormField>
                </div>

                <UFormField label="Branch Address">
                  <UInput v-model="loc.address" placeholder="Registered branch address..." class="w-full" />
                </UFormField>
              </div>
            </div>

            <div v-else class="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 text-xs">
              <strong>Unregistered / Non-GST Firm:</strong> Tax calculation and GSTIN branches are disabled (`gst_enabled = false`). You can enable GST later from Firm Settings or by editing this firm.
            </div>
          </div>

          <!-- STEP 3: BILLING, COMPLIANCE & BANKING -->
          <div v-else-if="currentStep === 3" class="space-y-5">
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <UFormField label="Currency">
                <USelect v-model="form.currency" :items="['INR', 'USD', 'EUR', 'GBP', 'AED']" class="w-full" />
              </UFormField>

              <UFormField label="Timezone">
                <USelect v-model="form.timezone" :items="['Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Europe/London']" class="w-full" />
              </UFormField>

              <UFormField label="Fiscal Year Start (MM-DD)">
                <UInput v-model="form.fiscal_year_start" placeholder="04-01" class="w-full font-mono" />
              </UFormField>

              <UFormField label="Invoice Prefix">
                <UInput v-model="form.invoice_prefix" placeholder="INV" class="w-full font-mono uppercase" />
              </UFormField>

              <UFormField label="Quotation Prefix">
                <UInput v-model="form.quote_prefix" placeholder="QT" class="w-full font-mono uppercase" />
              </UFormField>

              <UFormField label="Purchase Order Prefix">
                <UInput v-model="form.po_prefix" placeholder="PO" class="w-full font-mono uppercase" />
              </UFormField>

              <UFormField label="Default Payment Terms">
                <UInput v-model="form.payment_terms" placeholder="Net 30 / Immediate" class="w-full" />
              </UFormField>

              <UFormField label="Registration No">
                <UInput v-model="form.registration_number" placeholder="MSME / Udyam / Shop Act" class="w-full" />
              </UFormField>

              <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <div>
                  <span class="font-bold block text-slate-800 dark:text-slate-100">Enable e-Invoice</span>
                  <span class="text-[10px] text-slate-400">Requires GST Registered mode</span>
                </div>
                <UCheckbox v-model="form.enable_e_invoice" :disabled="!form.gst_enabled" />
              </div>
            </div>

            <!-- Bank Print Details -->
            <div class="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 space-y-4">
              <div class="flex items-center justify-between">
                <div>
                  <h4 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Invoice Print Bank Details</h4>
                  <p class="text-[10px] text-slate-400">Printed on outgoing Sales Invoices &amp; PDF exports.</p>
                </div>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
                <UFormField label="Bank Name">
                  <UInput v-model="form.bank_name" placeholder="HDFC Bank" class="w-full" />
                </UFormField>
                <UFormField label="Branch">
                  <UInput v-model="form.bank_branch" placeholder="Nariman Point" class="w-full" />
                </UFormField>
                <UFormField label="Account Number">
                  <UInput v-model="form.bank_account_number" placeholder="502000..." class="w-full font-mono" />
                </UFormField>
                <UFormField label="IFSC Code">
                  <UInput v-model="form.ifsc_code" maxlength="11" placeholder="HDFC0001234" class="w-full font-mono uppercase" @update:model-value="(v: string) => form.ifsc_code = v.toUpperCase()" />
                </UFormField>
              </div>

              <div v-if="!isEditMode" class="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-700">
                <div>
                  <span class="font-bold text-slate-700 dark:text-slate-200">Also seed as active Bank Account in Accounting</span>
                  <p class="text-[10px] text-slate-400">Creates a default `BankAccount` &amp; linked `BANK` Chart of Accounts head automatically.</p>
                </div>
                <UCheckbox v-model="form.provision_bank_account" :disabled="!canProvisionBank" />
              </div>
            </div>
          </div>

          <!-- STEP 4: OWNER PROVISIONING & REVIEW -->
          <div v-else-if="currentStep === 4" class="space-y-5">
            <div v-if="!isEditMode" class="space-y-4 p-4 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 class="font-black text-xs uppercase tracking-wider text-indigo-800 dark:text-indigo-200">Initial Firm Owner Assignment</h4>
                  <p class="text-[11px] text-indigo-600/80 dark:text-indigo-300/80">Choose how the primary Owner for this tenant should be provisioned.</p>
                </div>
                <div class="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-lg border border-indigo-200 dark:border-indigo-800">
                  <UButton type="button" size="xs" :color="form.owner_mode === 'create' ? 'primary' : 'neutral'" :variant="form.owner_mode === 'create' ? 'solid' : 'ghost'" label="Create New" @click="form.owner_mode = 'create'" />
                  <UButton type="button" size="xs" :color="form.owner_mode === 'existing' ? 'primary' : 'neutral'" :variant="form.owner_mode === 'existing' ? 'solid' : 'ghost'" label="Existing User" @click="form.owner_mode = 'existing'" />
                  <UButton type="button" size="xs" :color="form.owner_mode === 'skip' ? 'warning' : 'neutral'" :variant="form.owner_mode === 'skip' ? 'solid' : 'ghost'" label="Skip" @click="form.owner_mode = 'skip'" />
                </div>
              </div>

              <div v-if="form.owner_mode === 'create'" class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <UFormField label="Owner Full Name">
                  <UInput v-model="form.admin_account.name" placeholder="Firm Owner" class="w-full" />
                </UFormField>
                <UFormField label="Owner Email" required>
                  <UInput v-model="form.admin_account.email" type="email" placeholder="owner@firm.com" class="w-full" />
                </UFormField>
                <UFormField label="Temporary Password (min 8)" required>
                  <div class="flex items-center gap-1">
                    <UInput v-model="form.admin_account.password" :type="showOwnerPassword ? 'text' : 'password'" class="flex-1 font-mono" />
                    <UButton type="button" size="xs" variant="soft" color="neutral" :icon="showOwnerPassword ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'" @click="showOwnerPassword = !showOwnerPassword" />
                    <UButton type="button" size="xs" variant="soft" color="primary" icon="i-heroicons-arrow-path" @click="form.admin_account.password = generateStrongPassword(); showOwnerPassword = true" />
                  </div>
                </UFormField>
              </div>

              <div v-else-if="form.owner_mode === 'existing'" class="space-y-2">
                <UFormField label="Select Existing Platform User" required>
                  <USelect
                    v-model="form.existing_owner_user_id"
                    :items="existingUserItems"
                    placeholder="Choose existing user to link as Owner..."
                    class="w-full"
                  />
                </UFormField>
                <p class="text-[11px] text-slate-500">Links the selected user with <code class="font-mono font-bold">grade: 'Owner'</code> without creating a duplicate account.</p>
              </div>

              <div v-else class="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-amber-800 dark:text-amber-300 text-[11px]">
                No Owner will be created now. Assign an Owner later via <strong>User Directory</strong>.
              </div>
            </div>

            <!-- Pre-Submit Summary Card -->
            <div class="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-2">
              <h4 class="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-200">Provisioning Summary</h4>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div><span class="text-slate-400">Firm Name:</span> <strong>{{ form.name || '—' }}</strong> <span v-if="form.code" class="font-mono text-indigo-600">({{ form.code }})</span></div>
                <div><span class="text-slate-400">Tax Mode:</span> <strong>{{ form.gst_enabled ? `GST Registered (${form.locations.length} branch${form.locations.length === 1 ? '' : 'es'})` : 'Unregistered / Non-GST' }}</strong></div>
                <div><span class="text-slate-400">Contact:</span> <strong>{{ form.email || '—' }} • {{ form.phone_number || '—' }}</strong></div>
                <div><span class="text-slate-400">Banking:</span> <strong>{{ form.bank_name ? `${form.bank_name} (${form.ifsc_code || 'No IFSC'})` : 'Not specified' }}</strong></div>
                <div v-if="!isEditMode" class="sm:col-span-2">
                  <span class="text-slate-400">Owner:</span>
                  <strong v-if="form.owner_mode === 'create'"> New user {{ form.admin_account.email || '(missing email)' }}</strong>
                  <strong v-else-if="form.owner_mode === 'existing'"> Existing user: {{ selectedExistingOwnerLabel }}</strong>
                  <strong v-else class="text-amber-600"> Skipped</strong>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer Navigation -->
        <div class="px-6 py-3.5 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div class="flex items-center gap-2">
            <UButton v-if="currentStep > 1" type="button" variant="outline" color="neutral" size="xs" icon="i-heroicons-arrow-left" label="Back" @click="currentStep--" />
          </div>
          <div class="flex items-center gap-2">
            <UButton type="button" variant="ghost" color="neutral" size="xs" label="Cancel" @click="emit('close')" />
            <UButton v-if="currentStep < 4" type="button" color="primary" size="xs" trailing-icon="i-heroicons-arrow-right" label="Next Step" class="font-bold" @click="nextStep" />
            <UButton v-else type="button" :loading="loading" color="primary" size="xs" icon="i-heroicons-check-circle" :label="isEditMode ? 'Save Firm Changes' : 'Register Tenant Firm'" class="px-5 font-bold" @click="onSubmit" />
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
