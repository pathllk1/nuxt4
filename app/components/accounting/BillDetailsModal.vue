<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/40 backdrop-blur-xs"
      @click.self="close"
    >
      <div
        class="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] overflow-hidden border border-slate-200 flex flex-col"
        role="dialog"
        aria-modal="true"
      >
        <!-- Crisp Light Header -->
        <header class="bg-gradient-to-r from-slate-50 via-indigo-50/75 to-sky-50/80 px-6 py-4 border-b border-indigo-100 flex flex-wrap justify-between items-center gap-3 shrink-0">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 border border-indigo-200/80 flex items-center justify-center shrink-0">
              <UIcon name="i-heroicons-document-text" class="w-5 h-5" />
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="text-base font-black uppercase tracking-tight text-slate-900 leading-none">
                  {{ bill ? getBillDocLabel(bill.btype) : 'Transaction Details' }}
                </h2>
                <button
                  v-if="bill?.bno"
                  type="button"
                  @click="copyText(bill.bno, 'Bill number')"
                  title="Copy Bill Number"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-indigo-800 font-mono font-black text-xs hover:bg-indigo-50 transition-colors cursor-pointer"
                >
                  <span>#{{ bill.bno }}</span>
                  <UIcon name="i-heroicons-clipboard-document" class="w-3.5 h-3.5 text-indigo-500" />
                </button>
                <span
                  v-if="bill?.btype"
                  :class="getTypeBadgeClass(bill.btype)"
                  class="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider"
                >
                  {{ bill.btype }}
                </span>
                <span
                  v-if="bill?.status"
                  :class="getStatusBadgeClass(bill.status)"
                  class="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider"
                >
                  {{ bill.status }}
                </span>
                <button
                  v-if="bill?.refBillId"
                  type="button"
                  @click="$emit('view-bill', bill.refBillId)"
                  class="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  Ref Original Bill →
                </button>
              </div>
              <div class="flex items-center gap-3 flex-wrap mt-1 text-[11px] font-semibold text-slate-600">
                <span v-if="bill?.bdate" class="inline-flex items-center gap-1">
                  <UIcon name="i-heroicons-calendar" class="w-3.5 h-3.5 text-slate-400" />
                  Date: <strong class="text-slate-800">{{ formatDate(bill.bdate) }}</strong>
                </span>
                <span v-if="bill?.invoiceMode" class="inline-flex items-center gap-1 text-slate-500">
                  • Mode: <span class="uppercase font-bold text-slate-700">{{ bill.invoiceMode }}</span>
                </span>
                <span
                  v-if="bill?.lastEmailedAt"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold"
                  :title="bill.lastEmailedTo ? `Last sent to ${bill.lastEmailedTo}` : 'Emailed'"
                >
                  <UIcon name="i-heroicons-check-circle" class="w-3.5 h-3.5" />
                  Emailed {{ formatDate(bill.lastEmailedAt) }}<template v-if="(bill.emailCount || 0) > 1"> ({{ bill.emailCount }}×)</template>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            @click="close"
            class="w-9 h-9 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <UIcon name="i-heroicons-x-mark" class="h-5 w-5" />
          </button>
        </header>

        <!-- Body -->
        <div class="overflow-y-auto p-5 flex-1 space-y-4 bg-slate-50/50">
          <!-- Loading -->
          <div v-if="loading" class="flex flex-col items-center justify-center py-14 space-y-3">
            <UIcon name="i-heroicons-arrow-path" class="w-9 h-9 text-indigo-500 animate-spin" />
            <span class="text-xs font-black uppercase tracking-widest text-slate-400">Loading transaction details...</span>
          </div>

          <template v-else-if="bill">
            <!-- Cancelled Banner -->
            <div
              v-if="bill.status === 'CANCELLED'"
              class="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-xs text-rose-800"
            >
              <UIcon name="i-heroicons-exclamation-circle" class="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div class="min-w-0">
                <p class="font-black uppercase tracking-wider text-[11px]">Transaction Cancelled</p>
                <p class="font-medium mt-0.5">
                  Reason: <strong>{{ bill.cancellationReason || 'Not specified' }}</strong>
                  <span v-if="bill.cancelledAt" class="text-rose-600 ml-2">({{ formatDate(bill.cancelledAt) }})</span>
                </p>
              </div>
            </div>

            <!-- Party & Dispatch Information Grid -->
            <div :class="hasDistinctConsignee ? 'grid grid-cols-1 lg:grid-cols-2 gap-4' : ''">
              <!-- Bill To / Party Card -->
              <div class="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                <div class="bg-slate-50/80 px-5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <UIcon name="i-heroicons-building-office-2" class="w-4 h-4 text-indigo-600" />
                    <h3 class="text-[11px] font-black text-slate-800 uppercase tracking-wider">Party Information</h3>
                  </div>
                  <span class="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-100 text-[10px] font-black text-indigo-700 uppercase tracking-wider">
                    {{ bill.btype === 'PURCHASE' ? 'Supplier' : 'Customer' }}
                  </span>
                </div>

                <div class="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
                  <div class="sm:col-span-2 lg:col-span-2">
                    <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Name</span>
                    <p class="text-sm font-black text-slate-900 mt-0.5 leading-snug">{{ bill.partyName }}</p>
                  </div>

                  <div>
                    <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">GSTIN</span>
                    <button
                      v-if="bill.partyGstin && bill.partyGstin !== 'UNREGISTERED'"
                      type="button"
                      @click="copyText(bill.partyGstin, 'GSTIN')"
                      title="Copy GSTIN"
                      class="mt-0.5 inline-flex items-center gap-1 font-mono font-bold text-slate-800 hover:text-indigo-700 cursor-pointer"
                    >
                      <span>{{ bill.partyGstin }}</span>
                      <UIcon name="i-heroicons-clipboard-document" class="w-3 h-3 text-slate-400" />
                    </button>
                    <p v-else class="font-mono font-semibold text-slate-500 mt-0.5">UNREGISTERED</p>
                  </div>

                  <div>
                    <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Email ID</span>
                    <p
                      class="font-bold mt-0.5 truncate"
                      :class="partyEmail ? 'text-slate-800' : 'text-slate-400 font-medium'"
                      :title="partyEmail || 'No valid email registered'"
                    >
                      {{ partyEmail || 'No email registered' }}
                    </p>
                  </div>

                  <div class="sm:col-span-2 lg:col-span-3">
                    <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Billing Address</span>
                    <p class="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      {{ bill.partyAddress || '—' }}<template v-if="bill.partyState">, {{ bill.partyState }}</template><template v-if="bill.partyPin"> - {{ bill.partyPin }}</template>
                    </p>
                  </div>

                  <div v-if="partyPhone || bill.lastEmailedAt">
                    <template v-if="partyPhone">
                      <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Contact</span>
                      <p class="font-mono font-bold text-slate-700 mt-0.5">{{ partyPhone }}</p>
                    </template>
                    <template v-else-if="bill.lastEmailedAt">
                      <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Last Emailed</span>
                      <p class="font-bold text-emerald-700 mt-0.5 truncate" :title="bill.lastEmailedTo || ''">
                        {{ formatDate(bill.lastEmailedAt) }}
                      </p>
                    </template>
                  </div>
                </div>
              </div>

              <!-- Optional Consignee / Ship To Card -->
              <div v-if="hasDistinctConsignee" class="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                <div class="bg-slate-50/80 px-5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <UIcon name="i-heroicons-truck" class="w-4 h-4 text-sky-600" />
                    <h3 class="text-[11px] font-black text-slate-800 uppercase tracking-wider">Consignee / Ship To</h3>
                  </div>
                  <span class="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-100 text-[10px] font-black text-sky-700 uppercase tracking-wider">
                    Delivery
                  </span>
                </div>
                <div class="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Consignee Name</span>
                    <p class="text-sm font-black text-slate-900 mt-0.5">{{ bill.consigneeName || bill.partyName }}</p>
                  </div>
                  <div>
                    <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Consignee GSTIN</span>
                    <p class="font-mono font-bold text-slate-700 mt-0.5">{{ bill.consigneeGstin || '—' }}</p>
                  </div>
                  <div class="sm:col-span-2">
                    <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Shipping Address</span>
                    <p class="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      {{ bill.consigneeAddress || '—' }}<template v-if="bill.consigneeState">, {{ bill.consigneeState }}</template><template v-if="bill.consigneePin"> - {{ bill.consigneePin }}</template>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <!-- Compact Dispatch / Reference Metadata Strip -->
            <div
              v-if="metaBadges.length > 0"
              class="bg-white rounded-xl border border-slate-200/90 px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs"
            >
              <div v-for="badge in metaBadges" :key="badge.label" class="flex items-center gap-1.5">
                <span class="text-[9px] font-black uppercase tracking-wider text-slate-400">{{ badge.label }}:</span>
                <span class="font-bold text-slate-800 font-mono text-[11px]">{{ badge.value }}</span>
              </div>
            </div>

            <!-- Line Items Table -->
            <div class="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <div class="bg-slate-50/80 px-5 py-2.5 border-b border-slate-100 flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <UIcon name="i-heroicons-list-bullet" class="w-4 h-4 text-indigo-600" />
                  <h3 class="text-[11px] font-black text-slate-800 uppercase tracking-wider">Line Items</h3>
                </div>
                <span class="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                  {{ bill.items?.length || 0 }} {{ (bill.items?.length || 0) === 1 ? 'Item' : 'Items' }}
                </span>
              </div>

              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="bg-slate-50/60 text-[10px] font-black text-slate-500 uppercase tracking-wider border-b border-slate-200/80">
                      <th class="px-4 py-2.5 w-10 text-center">#</th>
                      <th class="px-4 py-2.5">Description</th>
                      <th class="px-4 py-2.5">Batch</th>
                      <th class="px-4 py-2.5 text-right">Qty</th>
                      <th class="px-4 py-2.5 text-right">Rate</th>
                      <th class="px-4 py-2.5 text-right">Disc %</th>
                      <th class="px-4 py-2.5 text-right">GST %</th>
                      <th class="px-5 py-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs">
                    <tr v-for="(item, idx) in bill.items" :key="idx" class="hover:bg-indigo-50/25 transition-colors">
                      <td class="px-4 py-3 text-center text-[11px] font-bold text-slate-400 font-mono">
                        {{ Number(idx) + 1 }}
                      </td>
                      <td class="px-4 py-3">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span class="font-bold text-slate-900">{{ item.item }}</span>
                          <span
                            v-if="item.itemType === 'SERVICE'"
                            class="text-[9px] bg-sky-50 border border-sky-200 text-sky-700 px-1.5 py-0.2 rounded font-black uppercase"
                          >
                            Service
                          </span>
                        </div>
                        <div v-if="item.hsn || item.narration || item.ledgerAccountHead" class="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-[10px] text-slate-500">
                          <span v-if="item.hsn" class="font-mono font-semibold">HSN/SAC: {{ item.hsn }}</span>
                          <span v-if="item.ledgerAccountHead">{{ item.ledgerAccountHead }}</span>
                          <span v-if="item.narration" class="italic">{{ item.narration }}</span>
                        </div>
                      </td>
                      <td class="px-4 py-3 text-slate-600 font-mono text-[11px]">{{ item.batch || '—' }}</td>
                      <td class="px-4 py-3 text-right font-bold text-slate-800 font-mono tabular-nums whitespace-nowrap">
                        {{ Number(item.qty || 0).toLocaleString('en-IN') }}
                        <span class="text-[10px] text-slate-400 font-sans ml-0.5 uppercase">{{ item.uom || 'NOS' }}</span>
                      </td>
                      <td class="px-4 py-3 text-right text-slate-700 font-mono tabular-nums whitespace-nowrap">
                        {{ formatRate(item.rate) }}
                      </td>
                      <td class="px-4 py-3 text-right text-slate-600 font-mono tabular-nums">
                        {{ item.disc ? `${item.disc}%` : '—' }}
                      </td>
                      <td class="px-4 py-3 text-right text-slate-700 font-mono tabular-nums">
                        {{ item.grate || item.gstRate || 0 }}%
                      </td>
                      <td class="px-5 py-3 text-right font-black text-slate-900 font-mono tabular-nums whitespace-nowrap">
                        {{ formatAmount(item.total) }}
                      </td>
                    </tr>
                    <tr v-if="!bill.items || bill.items.length === 0">
                      <td colspan="8" class="px-6 py-8 text-center text-slate-400 font-medium">No items attached to this transaction</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <!-- Other Charges -->
            <div v-if="bill.otherCharges && bill.otherCharges.length > 0" class="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <div class="bg-slate-50/80 px-5 py-2.5 border-b border-slate-100">
                <h3 class="text-[11px] font-black text-slate-800 uppercase tracking-wider">Other Charges</h3>
              </div>
              <div class="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <div
                  v-for="(charge, index) in bill.otherCharges"
                  :key="index"
                  class="flex justify-between items-center px-3.5 py-2.5 bg-slate-50 border border-slate-200/80 rounded-xl"
                >
                  <div>
                    <p class="text-xs font-bold text-slate-800">{{ charge.name || charge.type }}</p>
                    <div class="flex items-center gap-2 mt-0.5">
                      <span class="text-[9px] font-bold text-slate-500 uppercase tracking-wider">GST: {{ charge.grate || charge.gstRate || 0 }}%</span>
                      <span v-if="charge.hsnSac" class="text-[9px] font-bold text-slate-500 uppercase tracking-wider border-l border-slate-200 pl-2">HSN/SAC: {{ charge.hsnSac }}</span>
                    </div>
                  </div>
                  <span class="text-xs font-black text-slate-900 font-mono tabular-nums">{{ formatAmount(charge.amount) }}</span>
                </div>
              </div>
            </div>

            <!-- Financial Summary Row -->
            <div class="grid grid-cols-1 md:grid-cols-12 gap-4">
              <!-- Tax Breakdown + Optional Narration -->
              <div class="md:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 space-y-3">
                <div class="flex items-center justify-between">
                  <h3 class="text-[11px] font-black text-slate-800 uppercase tracking-wider">Tax Breakdown</h3>
                  <span class="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {{ (bill.igst || 0) > 0 ? 'Inter-State Supply' : 'Intra-State Supply' }}
                  </span>
                </div>
                <div class="grid grid-cols-3 gap-2.5" :class="{ 'sm:grid-cols-4': (bill.cess || 0) > 0 }">
                  <div class="bg-sky-50/70 border border-sky-200/80 rounded-xl px-3 py-2.5 text-center">
                    <span class="text-[9px] font-black text-sky-700 uppercase tracking-widest block">CGST</span>
                    <p class="text-sm font-black text-slate-900 font-mono tabular-nums mt-0.5">{{ formatAmount(bill.cgst) }}</p>
                  </div>
                  <div class="bg-indigo-50/70 border border-indigo-200/80 rounded-xl px-3 py-2.5 text-center">
                    <span class="text-[9px] font-black text-indigo-700 uppercase tracking-widest block">SGST</span>
                    <p class="text-sm font-black text-slate-900 font-mono tabular-nums mt-0.5">{{ formatAmount(bill.sgst) }}</p>
                  </div>
                  <div class="bg-violet-50/70 border border-violet-200/80 rounded-xl px-3 py-2.5 text-center">
                    <span class="text-[9px] font-black text-violet-700 uppercase tracking-widest block">IGST</span>
                    <p class="text-sm font-black text-slate-900 font-mono tabular-nums mt-0.5">{{ formatAmount(bill.igst) }}</p>
                  </div>
                  <div v-if="(bill.cess || 0) > 0" class="bg-amber-50/70 border border-amber-200/80 rounded-xl px-3 py-2.5 text-center">
                    <span class="text-[9px] font-black text-amber-700 uppercase tracking-widest block">CESS</span>
                    <p class="text-sm font-black text-slate-900 font-mono tabular-nums mt-0.5">{{ formatAmount(bill.cess) }}</p>
                  </div>
                </div>
                <div v-if="bill.narration" class="pt-2 border-t border-slate-100">
                  <span class="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Narration / Remarks</span>
                  <p class="text-xs text-slate-700 mt-0.5 leading-relaxed">{{ bill.narration }}</p>
                </div>
              </div>

              <!-- Financial Totals Card -->
              <div class="md:col-span-5 bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 flex flex-col justify-between space-y-2.5">
                <div class="space-y-2">
                  <div class="flex justify-between items-center text-slate-600 text-xs">
                    <span class="font-bold uppercase tracking-wider text-[11px]">Taxable Amount</span>
                    <span class="font-mono font-bold text-slate-800 tabular-nums">{{ formatAmount(bill.grossTotal) }}</span>
                  </div>
                  <div class="flex justify-between items-center text-slate-600 text-xs">
                    <span class="font-bold uppercase tracking-wider text-[11px]">Tax Amount</span>
                    <span class="font-mono font-bold text-slate-800 tabular-nums">{{ formatAmount(totalTaxAmount) }}</span>
                  </div>
                  <div v-if="bill.roundOff" class="flex justify-between items-center text-slate-500 text-xs">
                    <span class="font-bold uppercase tracking-wider text-[10px]">Round Off</span>
                    <span class="font-mono font-semibold tabular-nums">{{ bill.roundOff > 0 ? '+' : '' }}{{ Number(bill.roundOff).toFixed(2) }}</span>
                  </div>
                </div>

                <div class="bg-indigo-50/80 border border-indigo-200/80 rounded-xl px-3.5 py-2.5 flex justify-between items-center">
                  <span class="text-xs font-black text-indigo-950 uppercase tracking-wider">Grand Total</span>
                  <span class="text-lg font-black text-indigo-700 font-mono tabular-nums">{{ formatAmount(bill.netTotal) }}</span>
                </div>
              </div>
            </div>

            <!-- Cancellation Section Form -->
            <div v-if="showCancelSection" class="bg-rose-50 border border-rose-200 rounded-2xl p-5 space-y-3.5">
              <div class="flex items-center gap-2 text-rose-700">
                <UIcon name="i-heroicons-exclamation-triangle" class="w-5 h-5" />
                <h4 class="text-xs font-black uppercase tracking-wider">Cancel Transaction</h4>
              </div>
              <p class="text-xs text-rose-700 font-medium leading-relaxed">
                Cancelling this transaction will reverse stock adjustments and clear active ledger postings. This action cannot be undone.
              </p>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block text-[9px] font-black text-rose-700 uppercase tracking-widest mb-1">Cancellation Reason *</label>
                  <select v-model="cancelReason" class="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl outline-none font-bold text-xs text-slate-800">
                    <option value="">Select a reason...</option>
                    <option value="CUSTOMER_REQUEST">Customer Request</option>
                    <option value="DATA_ENTRY_ERROR">Data Entry Error</option>
                    <option value="DUPLICATE_BILL">Duplicate Bill</option>
                    <option value="BILLING_ERROR">Billing Error</option>
                    <option value="OTHER">Other Reason</option>
                  </select>
                </div>
                <div>
                  <label class="block text-[9px] font-black text-rose-700 uppercase tracking-widest mb-1">Remarks</label>
                  <input
                    v-model="cancelRemarks"
                    type="text"
                    class="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl outline-none font-medium text-xs text-slate-800"
                    placeholder="Enter cancellation remarks..."
                  />
                </div>
              </div>
              <div class="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  @click="confirmCancellation"
                  :disabled="cancelling || !cancelReason"
                  class="px-4 py-2 bg-rose-600 text-white text-xs font-black uppercase tracking-wider rounded-xl hover:bg-rose-700 disabled:opacity-50 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <UIcon v-if="cancelling" name="i-heroicons-arrow-path" class="w-3.5 h-3.5 animate-spin" />
                  Confirm Cancellation
                </button>
                <button
                  type="button"
                  @click="showCancelSection = false"
                  :disabled="cancelling"
                  class="px-4 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider rounded-xl hover:bg-slate-100 transition-all cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </template>

          <div v-else class="text-center py-12 text-slate-400 font-bold uppercase text-xs tracking-widest">
            Could not load bill details
          </div>
        </div>

        <!-- Crisp Light Footer Actions -->
        <footer class="bg-white px-6 py-3.5 border-t border-slate-200 shrink-0 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-if="bill && bill.status === 'ACTIVE' && ['SALES', 'PURCHASE', 'PROFORMA', 'DELIVERY_NOTE'].includes(String(bill.btype).toUpperCase()) && !showCancelSection"
              type="button"
              @click="editBill"
              class="px-3.5 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-black uppercase tracking-wider rounded-xl hover:bg-indigo-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UIcon name="i-heroicons-pencil-square" class="w-4 h-4" />
              Edit Bill
            </button>
            <button
              v-if="bill && bill.status === 'ACTIVE' && ['PROFORMA', 'DELIVERY_NOTE'].includes(String(bill.btype).toUpperCase()) && !showCancelSection"
              type="button"
              @click="convertToSales"
              :disabled="converting"
              class="px-3.5 py-2 bg-teal-600 text-white text-xs font-black uppercase tracking-wider rounded-xl hover:bg-teal-700 disabled:opacity-50 transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UIcon v-if="converting" name="i-heroicons-arrow-path" class="w-3.5 h-3.5 animate-spin" />
              Convert to Sales
            </button>
            <button
              v-if="bill && bill.status === 'ACTIVE' && !showCancelSection"
              type="button"
              @click="showCancelSection = true"
              class="px-3.5 py-2 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-black uppercase tracking-wider rounded-xl hover:bg-rose-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UIcon name="i-heroicons-no-symbol" class="w-4 h-4" />
              Cancel Bill
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-2 md:justify-end">
            <button
              type="button"
              @click="openEmailModal"
              :disabled="loading || !canSendEmail"
              :title="sendEmailTooltip"
              class="px-4 py-2 bg-emerald-600 text-white text-xs font-black uppercase tracking-wider rounded-xl hover:bg-emerald-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:border disabled:border-slate-200 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UIcon name="i-heroicons-envelope" class="w-4 h-4" />
              <span>{{ (bill?.emailCount || 0) > 0 ? 'Resend Email' : 'Send Email' }}</span>
            </button>
            <button
              type="button"
              @click="openInPdfStudio"
              :disabled="loading || !bill"
              title="Stamp firm seal, watermark, or edit this PDF in PDF Studio"
              class="px-3.5 py-2 bg-slate-50 border border-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider rounded-xl hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UIcon name="i-lucide-pen-tool" class="w-4 h-4 text-indigo-600" />
              Stamp PDF
            </button>
            <button
              type="button"
              @click="printBill"
              :disabled="loading || !bill"
              class="px-4 py-2 bg-slate-50 border border-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider rounded-xl hover:bg-slate-100 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UIcon name="i-heroicons-printer" class="w-4 h-4 text-slate-600" />
              Print
            </button>
            <button
              type="button"
              @click="downloadPDF"
              :disabled="loading || !bill"
              class="px-4 py-2 bg-indigo-600 text-white text-xs font-black uppercase tracking-wider rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
            >
              <UIcon name="i-heroicons-arrow-down-tray" class="w-4 h-4" />
              Download PDF
            </button>
            <button
              type="button"
              @click="close"
              class="px-4 py-2 bg-slate-100 border border-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider rounded-xl hover:bg-slate-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              Close
            </button>
          </div>
        </footer>
      </div>

      <EmailDocumentModal
        v-if="bill"
        v-model="showEmailModal"
        :title="`Email ${getBillDocLabel(bill.btype)}`"
        :subtitle="`${bill.bno} • ${bill.partyName}`"
        :attachment-name="billAttachmentName"
        :default-to="partyEmail || ''"
        :lock-recipient="true"
        :default-subject="`${getBillDocLabel(bill.btype)} ${bill.bno}`"
        :default-message="`Please find attached ${getBillDocLabel(bill.btype)} #${bill.bno} dated ${formatDate(bill.bdate)} for your records.`"
        :send-handler="handleSendBillEmail"
        @sent="onBillEmailSent"
      />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '@/utils/api';
