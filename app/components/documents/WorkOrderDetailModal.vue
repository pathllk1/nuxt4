<template>
  <UModal :open="open" @update:open="$emit('update:open', $event)" :ui="{ content: 'w-full sm:max-w-4xl lg:max-w-5xl' }">
    <template #content>
      <div class="bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-2xl border border-gray-100 dark:border-gray-800 flex flex-col max-h-[92vh]">
        <!-- Header -->
        <div class="px-5 py-3.5 bg-gradient-to-r from-teal-600 via-emerald-600 to-cyan-600 text-white flex justify-between items-start gap-3 shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded bg-white/20 text-[10px] font-black uppercase tracking-wider">
                {{ categoryLabel }}
              </span>
              <span class="text-[11px] font-mono text-emerald-100">{{ detail?.document.reference_number }}</span>
            </div>
            <h2 class="text-base font-extrabold truncate mt-0.5">{{ detail?.document.name || 'Work Order Details' }}</h2>
            <p v-if="detail?.document.party_name || detail?.document.project_site" class="text-[11px] text-emerald-50/90 truncate">
              <span v-if="detail?.document.party_name">{{ detail?.document.party_name }}</span>
              <span v-if="detail?.document.party_name && detail?.document.project_site"> • </span>
              <span v-if="detail?.document.project_site">{{ detail?.document.project_site }}</span>
            </p>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <UButton
              v-if="detail?.document"
              @click="$emit('edit-header', detail.document)"
              icon="i-lucide-pencil"
              size="xs"
              color="neutral"
              variant="solid"
              class="bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold cursor-pointer"
            >
              Edit WO
            </UButton>
            <UButton
              @click="$emit('update:open', false)"
              icon="i-lucide-x"
              size="xs"
              color="neutral"
              variant="ghost"
              class="text-white hover:bg-white/20 cursor-pointer"
            />
          </div>
        </div>

        <!-- Loading -->
        <div v-if="loading && !detail" class="p-12 flex flex-col items-center justify-center gap-3">
          <UIcon name="i-lucide-loader-2" class="w-8 h-8 text-teal-500 animate-spin" />
          <p class="text-xs font-semibold text-gray-500">Loading Work Order ledger...</p>
        </div>

        <!-- Content -->
        <div v-else-if="detail" class="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
          <!-- Financial Waterfall Strip -->
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-gray-800/70 border border-gray-200/80 dark:border-gray-700">
              <span class="text-[9px] font-bold text-gray-400 uppercase block">Original WO Value</span>
              <span class="text-sm font-black font-mono text-gray-900 dark:text-gray-100">{{ formatCurrency(detail.summary.baseValue) }}</span>
            </div>

            <div class="p-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800">
              <span class="text-[9px] font-bold text-sky-700 dark:text-sky-400 uppercase block">Net Variations</span>
              <span
                class="text-sm font-black font-mono"
                :class="detail.summary.netVariation >= 0 ? 'text-sky-700 dark:text-sky-300' : 'text-rose-600 dark:text-rose-400'"
              >
                {{ detail.summary.netVariation > 0 ? '+' : '' }}{{ formatCurrency(detail.summary.netVariation) }}
              </span>
            </div>

            <div class="p-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800">
              <span class="text-[9px] font-bold text-emerald-700 dark:text-emerald-400 uppercase block">Final Agreement</span>
              <span class="text-sm font-black font-mono text-emerald-700 dark:text-emerald-300">{{ formatCurrency(detail.summary.finalAgreementAmount) }}</span>
            </div>

            <div class="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800">
              <span class="text-[9px] font-bold text-indigo-700 dark:text-indigo-400 uppercase block">Running Bills (RA)</span>
              <span class="text-sm font-black font-mono text-indigo-700 dark:text-indigo-300">{{ formatCurrency(detail.summary.totalBilled) }}</span>
              <span class="text-[9px] text-gray-500 block">Unbilled: {{ formatCurrency(detail.summary.unbilledScope) }}</span>
            </div>

            <div class="p-2.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800">
              <span class="text-[9px] font-bold text-teal-700 dark:text-teal-400 uppercase block">{{ paidLabel }}</span>
              <span class="text-sm font-black font-mono text-teal-700 dark:text-teal-300">{{ formatCurrency(detail.summary.totalPaid) }}</span>
              <span class="text-[9px] text-gray-500 block">Billed Due: {{ formatCurrency(detail.summary.billedDue) }}</span>
            </div>

            <div class="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800">
              <span class="text-[9px] font-bold text-amber-700 dark:text-amber-400 uppercase block">Agreement Balance</span>
              <span
                class="text-sm font-black font-mono"
                :class="detail.summary.agreementBalance < 0 ? 'text-rose-600' : 'text-amber-800 dark:text-amber-300'"
              >
                {{ formatCurrency(detail.summary.agreementBalance) }}
              </span>
            </div>
          </div>

          <!-- Soft Warning Banner -->
          <div
            v-if="detail.summary.warnings.messages.length > 0"
            class="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
          >
            <UIcon name="i-lucide-alert-triangle" class="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div class="space-y-0.5 text-[11px]">
              <div class="font-extrabold uppercase tracking-wide text-[10px]">Commercial Variance Warning</div>
              <div v-for="(msg, i) in detail.summary.warnings.messages" :key="i">{{ msg }}</div>
            </div>
          </div>

          <!-- Sub-Tabs -->
          <div class="flex items-center gap-1.5 border-b border-gray-200 dark:border-gray-800 pb-2 flex-wrap">
            <UButton
              @click="activeSubTab = 'variations'"
              size="xs"
              :color="activeSubTab === 'variations' ? 'primary' : 'neutral'"
              :variant="activeSubTab === 'variations' ? 'solid' : 'ghost'"
              icon="i-lucide-git-branch-plus"
              class="font-bold cursor-pointer"
            >
              Variations ({{ detail.variations.length }})
            </UButton>
            <UButton
              @click="activeSubTab = 'bills'"
              size="xs"
              :color="activeSubTab === 'bills' ? 'primary' : 'neutral'"
              :variant="activeSubTab === 'bills' ? 'solid' : 'ghost'"
              icon="i-lucide-receipt"
              class="font-bold cursor-pointer"
            >
              Running Bills ({{ detail.runningBills.length }})
            </UButton>
            <UButton
              @click="activeSubTab = 'payments'"
              size="xs"
              :color="activeSubTab === 'payments' ? 'primary' : 'neutral'"
              :variant="activeSubTab === 'payments' ? 'solid' : 'ghost'"
              icon="i-lucide-indian-rupee"
              class="font-bold cursor-pointer"
            >
              Payments ({{ detail.payments.length }})
            </UButton>
            <UButton
              @click="activeSubTab = 'files'"
              size="xs"
              :color="activeSubTab === 'files' ? 'primary' : 'neutral'"
              :variant="activeSubTab === 'files' ? 'solid' : 'ghost'"
              icon="i-lucide-paperclip"
              class="font-bold cursor-pointer"
            >
              Attachments ({{ detail.attachments.length + (detail.document.file_url ? 1 : 0) }})
            </UButton>
          </div>

          <!-- TAB 1: VARIATIONS -->
          <div v-if="activeSubTab === 'variations'" class="space-y-3">
            <div class="flex items-center justify-between">
              <div class="text-[11px] text-gray-500">
                Additions: <strong class="text-sky-600">+{{ formatCurrency(detail.summary.additionVariations) }}</strong> •
                Deductions: <strong class="text-rose-600">-{{ formatCurrency(detail.summary.deductionVariations) }}</strong>
              </div>
              <UButton @click="openNewVariation" icon="i-lucide-plus" size="xs" color="primary" class="font-bold cursor-pointer">
                Add Variation
              </UButton>
            </div>

            <!-- Variation Form -->
            <div v-if="showVarForm" class="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 space-y-3">
              <div class="font-bold text-gray-800 dark:text-gray-200">{{ varForm.id ? 'Edit Variation' : 'New Variation / Amendment' }}</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Variation No*</label>
                  <UInput v-model="varForm.variationNo" placeholder="e.g. VO-01" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Date*</label>
                  <UInput v-model="varForm.variationDate" type="date" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Type</label>
                  <USelect
                    v-model="varForm.variationType"
                    :items="[{ label: 'Addition (+)', value: 'ADDITION' }, { label: 'Deduction (-)', value: 'DEDUCTION' }]"
                    size="xs"
                    class="w-full"
                  />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Amount (INR)*</label>
                  <UInput v-model.number="varForm.amount" type="number" min="0" step="0.01" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Extended Expiry (Opt.)</label>
                  <UInput v-model="varForm.extendedExpiryDate" type="date" size="xs" class="w-full" />
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Remarks</label>
                  <UInput v-model="varForm.remarks" placeholder="Scope change / extra item reason" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Variation Copy (Max 10 MB)</label>
                  <input
                    :key="varFileKey"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                    @change="(e) => onPickFile(e, 'var')"
                    class="text-[11px] text-gray-500 w-full file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-bold file:bg-teal-50 file:text-teal-700 cursor-pointer"
                  />
                </div>
              </div>
              <div class="flex justify-end gap-2">
                <UButton @click="showVarForm = false" size="xs" color="neutral" variant="ghost" class="cursor-pointer">Cancel</UButton>
                <UButton @click="submitVariation" :loading="submitting" size="xs" color="primary" class="font-bold cursor-pointer">
                  {{ varForm.id ? 'Save Variation' : 'Add Variation' }}
                </UButton>
              </div>
            </div>

            <!-- Variations List -->
            <div class="border border-gray-100 dark:border-gray-800 rounded-xl overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="bg-gray-50 dark:bg-gray-800/80 text-[10px] font-bold text-gray-400 uppercase border-b border-gray-100 dark:border-gray-800">
                    <th class="px-3 py-2">VO No</th>
                    <th class="px-3 py-2">Date</th>
                    <th class="px-3 py-2">Type</th>
                    <th class="px-3 py-2 text-right">Amount</th>
                    <th class="px-3 py-2">Ext. Expiry</th>
                    <th class="px-3 py-2">Remarks</th>
                    <th class="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
                  <tr v-for="v in detail.variations" :key="v.id" class="hover:bg-gray-50/50 dark:hover:bg-gray-800/30">
                    <td class="px-3 py-2 font-mono font-bold">{{ v.variation_no }}</td>
                    <td class="px-3 py-2 text-gray-500">{{ formatDate(v.variation_date) }}</td>
                    <td class="px-3 py-2">
                      <UBadge size="xs" :color="v.variation_type === 'DEDUCTION' ? 'error' : 'info'" variant="subtle" class="font-bold">
                        {{ v.variation_type }}
                      </UBadge>
                    </td>
                    <td class="px-3 py-2 text-right font-mono font-bold" :class="v.variation_type === 'DEDUCTION' ? 'text-rose-600' : 'text-sky-600'">
                      {{ v.variation_type === 'DEDUCTION' ? '-' : '+' }}{{ formatCurrency(v.amount) }}
                    </td>
                    <td class="px-3 py-2 text-gray-500">{{ v.extended_expiry_date ? formatDate(v.extended_expiry_date) : '—' }}</td>
                    <td class="px-3 py-2 text-gray-600 dark:text-gray-300 max-w-[220px] truncate">{{ v.remarks || '—' }}</td>
                    <td class="px-3 py-2 text-right">
                      <div class="flex items-center justify-end gap-1">
                        <a v-if="v.file_url" :href="v.file_url" target="_blank" rel="noopener noreferrer" class="p-1 text-teal-600 hover:bg-teal-50 rounded" title="View Attachment">
                          <UIcon name="i-lucide-paperclip" class="w-3.5 h-3.5" />
                        </a>
                        <UButton @click="editVariation(v)" icon="i-lucide-pencil" size="xs" color="neutral" variant="ghost" class="cursor-pointer" />
                        <UButton @click="removeVariation(v.id)" icon="i-lucide-trash-2" size="xs" color="error" variant="ghost" class="cursor-pointer" />
                      </div>
                    </td>
                  </tr>
                  <tr v-if="detail.variations.length === 0">
                    <td colspan="7" class="px-3 py-6 text-center text-gray-400">No variations recorded yet.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- TAB 2: RUNNING BILLS -->
          <div v-if="activeSubTab === 'bills'" class="space-y-3">
            <div class="flex items-center justify-between">
              <div class="text-[11px] text-gray-500">
                Total Billed: <strong class="text-indigo-600">{{ formatCurrency(detail.summary.totalBilled) }}</strong> •
                Unbilled Scope: <strong class="text-gray-700 dark:text-gray-200">{{ formatCurrency(detail.summary.unbilledScope) }}</strong>
              </div>
              <UButton @click="openNewBill" icon="i-lucide-plus" size="xs" color="primary" class="font-bold cursor-pointer">
                Add Running Bill
              </UButton>
            </div>

            <!-- Running Bill Form -->
            <div v-if="showBillForm" class="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 space-y-3">
              <div class="font-bold text-gray-800 dark:text-gray-200">{{ billForm.id ? 'Edit Running Bill' : 'New Running Bill (RA)' }}</div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Bill No*</label>
                  <UInput v-model="billForm.billNo" placeholder="e.g. RA-01" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Bill Date*</label>
                  <UInput v-model="billForm.billDate" type="date" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Bill Amount (INR)*</label>
                  <UInput v-model.number="billForm.billAmount" type="number" min="0" step="0.01" size="xs" class="w-full" />
                </div>
              </div>
              <div v-if="projectedOverBillWarning" class="p-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-[11px] flex items-center gap-1.5">
                <UIcon name="i-lucide-alert-triangle" class="w-3.5 h-3.5 shrink-0" />
                <span>{{ projectedOverBillWarning }}</span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Remarks</label>
                  <UInput v-model="billForm.remarks" placeholder="Work period / measurement notes" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">RA Bill Copy (Max 10 MB)</label>
                  <input
                    :key="billFileKey"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                    @change="(e) => onPickFile(e, 'bill')"
                    class="text-[11px] text-gray-500 w-full file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-bold file:bg-teal-50 file:text-teal-700 cursor-pointer"
                  />
                </div>
              </div>
              <div class="flex justify-end gap-2">
                <UButton @click="showBillForm = false" size="xs" color="neutral" variant="ghost" class="cursor-pointer">Cancel</UButton>
                <UButton @click="submitBill" :loading="submitting" size="xs" color="primary" class="font-bold cursor-pointer">
                  {{ billForm.id ? 'Save Bill' : 'Add Running Bill' }}
                </UButton>
              </div>
            </div>

            <!-- Running Bills List -->
            <div class="border border-gray-100 dark:border-gray-800 rounded-xl overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="bg-gray-50 dark:bg-gray-800/80 text-[10px] font-bold text-gray-400 uppercase border-b border-gray-100 dark:border-gray-800">
                    <th class="px-3 py-2">Bill No</th>
                    <th class="px-3 py-2">Date</th>
                    <th class="px-3 py-2 text-right">Bill Amount</th>
                    <th class="px-3 py-2 text-right">{{ paidLabel }}</th>
                    <th class="px-3 py-2 text-right">Bill Balance</th>
                    <th class="px-3 py-2">Remarks</th>
                    <th class="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
                  <tr v-for="b in detail.runningBills" :key="b.id" class="hover:bg-gray-50/50 dark:hover:bg-gray-800/30">
                    <td class="px-3 py-2 font-mono font-bold">{{ b.bill_no }}</td>
                    <td class="px-3 py-2 text-gray-500">{{ formatDate(b.bill_date) }}</td>
                    <td class="px-3 py-2 text-right font-mono font-bold text-indigo-700 dark:text-indigo-400">{{ formatCurrency(b.bill_amount) }}</td>
                    <td class="px-3 py-2 text-right font-mono text-teal-700 dark:text-teal-400">{{ formatCurrency(b.paid_amount) }}</td>
                    <td class="px-3 py-2 text-right font-mono font-bold" :class="b.balance_amount <= 0 ? 'text-emerald-600' : 'text-amber-700'">
                      {{ formatCurrency(b.balance_amount) }}
                    </td>
                    <td class="px-3 py-2 text-gray-600 dark:text-gray-300 max-w-[200px] truncate">{{ b.remarks || '—' }}</td>
                    <td class="px-3 py-2 text-right">
                      <div class="flex items-center justify-end gap-1">
                        <UButton
                          @click="quickPayForBill(b)"
                          size="xs"
                          color="success"
                          variant="soft"
                          icon="i-lucide-indian-rupee"
                          class="font-bold cursor-pointer"
                          title="Record Payment Against This Bill"
                        >
                          Pay
                        </UButton>
                        <a v-if="b.file_url" :href="b.file_url" target="_blank" rel="noopener noreferrer" class="p-1 text-teal-600 hover:bg-teal-50 rounded" title="View Attachment">
                          <UIcon name="i-lucide-paperclip" class="w-3.5 h-3.5" />
                        </a>
                        <UButton @click="editBill(b)" icon="i-lucide-pencil" size="xs" color="neutral" variant="ghost" class="cursor-pointer" />
                        <UButton @click="removeBill(b.id)" icon="i-lucide-trash-2" size="xs" color="error" variant="ghost" class="cursor-pointer" />
                      </div>
                    </td>
                  </tr>
                  <tr v-if="detail.runningBills.length === 0">
                    <td colspan="7" class="px-3 py-6 text-center text-gray-400">No running bills recorded yet.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- TAB 3: PAYMENTS -->
          <div v-if="activeSubTab === 'payments'" class="space-y-3">
            <div class="flex items-center justify-between">
              <div class="text-[11px] text-gray-500">
                Total {{ paidLabel }}: <strong class="text-teal-600">{{ formatCurrency(detail.summary.totalPaid) }}</strong> •
                Agreement Balance: <strong class="text-amber-700 dark:text-amber-400">{{ formatCurrency(detail.summary.agreementBalance) }}</strong>
              </div>
              <UButton @click="openNewPayment()" icon="i-lucide-plus" size="xs" color="primary" class="font-bold cursor-pointer">
                Update Payment
              </UButton>
            </div>

            <!-- Payment Form -->
            <div v-if="showPayForm" class="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 space-y-3">
              <div class="font-bold text-gray-800 dark:text-gray-200">{{ payForm.id ? 'Edit Payment' : `Record ${paidLabel}` }}</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Payment Date*</label>
                  <UInput v-model="payForm.paymentDate" type="date" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Amount (INR)*</label>
                  <UInput v-model.number="payForm.amount" type="number" min="0.01" step="0.01" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Linked RA Bill (Optional)</label>
                  <USelect v-model="payForm.runningBillId" :items="billSelectItems" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Mode</label>
                  <USelect
                    v-model="payForm.paymentMode"
                    :items="paymentModeOptions"
                    size="xs"
                    class="w-full"
                  />
                </div>
              </div>
              <div v-if="projectedOverPayWarning" class="p-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 text-[11px] flex items-center gap-1.5">
                <UIcon name="i-lucide-alert-triangle" class="w-3.5 h-3.5 shrink-0" />
                <span>{{ projectedOverPayWarning }}</span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">UTR / Cheque / Ref No</label>
                  <UInput v-model="payForm.referenceNo" placeholder="e.g. UTR123456" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Remarks</label>
                  <UInput v-model="payForm.remarks" placeholder="Part payment / advance note" size="xs" class="w-full" />
                </div>
                <div>
                  <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Advice / Receipt (Max 10 MB)</label>
                  <input
                    :key="payFileKey"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                    @change="(e) => onPickFile(e, 'pay')"
                    class="text-[11px] text-gray-500 w-full file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-bold file:bg-teal-50 file:text-teal-700 cursor-pointer"
                  />
                </div>
              </div>
              <div class="flex justify-end gap-2">
                <UButton @click="showPayForm = false" size="xs" color="neutral" variant="ghost" class="cursor-pointer">Cancel</UButton>
                <UButton @click="submitPayment" :loading="submitting" size="xs" color="primary" class="font-bold cursor-pointer">
                  {{ payForm.id ? 'Save Payment' : 'Save Payment' }}
                </UButton>
              </div>
            </div>

            <!-- Payments List -->
            <div class="border border-gray-100 dark:border-gray-800 rounded-xl overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="bg-gray-50 dark:bg-gray-800/80 text-[10px] font-bold text-gray-400 uppercase border-b border-gray-100 dark:border-gray-800">
                    <th class="px-3 py-2">Date</th>
                    <th class="px-3 py-2">Against Bill</th>
                    <th class="px-3 py-2">Mode</th>
                    <th class="px-3 py-2">Reference</th>
                    <th class="px-3 py-2 text-right">Amount</th>
                    <th class="px-3 py-2">Remarks</th>
                    <th class="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
                  <tr v-for="p in detail.payments" :key="p.id" class="hover:bg-gray-50/50 dark:hover:bg-gray-800/30">
                    <td class="px-3 py-2 text-gray-600 dark:text-gray-300">{{ formatDate(p.payment_date) }}</td>
                    <td class="px-3 py-2">
                      <UBadge size="xs" :color="p.running_bill_no ? 'info' : 'neutral'" variant="subtle" class="font-mono">
                        {{ p.running_bill_no || 'On Account / Advance' }}
                      </UBadge>
                    </td>
                    <td class="px-3 py-2 text-gray-500">{{ p.payment_mode }}</td>
                    <td class="px-3 py-2 font-mono text-[11px] text-gray-500">{{ p.reference_no || '—' }}</td>
                    <td class="px-3 py-2 text-right font-mono font-bold text-teal-700 dark:text-teal-400">{{ formatCurrency(p.amount) }}</td>
                    <td class="px-3 py-2 text-gray-600 dark:text-gray-300 max-w-[180px] truncate">{{ p.remarks || '—' }}</td>
                    <td class="px-3 py-2 text-right">
                      <div class="flex items-center justify-end gap-1">
                        <a v-if="p.file_url" :href="p.file_url" target="_blank" rel="noopener noreferrer" class="p-1 text-teal-600 hover:bg-teal-50 rounded" title="View Attachment">
                          <UIcon name="i-lucide-paperclip" class="w-3.5 h-3.5" />
                        </a>
                        <UButton @click="editPayment(p)" icon="i-lucide-pencil" size="xs" color="neutral" variant="ghost" class="cursor-pointer" />
                        <UButton @click="removePayment(p.id)" icon="i-lucide-trash-2" size="xs" color="error" variant="ghost" class="cursor-pointer" />
                      </div>
                    </td>
                  </tr>
                  <tr v-if="detail.payments.length === 0">
                    <td colspan="7" class="px-3 py-6 text-center text-gray-400">No payments recorded yet.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- TAB 4: ATTACHMENTS -->
          <div v-if="activeSubTab === 'files'" class="space-y-3">
            <div class="p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 flex flex-col sm:flex-row sm:items-end gap-3">
              <div class="flex-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">Attachment Label</label>
                <UInput v-model="attLabel" placeholder="e.g. Signed BOQ, Site Extension Letter" size="xs" class="w-full" />
              </div>
              <div class="flex-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase block mb-1">File (Max 10 MB)</label>
                <input
                  :key="attFileKey"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                  @change="(e) => onPickFile(e, 'att')"
                  class="text-[11px] text-gray-500 w-full file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[10px] file:font-bold file:bg-teal-50 file:text-teal-700 cursor-pointer"
                />
              </div>
              <UButton @click="submitAttachment" :loading="submitting" :disabled="!attFile" icon="i-lucide-upload" size="xs" color="primary" class="font-bold cursor-pointer">
                Upload File
              </UButton>
            </div>

            <div class="space-y-2">
              <div
                v-if="detail.document.file_url"
                class="p-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/20 flex items-center justify-between gap-3"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <UIcon name="i-lucide-file-check" class="w-4 h-4 text-teal-600 shrink-0" />
                  <div class="min-w-0">
                    <div class="font-bold text-gray-900 dark:text-gray-100 truncate">Primary Work Order / Document Copy</div>
                    <div class="text-[10px] text-gray-500 truncate">{{ detail.document.file_name || 'Attached file' }}</div>
                  </div>
                </div>
                <a
                  :href="detail.document.file_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="px-2.5 py-1 rounded bg-teal-600 text-white text-[11px] font-bold hover:bg-teal-500 transition shrink-0"
                >
                  Open
                </a>
              </div>

              <div
                v-for="att in detail.attachments"
                :key="att.id"
                class="p-3 rounded-xl border border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <UIcon name="i-lucide-paperclip" class="w-4 h-4 text-gray-500 shrink-0" />
                  <div class="min-w-0">
                    <div class="font-bold text-gray-800 dark:text-gray-200 truncate">{{ att.label }}</div>
                    <div class="text-[10px] text-gray-500 truncate">
                      {{ att.file_name }}
                      <span v-if="att.file_size"> • {{ formatFileSize(att.file_size) }}</span>
                    </div>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <a
                    v-if="att.file_url"
                    :href="att.file_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="px-2.5 py-1 rounded bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 text-[11px] font-bold hover:bg-gray-200 transition"
                  >
                    Open
                  </a>
                  <UButton @click="removeAttachment(att.id)" icon="i-lucide-trash-2" size="xs" color="error" variant="ghost" class="cursor-pointer" />
                </div>
              </div>

              <div v-if="!detail.document.file_url && detail.attachments.length === 0" class="py-6 text-center text-gray-400">
                No files uploaded yet.
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useToast } from '#imports'
import { useConfirm } from '../../composables/useConfirm'
import {
  useDocuments,
  type DocumentDetailBundle,
  type DocumentItem,
  type DocumentPayment,
  type DocumentRunningBill,
  type DocumentVariation,
} from '../../composables/useDocuments'
import { MAX_DOCUMENT_FILE_SIZE_BYTES, validateAttachmentMeta } from '../../../shared/utils/documents-calc'

