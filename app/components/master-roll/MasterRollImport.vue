<script setup lang="ts">
import { ref, computed } from 'vue'
import * as XLSX from 'xlsx'
import { useMasterRoll } from '@/composables/useMasterRoll'
import { useToast } from '#imports'
import {
  MASTER_ROLL_COLUMNS,
  isTemplateHintRow,
  mapRawExcelRowToEmployee,
  normalizeMasterRollImportRow,
  validateNormalizedMasterRollRow,
} from '../../../shared/utils/master-roll-schema'

const emit = defineEmits(['success', 'close'])
const { bulkImport, downloadTemplate } = useMasterRoll()
const toast = useToast()

interface ParsedImportRow {
  _rowNumber: number
  employee: Record<string, any>
  errors: string[]
  warnings: string[]
  valid: boolean
}

interface ImportResult {
  imported: number
  failed: number
  total: number
  errors: Array<{ row: number; employee: string; aadhar: string; error: string }>
}

const file = ref<File | null>(null)
const parsedRows = ref<ParsedImportRow[]>([])
const loading = ref(false)
const downloadingTemplate = ref(false)
const showFieldGuide = ref(true)
const previewFilter = ref<'all' | 'valid' | 'errors'>('all')
const importResult = ref<ImportResult | null>(null)

const requiredColumns = computed(() => MASTER_ROLL_COLUMNS.filter((c) => c.tier === 'required'))
const recommendedColumns = computed(() => MASTER_ROLL_COLUMNS.filter((c) => c.tier === 'recommended'))
const optionalColumns = computed(() => MASTER_ROLL_COLUMNS.filter((c) => c.tier === 'optional'))

const validRows = computed(() => parsedRows.value.filter((r) => r.valid))
const errorRows = computed(() => parsedRows.value.filter((r) => !r.valid))
const warningRows = computed(() => parsedRows.value.filter((r) => r.valid && r.warnings.length > 0))

const filteredPreviewRows = computed(() => {
  if (previewFilter.value === 'valid') return validRows.value
  if (previewFilter.value === 'errors') return errorRows.value
  return parsedRows.value
})

const onDownloadTemplate = async () => {
  downloadingTemplate.value = true
  try {
    await downloadTemplate()
  } catch (err: any) {
    toast.add({ title: 'Template Download Failed', description: err?.message || 'Could not download template', color: 'error' })
  } finally {
    downloadingTemplate.value = false
  }
}

const resetUpload = () => {
  file.value = null
  parsedRows.value = []
  importResult.value = null
  previewFilter.value = 'all'
  showFieldGuide.value = true
}

const onFileChange = (e: Event) => {
  const target = e.target as HTMLInputElement
  const selectedFile = target.files?.[0]
  if (selectedFile) {
    file.value = selectedFile
    importResult.value = null
    parseFile(selectedFile)
  }
  target.value = ''
}

const parseExcelSerialDate = (val: unknown): unknown => {
  if (typeof val === 'number' && val > 1000 && val < 100000) {
    const ssf = (XLSX as any).SSF || (XLSX as any).default?.SSF
    if (ssf?.parse_date_code) {
      const parsed = ssf.parse_date_code(val)
      if (parsed && parsed.y && parsed.m && parsed.d) {
        return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
      }
    }
    const utcDate = new Date(Math.round((val - 25569) * 86400 * 1000))
    if (!isNaN(utcDate.getTime())) {
      return `${utcDate.getUTCFullYear()}-${String(utcDate.getUTCMonth() + 1).padStart(2, '0')}-${String(utcDate.getUTCDate()).padStart(2, '0')}`
    }
  }
  return val
}