import { useConfirm } from '@/composables/useConfirm';
import { usePdfStudioHandoff } from '@/composables/usePdfStudioHandoff';
import { formatCurrency, formatDate as sharedFormatDate } from '@/utils/formatters';
import { resolveEntityEmail } from '~~/shared/utils/email-validation';
import EmailDocumentModal, { type EmailDocumentSendContext } from '@/components/accounting/EmailDocumentModal.vue';

const props = defineProps<{
  modelValue: boolean;
  billId: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'cancelled'): void;
  (e: 'view-bill', id: string): void;
}>();

const router = useRouter();
const toast = useToast();
const { confirm } = useConfirm();
const { stageFiles } = usePdfStudioHandoff();
const loading = ref(false);
const bill = ref<any>(null);
const showEmailModal = ref(false);

const partyEmail = computed(() => resolveEntityEmail(bill.value));

const partyPhone = computed(() => {
  const p = bill.value?.partyId;
  if (p && typeof p === 'object' && p.contact) return String(p.contact).trim();
  return '';
});

const hasDistinctConsignee = computed(() => {
  if (!bill.value) return false;
  const cName = String(bill.value.consigneeName || '').trim();
  const cAddr = String(bill.value.consigneeAddress || '').trim();
  if (!cName && !cAddr) return false;
  return (
    cName !== String(bill.value.partyName || '').trim() ||
    cAddr !== String(bill.value.partyAddress || '').trim()
  );
});