const props = defineProps<{
  open: boolean
  detail: DocumentDetailBundle | null
  loading: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void
  (e: 'updated', detail: DocumentDetailBundle): void
  (e: 'edit-header', doc: DocumentItem): void
}>()

const toast = useToast()
const { confirm } = useConfirm()
const {
  addVariation,
  updateVariation,
  deleteVariation,
  addRunningBill,
  updateRunningBill,
  deleteRunningBill,
  addPayment,
  updatePayment,
  deletePayment,
  addAttachment,
  deleteAttachment,
} = useDocuments()

const activeSubTab = ref<'variations' | 'bills' | 'payments' | 'files'>('variations')
const submitting = ref(false)

// File states
const varFile = ref<File | null>(null)
const billFile = ref<File | null>(null)
const payFile = ref<File | null>(null)
const attFile = ref<File | null>(null)
const varFileKey = ref(0)
const billFileKey = ref(0)
const payFileKey = ref(0)
const attFileKey = ref(0)
const attLabel = ref('')

// Variation form
const showVarForm = ref(false)
const varForm = ref({
  id: '',
  variationNo: '',
  variationDate: new Date().toISOString().slice(0, 10),
  variationType: 'ADDITION' as 'ADDITION' | 'DEDUCTION',
  amount: 0,
  extendedExpiryDate: '',
  remarks: '',
})