const parseFile = (fileObj: File) => {
  const reader = new FileReader()
  reader.onload = (e) => {
    try {
      const buffer = e.target?.result
      if (!buffer) return

      const wb = XLSX.read(buffer, { type: 'array', cellDates: false })
      const wsname = wb.SheetNames[0]
      if (!wsname || !wb.Sheets[wsname]) {
        toast.add({ title: 'Empty Workbook', description: 'No readable worksheet found in file.', color: 'error' })
        return
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[wsname], {
        defval: '',
        raw: true,
      })

      const dateKeys = ['date_of_birth', 'date_of_joining', 'date_of_exit', 'card_valid_until']
      const seenAadhars = new Map<string, number>()
      const rows: ParsedImportRow[] = []

      rawRows.forEach((rawRow, idx) => {
        const mapped = mapRawExcelRowToEmployee(rawRow)

        // Skip Row 2 format-hint banner from upgraded template
        if (isTemplateHintRow(mapped)) {
          return
        }

        // Skip completely blank rows
        const hasAnyValue = Object.values(mapped).some((v) => v !== undefined && v !== null && String(v).trim() !== '')
        if (!hasAnyValue) {
          return
        }

        for (const dk of dateKeys) {
          if (mapped[dk] !== undefined && mapped[dk] !== '') {
            mapped[dk] = parseExcelSerialDate(mapped[dk])
          }
        }

        const excelRowNumber = idx + 2
        const normalized = normalizeMasterRollImportRow(mapped)
        const validation = validateNormalizedMasterRollRow(normalized)
        const rowErrors = [...validation.errors]

        if (normalized.aadhar) {
          const firstRow = seenAadhars.get(normalized.aadhar)
          if (firstRow !== undefined) {
            rowErrors.push(`Duplicate Aadhaar (${normalized.aadhar}) — also on row ${firstRow}`)
          } else {
            seenAadhars.set(normalized.aadhar, excelRowNumber)
          }
        }

        rows.push({
          _rowNumber: excelRowNumber,
          employee: { ...normalized, _rowNumber: excelRowNumber },
          errors: rowErrors,
          warnings: validation.warnings,
          valid: rowErrors.length === 0,
        })
      })

      parsedRows.value = rows
      if (rows.length > 0) {
        showFieldGuide.value = false
      } else {
        toast.add({
          title: 'No Employee Rows Found',
          description: 'Please enter employee records starting on Row 3 of the template.',
          color: 'warning',
        })
      }
    } catch (err: any) {
      toast.add({
        title: 'Failed to Read File',
        description: err?.message || 'Invalid Excel or CSV file.',
        color: 'error',
      })
    }
  }
  reader.readAsArrayBuffer(fileObj)
}