const metaBadges = computed(() => {
  if (!bill.value) return [] as Array<{ label: string; value: string }>;
  const badges: Array<{ label: string; value: string }> = [];
  if (bill.value.supplierBillNo) badges.push({ label: 'Supplier Bill', value: String(bill.value.supplierBillNo) });
  if (bill.value.orderNo) {
    const dt = bill.value.orderDate ? ` (${formatDate(bill.value.orderDate)})` : '';
    badges.push({ label: 'Order Ref', value: `${bill.value.orderNo}${dt}` });
  }
  if (bill.value.vehicleNo) badges.push({ label: 'Vehicle', value: String(bill.value.vehicleNo) });
  if (bill.value.dispatchThrough) badges.push({ label: 'Dispatch', value: String(bill.value.dispatchThrough) });
  if (bill.value.reverseCharge) badges.push({ label: 'RCM', value: 'Applicable' });
  if (bill.value.irn) badges.push({ label: 'IRN', value: `${String(bill.value.irn).slice(0, 14)}…` });
  return badges;
});

const totalTaxAmount = computed(() => {
  if (!bill.value) return 0;
  return (Number(bill.value.cgst) || 0) + (Number(bill.value.sgst) || 0) + (Number(bill.value.igst) || 0) + (Number(bill.value.cess) || 0);
});