// Running Bill form
const showBillForm = ref(false)
const billForm = ref({
  id: '',
  billNo: '',
  billDate: new Date().toISOString().slice(0, 10),
  billAmount: 0,
  remarks: '',
})

// Payment form
const showPayForm = ref(false)
const payForm = ref({
  id: '',
  runningBillId: '__NONE__',
  paymentDate: new Date().toISOString().slice(0, 10),
  amount: 0,
  paymentMode: 'Bank / NEFT',
  referenceNo: '',
  remarks: '',
})

const paymentModeOptions = [
  { label: 'Bank / NEFT / RTGS', value: 'Bank / NEFT' },
  { label: 'UPI', value: 'UPI' },
  { label: 'Cheque', value: 'Cheque' },
  { label: 'Cash', value: 'Cash' },
  { label: 'Other', value: 'Other' },
]

watch(() => props.open, (isOpen) => {
  if (isOpen) {
    showVarForm.value = false
    showBillForm.value = false
    showPayForm.value = false
    activeSubTab.value = props.detail?.document.doc_category === 'COMPLIANCE' ? 'files' : 'variations'
  }
})

const categoryLabel = computed(() => {
  const cat = props.detail?.document.doc_category
  if (cat === 'SUBCONTRACT_WO') return 'Subcontractor Work Order'
  if (cat === 'COMPLIANCE') return 'Compliance Document'
  return 'Client Work Order'
})