const onImport = async () => {
  const payload = validRows.value.map((r) => r.employee)
  if (payload.length === 0) return

  loading.value = true
  try {
    const res = await bulkImport(payload)
    if (res?.success && res.data) {
      const result: ImportResult = {
        imported: res.data.imported || 0,
        failed: res.data.failed || 0,
        total: res.data.total || payload.length,
        errors: res.data.errors || [],
      }

      if (result.imported > 0) {
        emit('success')
      }

      if (result.failed === 0 && errorRows.value.length === 0) {
        toast.add({
          title: 'Import Complete',
          description: `Successfully imported ${result.imported} employee${result.imported === 1 ? '' : 's'}.`,
          color: 'success',
        })
        emit('close')
      } else {
        importResult.value = result
        toast.add({
          title: result.imported > 0 ? 'Partial Import Complete' : 'Import Completed with Errors',
          description: `${result.imported} imported, ${result.failed} failed on server.`,
          color: result.imported > 0 ? 'warning' : 'error',
        })
      }
    }
  } catch (err: any) {
    toast.add({
      title: 'Import Failed',
      description: err?.data?.statusMessage || err?.message || 'Server error during bulk import',
      color: 'error',
    })
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Field Requirements Guide (Required vs Recommended vs Optional) -->
    <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 overflow-hidden">
      <div class="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          class="flex items-center gap-2 text-left"
          @click="showFieldGuide = !showFieldGuide"
        >
          <UIcon
            :name="showFieldGuide ? 'i-heroicons-chevron-down' : 'i-heroicons-chevron-right'"
            class="w-4 h-4 text-slate-500"
          />
          <span class="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
            Template Field Guide ({{ MASTER_ROLL_COLUMNS.length }} Columns)
          </span>
          <div class="hidden sm:flex items-center gap-1.5">
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
              {{ requiredColumns.length }} Required
            </span>
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
              {{ recommendedColumns.length }} Recommended
            </span>
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
              {{ optionalColumns.length }} Optional
            </span>
          </div>
        </button>

        <UButton
          size="xs"
          color="primary"
          variant="soft"
          icon="i-heroicons-arrow-down-tray"
          label="Download Upgraded Template (.xlsx)"
          :loading="downloadingTemplate"
          @click="onDownloadTemplate"
        />
      </div>

      <div v-if="showFieldGuide" class="p-3.5 space-y-3 text-xs">
        <div>
          <p class="text-[10px] font-black uppercase tracking-wider text-rose-700 mb-1.5 flex items-center gap-1">
            <span class="w-2 h-2 rounded-full bg-rose-600"></span>
            Required Fields (Must be filled & valid — otherwise row is blocked)
          </p>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="col in requiredColumns"
              :key="col.key"
              :title="col.rules"
              class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200"
            >
              {{ col.label }} <span class="text-rose-600">*</span>
            </span>
          </div>
        </div>

        <div>
          <p class="text-[10px] font-black uppercase tracking-wider text-amber-700 mb-1.5 flex items-center gap-1">
            <span class="w-2 h-2 rounded-full bg-amber-500"></span>
            Recommended Fields (Optional to import, required for Payroll, I-Cards & Quality Audit)
          </p>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="col in recommendedColumns"
              :key="col.key"
              :title="col.rules"
              class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200"
            >
              {{ col.label }}
            </span>
          </div>
        </div>

        <div>
          <p class="text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1.5 flex items-center gap-1">
            <span class="w-2 h-2 rounded-full bg-slate-400"></span>
            Optional Fields (KYC, Statutory, I-Card Validity & Separation)
          </p>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="col in optionalColumns"
              :key="col.key"
              :title="col.rules"
              class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
            >
              {{ col.label }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Post-Import Error Report -->
    <div v-if="importResult" class="space-y-3">
      <div
        class="rounded-xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        :class="importResult.imported > 0 ? 'bg-amber-50 border-amber-200' : 'bg-rose-50 border-rose-200'"
      >
        <div>
          <h4 class="text-sm font-black text-slate-900">
            Import Result: {{ importResult.imported }} Imported, {{ importResult.failed }} Failed
          </h4>
          <p class="text-xs text-slate-600 mt-0.5">
            Review the server rejection reasons below, fix them in your spreadsheet, and re-upload.
          </p>
        </div>
        <UButton size="xs" variant="outline" color="neutral" icon="i-heroicons-arrow-path" label="Upload Another File" @click="resetUpload" />
      </div>

      <div v-if="importResult.errors.length > 0" class="max-h-64 overflow-y-auto rounded-xl border border-rose-200 bg-white">
        <table class="w-full text-left text-xs border-collapse">
          <thead class="bg-rose-50 text-rose-900 sticky top-0 border-b border-rose-200 text-[10px] font-black uppercase">
            <tr>
              <th class="p-2.5 w-14">Row</th>
              <th class="p-2.5">Employee</th>
              <th class="p-2.5">Aadhaar</th>
              <th class="p-2.5">Rejection Reason</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="(err, idx) in importResult.errors" :key="idx" class="hover:bg-rose-50/30">
              <td class="p-2.5 font-mono text-slate-500">#{{ err.row }}</td>
              <td class="p-2.5 font-bold text-slate-900">{{ err.employee }}</td>
              <td class="p-2.5 font-mono text-slate-600">{{ err.aadhar || '—' }}</td>
              <td class="p-2.5 text-rose-700 font-medium">{{ err.error }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="flex justify-end gap-2 pt-2">
        <UButton color="primary" label="Done" @click="emit('close')" />
      </div>
    </div>

    <!-- Upload & Pre-Import Validation Preview -->
    <template v-else>
      <div class="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-primary/60 transition-colors rounded-xl p-6 text-center bg-white dark:bg-slate-900/40">
        <input type="file" accept=".xlsx, .xls, .csv" class="hidden" id="file-upload" @change="onFileChange" />
        <label for="file-upload" class="cursor-pointer flex flex-col items-center">
          <UIcon name="i-heroicons-cloud-arrow-up" class="w-10 h-10 text-primary/70 mb-2.5" />
          <span class="text-sm font-bold text-slate-900 dark:text-white">
            {{ file ? file.name : 'Click to upload Excel (.xlsx, .xls) or CSV' }}
          </span>
          <span class="text-xs text-slate-500 mt-1">
            Supports upgraded template, legacy template, or Master Roll export files • Dates & formats validated before import
          </span>
        </label>
      </div>

      <div v-if="parsedRows.length > 0" class="space-y-3">
        <!-- Validation Summary & Filter Bar -->
        <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              class="px-2.5 py-1 rounded-lg font-bold border transition-colors"
              :class="previewFilter === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'"
              @click="previewFilter = 'all'"
            >
              Total: {{ parsedRows.length }}
            </button>
            <button
              type="button"
              class="px-2.5 py-1 rounded-lg font-bold border transition-colors"
              :class="previewFilter === 'valid' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-800 border-emerald-200'"
              @click="previewFilter = 'valid'"
            >
              Ready: {{ validRows.length }}
            </button>
            <button
              v-if="errorRows.length > 0"
              type="button"
              class="px-2.5 py-1 rounded-lg font-bold border transition-colors"
              :class="previewFilter === 'errors' ? 'bg-rose-600 text-white border-rose-600' : 'bg-rose-50 text-rose-800 border-rose-200'"
              @click="previewFilter = 'errors'"
            >
              Errors (Skipped): {{ errorRows.length }}
            </button>
            <span
              v-if="warningRows.length > 0"
              class="px-2.5 py-1 rounded-lg font-semibold bg-amber-50 text-amber-800 border border-amber-200"
            >
              Audit Warnings: {{ warningRows.length }}
            </span>
          </div>

          <UButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-x-mark" label="Clear File" @click="resetUpload" />
        </div>

        <!-- Preview Table -->
        <div class="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table class="w-full text-left text-xs border-collapse">
            <thead class="bg-slate-100 dark:bg-slate-800 sticky top-0 z-10 text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th class="p-2.5 w-12">Row</th>
                <th class="p-2.5 w-20">Check</th>
                <th class="p-2.5">Employee</th>
                <th class="p-2.5">Aadhaar</th>
                <th class="p-2.5">Phone</th>
                <th class="p-2.5">Bank / IFSC</th>
                <th class="p-2.5">Project / Site</th>
                <th class="p-2.5">Validation Notes</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              <tr
                v-for="row in filteredPreviewRows"
                :key="row._rowNumber"
                :class="row.valid ? 'hover:bg-slate-50/70' : 'bg-rose-50/40 hover:bg-rose-50/70'"
              >
                <td class="p-2.5 font-mono text-slate-500">#{{ row._rowNumber }}</td>
                <td class="p-2.5">
                  <UBadge
                    :color="row.valid ? (row.warnings.length ? 'warning' : 'success') : 'error'"
                    size="xs"
                    variant="subtle"
                  >
                    {{ row.valid ? (row.warnings.length ? 'Warn' : 'Ready') : 'Error' }}
                  </UBadge>
                </td>
                <td class="p-2.5">
                  <div class="font-bold text-slate-900 dark:text-white">{{ row.employee.employee_name || '—' }}</div>
                  <div class="text-[10px] text-slate-500">{{ row.employee.father_husband_name || 'Missing Father/Husband' }}</div>
                </td>
                <td class="p-2.5 font-mono">{{ row.employee.aadhar || '—' }}</td>
                <td class="p-2.5 font-mono">{{ row.employee.phone_no || '—' }}</td>
                <td class="p-2.5">
                  <div class="truncate max-w-[140px]">{{ row.employee.bank || '—' }}</div>
                  <div class="text-[10px] font-mono text-slate-500">{{ row.employee.ifsc || '—' }}</div>
                </td>
                <td class="p-2.5">
                  <div>{{ row.employee.project || '—' }}</div>
                  <div class="text-[10px] text-slate-500">{{ row.employee.site || '—' }}</div>
                </td>
                <td class="p-2.5 max-w-[260px]">
                  <div v-if="row.errors.length > 0" class="text-[11px] text-rose-700 font-medium space-y-0.5">
                    <div v-for="(err, i) in row.errors" :key="i">• {{ err }}</div>
                  </div>
                  <div v-else-if="row.warnings.length > 0" class="text-[11px] text-amber-700 space-y-0.5">
                    <div v-for="(warn, i) in row.warnings" :key="i">• {{ warn }}</div>
                  </div>
                  <span v-else class="text-[11px] text-emerald-700 font-medium">All checks passed</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
        <p class="text-[11px] text-slate-500">
          <template v-if="parsedRows.length > 0 && errorRows.length > 0 && validRows.length > 0">
            {{ errorRows.length }} row{{ errorRows.length === 1 ? '' : 's' }} with errors will be skipped; {{ validRows.length }} valid row{{ validRows.length === 1 ? '' : 's' }} will be imported.
          </template>
          <template v-else-if="parsedRows.length > 0 && validRows.length === 0">
            All rows have validation errors. Fix them in Excel and re-upload.
          </template>
          <template v-else>
            Enter records starting from Row 3 in the upgraded Excel template.
          </template>
        </p>

        <div class="flex justify-end gap-2.5">
          <UButton variant="ghost" color="neutral" label="Cancel" @click="emit('close')" />
          <UButton
            :loading="loading"
            :disabled="validRows.length === 0"
            color="primary"
            icon="i-heroicons-arrow-up-tray"
            :label="validRows.length > 0 ? `Import ${validRows.length} Employee${validRows.length === 1 ? '' : 's'}` : 'Start Import'"
            @click="onImport"
          />
        </div>
      </div>
    </template>
  </div>
</template>