const canSendEmail = computed(() => {
  return Boolean(bill.value && String(bill.value.status || '').toUpperCase() === 'ACTIVE' && partyEmail.value);
});

const sendEmailTooltip = computed(() => {
  if (!bill.value) return 'Loading bill...';
  if (String(bill.value.status || '').toUpperCase() !== 'ACTIVE') {
    return 'Only active bills can be emailed';
  }
  if (!partyEmail.value) {
    return 'Party has no valid email ID — add email in Party Master to enable';
  }
  return `Send PDF invoice to ${partyEmail.value}`;
});

const billAttachmentName = computed(() => {
  const safeBno = String(bill.value?.bno || 'invoice').replace(/[^a-zA-Z0-9._-]/g, '_');
  return `Invoice_${safeBno}.pdf`;
});

function formatAmount(val: unknown) {
  return formatCurrency(Number(val) || 0, { decimals: 2 });
}

function formatRate(val: unknown) {
  const num = Number(val) || 0;
  const rounded2 = Math.round(num * 100) / 100;
  const hasSubPaise = Math.abs(num - rounded2) > 0.0001;
  return formatCurrency(num, { decimals: hasSubPaise ? 3 : 2 });
}

function getBillDocLabel(btype?: string) {
  const map: Record<string, string> = {
    SALES: 'Tax Invoice',
    PROFORMA: 'Proforma Invoice',
    DELIVERY_NOTE: 'Delivery Challan',
    PURCHASE: 'Purchase Voucher',
    CREDIT_NOTE: 'Credit Note',
    DEBIT_NOTE: 'Debit Note',
  };
  return map[String(btype || '').toUpperCase()] || 'Transaction Bill';
}