const paidLabel = computed(() => {
  return props.detail?.document.doc_category === 'SUBCONTRACT_WO' ? 'Payment Paid' : 'Payment Received'
})

const billSelectItems = computed(() => {
  const items = [{ label: 'On Account / Advance (No specific bill)', value: '__NONE__' }]
  for (const b of props.detail?.runningBills || []) {
    items.push({
      label: `${b.bill_no} (Bal: ${formatCurrency(b.balance_amount)})`,
      value: b.id,
    })
  }
  return items
})

// Soft UI warning while typing a Running Bill
const projectedOverBillWarning = computed(() => {
  if (!props.detail) return ''
  const existingOther = props.detail.runningBills
    .filter((b) => b.id !== billForm.value.id)
    .reduce((s, b) => s + Number(b.bill_amount || 0), 0)
  const nextTotal = existingOther + (Number(billForm.value.billAmount) || 0)
  if (nextTotal > props.detail.summary.finalAgreementAmount + 0.01) {
    return `Warning: Total Running Bills (${formatCurrency(nextTotal)}) will exceed Final Agreement Amount (${formatCurrency(props.detail.summary.finalAgreementAmount)}).`
  }
  return ''
})

// Soft UI warning while typing a Payment
const projectedOverPayWarning = computed(() => {
  if (!props.detail) return ''
  const existingOther = props.detail.payments
    .filter((p) => p.id !== payForm.value.id)
    .reduce((s, p) => s + Number(p.amount || 0), 0)
  const nextPaid = existingOther + (Number(payForm.value.amount) || 0)
  if (nextPaid > props.detail.summary.finalAgreementAmount + 0.01) {
    return `Warning: Total payments (${formatCurrency(nextPaid)}) will exceed Final Agreement Amount (${formatCurrency(props.detail.summary.finalAgreementAmount)}).`
  }
  if (props.detail.summary.totalBilled > 0 && nextPaid > props.detail.summary.totalBilled + 0.01) {
    return `Warning: Total payments (${formatCurrency(nextPaid)}) will exceed Total Running Bills (${formatCurrency(props.detail.summary.totalBilled)}).`
  }
  return ''
})

const onPickFile = (event: Event, target: 'var' | 'bill' | 'pay' | 'att') => {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0) || null
  if (!file) return
  const check = validateAttachmentMeta({
    fileName: file.name,
    fileType: file.type,
    fileSize: file.size,
    maxBytes: MAX_DOCUMENT_FILE_SIZE_BYTES,
  })
  if (!check.ok) {
    toast.add({ title: 'File Rejected', description: check.error, color: 'error' })
    if (target === 'var') { varFile.value = null; varFileKey.value++ }
    if (target === 'bill') { billFile.value = null; billFileKey.value++ }
    if (target === 'pay') { payFile.value = null; payFileKey.value++ }
    if (target === 'att') { attFile.value = null; attFileKey.value++ }
    return
  }
  if (target === 'var') varFile.value = file
  if (target === 'bill') billFile.value = file
  if (target === 'pay') payFile.value = file
  if (target === 'att') attFile.value = file
}

// Variation Handlers
const openNewVariation = () => {
  const nextNum = (props.detail?.variations.length || 0) + 1
  varForm.value = {
    id: '',
    variationNo: `VO-${String(nextNum).padStart(2, '0')}`,
    variationDate: new Date().toISOString().slice(0, 10),
    variationType: 'ADDITION',
    amount: 0,
    extendedExpiryDate: '',
    remarks: '',
  }
  varFile.value = null
  varFileKey.value++
  showVarForm.value = true
}