async function copyText(val: string, label: string) {
  if (!val || typeof navigator === 'undefined' || !navigator.clipboard) return;
  try {
    await navigator.clipboard.writeText(val);
    toast.add({ title: `${label} copied`, description: val, color: 'success', duration: 1800 });
  } catch {
    // Ignore clipboard permission denials
  }
}

function openEmailModal() {
  if (!canSendEmail.value) return;
  showEmailModal.value = true;
}

async function handleSendBillEmail(ctx: EmailDocumentSendContext) {
  if (!bill.value?._id) throw new Error('Bill ID missing');
  return api.post(`/accounting/bills/${bill.value._id}/email`, {
    ...ctx.smtp,
    to: ctx.to,
    cc: ctx.cc,
    subject: ctx.subject,
    message: ctx.message,
  });
}

function onBillEmailSent() {
  fetchDetails();
}

function editBill() {
  if (!bill.value) return;
  const btypeUpper = String(bill.value.btype).toUpperCase();
  const path = ['SALES', 'PROFORMA', 'DELIVERY_NOTE'].includes(btypeUpper)
    ? `/accounting/sales/${bill.value._id}/edit`
    : `/accounting/purchases/${bill.value._id}/edit`;
  router.push(path);
  close();
}

const showCancelSection = ref(false);
const cancelReason = ref('');
const cancelRemarks = ref('');
const cancelling = ref(false);