const editVariation = (v: DocumentVariation) => {
  varForm.value = {
    id: v.id,
    variationNo: v.variation_no,
    variationDate: v.variation_date || new Date().toISOString().slice(0, 10),
    variationType: v.variation_type,
    amount: v.amount,
    extendedExpiryDate: v.extended_expiry_date || '',
    remarks: v.remarks || '',
  }
  varFile.value = null
  varFileKey.value++
  showVarForm.value = true
}

const submitVariation = async () => {
  if (!props.detail) return
  if (!varForm.value.variationNo || !varForm.value.variationDate) {
    toast.add({ title: 'Missing Fields', description: 'Variation number and date are required.', color: 'warning' })
    return
  }
  submitting.value = true
  try {
    const payload = {
      variationNo: varForm.value.variationNo,
      variationDate: varForm.value.variationDate,
      variationType: varForm.value.variationType,
      amount: varForm.value.amount,
      extendedExpiryDate: varForm.value.extendedExpiryDate || null,
      remarks: varForm.value.remarks,
    }
    const res = varForm.value.id
      ? await updateVariation(props.detail.document.id, varForm.value.id, payload, varFile.value)
      : await addVariation(props.detail.document.id, payload, varFile.value)
    if (res.success) {
      toast.add({ title: 'Variation Saved', color: 'success' })
      showVarForm.value = false
      emit('updated', res.data)
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    submitting.value = false
  }
}

const removeVariation = async (varId: string) => {
  if (!props.detail) return
  const ok = await confirm({
    title: 'Delete Variation',
    message: 'Remove this variation order from the calculation?',
    variant: 'danger',
    confirmLabel: 'Delete',
  })
  if (!ok) return
  try {
    const res = await deleteVariation(props.detail.document.id, varId)
    if (res.success) {
      toast.add({ title: 'Variation Deleted', color: 'success' })
      emit('updated', res.data)
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

// Running Bill Handlers
const openNewBill = () => {
  const nextNum = (props.detail?.runningBills.length || 0) + 1
  billForm.value = {
    id: '',
    billNo: `RA-${String(nextNum).padStart(2, '0')}`,
    billDate: new Date().toISOString().slice(0, 10),
    billAmount: 0,
    remarks: '',
  }
  billFile.value = null
  billFileKey.value++
  showBillForm.value = true
}

const editBill = (b: DocumentRunningBill) => {
  billForm.value = {
    id: b.id,
    billNo: b.bill_no,
    billDate: b.bill_date || new Date().toISOString().slice(0, 10),
    billAmount: b.bill_amount,
    remarks: b.remarks || '',
  }
  billFile.value = null
  billFileKey.value++
  showBillForm.value = true
}

const submitBill = async () => {
  if (!props.detail) return
  if (!billForm.value.billNo || !billForm.value.billDate) {
    toast.add({ title: 'Missing Fields', description: 'Bill number and date are required.', color: 'warning' })
    return
  }
  submitting.value = true
  try {
    const payload = {
      billNo: billForm.value.billNo,
      billDate: billForm.value.billDate,
      billAmount: billForm.value.billAmount,
      remarks: billForm.value.remarks,
    }
    const res = billForm.value.id
      ? await updateRunningBill(props.detail.document.id, billForm.value.id, payload, billFile.value)
      : await addRunningBill(props.detail.document.id, payload, billFile.value)
    if (res.success) {
      toast.add({ title: 'Running Bill Saved', color: 'success' })
      showBillForm.value = false
      emit('updated', res.data)
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    submitting.value = false
  }
}

const removeBill = async (billId: string) => {
  if (!props.detail) return
  const ok = await confirm({
    title: 'Delete Running Bill',
    message: 'Delete this RA bill? Linked payments will remain as general payments against the Work Order.',
    variant: 'danger',
    confirmLabel: 'Delete',
  })
  if (!ok) return
  try {
    const res = await deleteRunningBill(props.detail.document.id, billId)
    if (res.success) {
      toast.add({ title: 'Running Bill Deleted', color: 'success' })
      emit('updated', res.data)
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

// Payment Handlers
const openNewPayment = (bill?: DocumentRunningBill) => {
  payForm.value = {
    id: '',
    runningBillId: bill ? bill.id : '__NONE__',
    paymentDate: new Date().toISOString().slice(0, 10),
    amount: bill ? Math.max(0, bill.balance_amount) : Math.max(0, props.detail?.summary.agreementBalance || 0),
    paymentMode: 'Bank / NEFT',
    referenceNo: '',
    remarks: '',
  }
  payFile.value = null
  payFileKey.value++
  showPayForm.value = true
}

const quickPayForBill = (bill: DocumentRunningBill) => {
  activeSubTab.value = 'payments'
  openNewPayment(bill)
}

const editPayment = (p: DocumentPayment) => {
  payForm.value = {
    id: p.id,
    runningBillId: p.running_bill_id || '__NONE__',
    paymentDate: p.payment_date || new Date().toISOString().slice(0, 10),
    amount: p.amount,
    paymentMode: p.payment_mode || 'Bank / NEFT',
    referenceNo: p.reference_no || '',
    remarks: p.remarks || '',
  }
  payFile.value = null
  payFileKey.value++
  showPayForm.value = true
}

const submitPayment = async () => {
  if (!props.detail) return
  if (!payForm.value.paymentDate || !payForm.value.amount || payForm.value.amount <= 0) {
    toast.add({ title: 'Invalid Payment', description: 'Valid payment date and positive amount are required.', color: 'warning' })
    return
  }
  submitting.value = true
  try {
    const payload = {
      runningBillId: payForm.value.runningBillId === '__NONE__' ? null : payForm.value.runningBillId,
      paymentDate: payForm.value.paymentDate,
      amount: payForm.value.amount,
      paymentMode: payForm.value.paymentMode,
      referenceNo: payForm.value.referenceNo,
      remarks: payForm.value.remarks,
    }
    const res = payForm.value.id
      ? await updatePayment(props.detail.document.id, payForm.value.id, payload, payFile.value)
      : await addPayment(props.detail.document.id, payload, payFile.value)
    if (res.success) {
      toast.add({ title: 'Payment Saved', color: 'success' })
      showPayForm.value = false
      emit('updated', res.data)
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    submitting.value = false
  }
}

const removePayment = async (paymentId: string) => {
  if (!props.detail) return
  const ok = await confirm({
    title: 'Delete Payment',
    message: 'Delete this payment entry? Balances will recalculate automatically.',
    variant: 'danger',
    confirmLabel: 'Delete',
  })
  if (!ok) return
  try {
    const res = await deletePayment(props.detail.document.id, paymentId)
    if (res.success) {
      toast.add({ title: 'Payment Deleted', color: 'success' })
      emit('updated', res.data)
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

// Attachment Handlers
const submitAttachment = async () => {
  if (!props.detail || !attFile.value) return
  submitting.value = true
  try {
    const res = await addAttachment(props.detail.document.id, attLabel.value || attFile.value.name, attFile.value)
    if (res.success) {
      toast.add({ title: 'File Uploaded', color: 'success' })
      attLabel.value = ''
      attFile.value = null
      attFileKey.value++
      emit('updated', res.data)
    }
  } catch (err: any) {
    toast.add({ title: 'Upload Failed', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    submitting.value = false
  }
}

const removeAttachment = async (attId: string) => {
  if (!props.detail) return
  const ok = await confirm({
    title: 'Delete Attachment',
    message: 'Remove this attachment from the document?',
    variant: 'danger',
    confirmLabel: 'Delete',
  })
  if (!ok) return
  try {
    const res = await deleteAttachment(props.detail.document.id, attId)
    if (res.success) {
      toast.add({ title: 'Attachment Deleted', color: 'success' })
      emit('updated', res.data)
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

const formatCurrency = (val: number | string) => {
  const num = parseFloat(String(val)) || 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num)
}

const formatDate = (dateStr: string | null | undefined) => {
  if (!dateStr) return '—'
  const firstPart = dateStr.split('T')[0]
  if (!firstPart) return dateStr
  const parts = firstPart.split('-')
  if (parts.length < 3) return dateStr
  const [year, month, day] = parts
  if (!year || !month || !day) return dateStr
  const dateObj = new Date(parseInt(year), parseInt(month) - 1, parseInt(day))
  return dateObj.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })
}

const formatFileSize = (bytes: number) => {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}
</script>