function handleKeydown(e: KeyboardEvent) {
  if (!props.modelValue || showEmailModal.value || showCancelSection.value) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    close();
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeydown);
  }
});

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeydown);
  }
});

watch(() => props.modelValue, (newVal) => {
  if (newVal) {
    resetCancelForm();
    fetchDetails();
  }
});

watch(() => props.billId, () => {
  if (props.modelValue) {
    resetCancelForm();
    fetchDetails();
  }
});

async function fetchDetails() {
  if (!props.billId) return;
  loading.value = true;
  bill.value = null;
  try {
    const res = await api.get(`/accounting/bills/${props.billId}`);
    if (res.success) {
      bill.value = res.data;
    }
  } catch (err: any) {
    console.error('Error loading bill details:', err);
  } finally {
    loading.value = false;
  }
}

function close() {
  emit('update:modelValue', false);
}

function resetCancelForm() {
  showCancelSection.value = false;
  cancelReason.value = '';
  cancelRemarks.value = '';
  cancelling.value = false;
}

function formatDate(iso: string) {
  return sharedFormatDate(iso, '—');
}

function getTypeBadgeClass(type: string) {
  const map: Record<string, string> = {
    SALES: 'bg-blue-50 text-blue-700 border border-blue-200',
    PROFORMA: 'bg-teal-50 text-teal-700 border border-teal-200',
    DELIVERY_NOTE: 'bg-amber-50 text-amber-700 border border-amber-200',
    PURCHASE: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    CREDIT_NOTE: 'bg-purple-50 text-purple-700 border border-purple-200',
    DEBIT_NOTE: 'bg-orange-50 text-orange-700 border border-orange-200',
  };
  return map[String(type).toUpperCase()] || 'bg-slate-100 text-slate-700 border border-slate-200';
}

function getStatusBadgeClass(status?: string) {
  const s = String(status || '').toUpperCase();
  if (s === 'ACTIVE') return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  if (s === 'CONVERTED') return 'bg-sky-50 text-sky-700 border border-sky-200';
  return 'bg-rose-50 text-rose-700 border border-rose-200';
}

async function confirmCancellation() {
  if (!props.billId || !cancelReason.value) return;
  cancelling.value = true;
  try {
    const response = await api.post(`/accounting/bills/${props.billId}/cancel`, {
      reason: `${cancelReason.value}${cancelRemarks.value ? ': ' + cancelRemarks.value : ''}`
    });
    if (response.success) {
      emit('cancelled');
      close();
    }
  } catch (err: any) {
    console.error('Cancellation failed:', err);
  } finally {
    cancelling.value = false;
  }
}

const converting = ref(false);

async function convertToSales() {
  if (!bill.value || converting.value) return;
  const isChallan = bill.value.btype === 'DELIVERY_NOTE';
  const confirmed = await confirm({
    title: isChallan ? 'Convert Delivery Challan' : 'Convert Proforma Invoice',
    message: isChallan
      ? 'Are you sure you want to convert this Delivery Challan to a standard Sales Invoice?'
      : 'Are you sure you want to convert this Proforma Invoice to a standard Sales Invoice?',
    variant: 'primary',
    confirmLabel: 'Convert to Sales',
  });
  if (!confirmed) return;

  converting.value = true;
  try {
    const endpoint = isChallan
      ? `/accounting/delivery-note/${bill.value._id}/convert`
      : `/accounting/proforma/${bill.value._id}/convert`;
    const res = await api.post(endpoint, {});
    if (res.success) {
      emit('cancelled');
      if (res.data?._id) {
        emit('view-bill', res.data._id);
      } else {
        close();
      }
    }
  } catch (err: any) {
    console.error('Conversion failed:', err);
  } finally {
    converting.value = false;
  }
}

async function openInPdfStudio() {
  if (!bill.value) return;
  try {
    const blob = await api.get(`/accounting/bills/${bill.value._id}/pdf`, { responseType: 'blob' });
    const file = new File([blob], billAttachmentName.value, { type: 'application/pdf' });
    stageFiles([file], `${getBillDocLabel(bill.value.btype)} ${bill.value.bno}`);
    close();
    router.push('/pdf/stamp');
  } catch (err) {
    console.error('Failed to open PDF in PDF Studio:', err);
    toast.add({
      title: 'Could Not Load Invoice PDF',
      description: 'Please download the PDF or try again.',
      color: 'error',
    });
  }
}

async function downloadPDF() {
  if (!bill.value) return;
  try {
    const blob = await api.get(`/accounting/bills/${bill.value._id}/pdf`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', billAttachmentName.value);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error('PDF download failed:', err);
  }
}

async function printBill() {
  if (!bill.value) return;
  try {
    const blob = await api.get(`/accounting/bills/${bill.value._id}/pdf`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(blob);
    const win = window.open(url, '_blank', 'noopener');
    if (win) {
      setTimeout(() => window.URL.revokeObjectURL(url), 60000);
    } else {
      window.URL.revokeObjectURL(url);
      window.print();
    }
  } catch {
    window.print();
  }
}
</script>
