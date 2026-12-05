<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-950 p-4 w-full mx-auto space-y-4 animate-fadeIn">
    <!-- Top Action Bar -->
    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-gray-200 dark:border-gray-800 pb-3">
      <div class="flex items-center gap-2">
        <UButton 
          icon="i-lucide-arrow-left" 
          color="neutral" 
          variant="ghost" 
          size="xs" 
          to="/labor" 
          class="cursor-pointer"
        />
        <div>
          <div class="flex items-center gap-1.5">
            <h1 class="text-base font-bold text-gray-900 dark:text-white uppercase tracking-tight">
              {{ period?.leader_name || 'Work Period Worksheet' }}
            </h1>
            <UBadge 
              :color="period?.status === 'Open' ? 'success' : 'neutral'" 
              variant="subtle" 
              size="xs"
              class="uppercase font-bold text-[8px] px-1.5 py-0.5"
            >
              {{ period?.status }}
            </UBadge>
          </div>
          <p class="text-[11px] text-gray-500 dark:text-gray-400 font-medium flex items-center gap-1.5">
            <span>{{ formatDateRange(period?.start_date, period?.end_date) }} • ID: {{ period?.id?.substring(0, 8) }}</span>
            <UButton 
              v-if="period?.status === 'Open'"
              icon="i-lucide-pencil" 
              variant="ghost" 
              color="neutral" 
              size="xs" 
              class="cursor-pointer p-0.5" 
              title="Rectify / Edit Dates"
              @click="openEditDatesModal"
            />
          </p>
        </div>
      </div>

      <!-- Action Buttons -->
      <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
        <UButton 
          v-if="period?.status === 'Settled'"
          icon="i-lucide-rotate-ccw" 
          label="Reopen / Unsettle" 
          color="warning" 
          variant="outline" 
          size="xs" 
          class="font-bold cursor-pointer"
          @click="handleUnsettleCurrentPeriod" 
        />
        <UButton 
          icon="i-lucide-file-spreadsheet" 
          label="Export Excel" 
          color="neutral" 
          variant="outline" 
          size="xs" 
          class="font-bold cursor-pointer"
          @click="handleExportExcel" 
        />
        <div class="flex items-center gap-1.5">
          <span v-if="lastSavedTime" class="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 px-2 py-1 rounded-md animate-fadeIn">
            <UIcon name="i-lucide-check-circle-2" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Synced at {{ lastSavedTime }}
          </span>
          <UButton 
            v-if="period?.status === 'Open'"
            icon="i-lucide-save" 
            label="Save & Sync Sheet" 
            color="primary" 
            variant="solid"
            size="xs" 
            class="font-bold cursor-pointer"
            :loading="savingData"
            @click="handleSync" 
          />
        </div>
        <UButton 
          v-if="period?.status === 'Open'"
          icon="i-lucide-banknotes" 
          label="Record Advance" 
          color="warning" 
          variant="soft" 
          size="xs" 
          class="font-bold cursor-pointer"
          @click="openAdvanceModal" 
        />
        <UButton 
          v-if="period?.status === 'Open'"
          icon="i-lucide-check-circle-2" 
          label="Final Settlement" 
          color="success" 
          variant="solid" 
          size="xs" 
          class="font-bold cursor-pointer"
          @click="openSettlementModal" 
        />
      </div>
    </div>

    <!-- Financial Snapshot Cards -->
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div class="p-3 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <p class="text-[9px] font-bold uppercase text-gray-400 dark:text-gray-500 tracking-wider">Total Wages</p>
        <p class="text-base font-black text-gray-900 dark:text-white mt-0.5">₹{{ formatINR(sumWages) }}</p>
        <p class="text-[8px] text-gray-400 mt-0.5">{{ localWorkers.length }} workers listed</p>
      </div>
      <div class="p-3 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <p class="text-[9px] font-bold uppercase text-gray-400 dark:text-gray-500 tracking-wider">Misc Expenses</p>
        <p class="text-base font-black text-gray-900 dark:text-white mt-0.5">₹{{ formatINR(sumExpenses) }}</p>
        <p class="text-[8px] text-gray-400 mt-0.5">{{ localExpenses.length }} items logged</p>
      </div>
      <div class="p-3 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div class="flex items-center justify-between">
          <p class="text-[9px] font-bold uppercase text-amber-500 tracking-wider">Advances Issued</p>
          <span v-if="hasCoreLedgerDebit" class="text-[8px] text-blue-600 dark:text-blue-400 font-bold">
            +₹{{ formatINR(leaderLedgerBalance?.current_balance) }} separate GL balance
          </span>
        </div>
        <p class="text-base font-black text-amber-600 dark:text-amber-400 mt-0.5">₹{{ formatINR(sumAdvances) }}</p>
        <p class="text-[8px] text-amber-500/80 mt-0.5">{{ advances.length }} advance vouchers</p>
      </div>
      <div class="p-3 bg-gradient-to-r from-teal-500 to-emerald-600 rounded-xl text-white shadow-sm">
        <p class="text-[9px] font-bold uppercase tracking-wider opacity-90">Net Payable</p>
        <p class="text-base font-black mt-0.5">₹{{ formatINR(netPayable) }}</p>
        <p class="text-[8px] opacity-90 mt-0.5">{{ period?.status === 'Settled' ? 'Settled & Paid' : 'Pending Settlement' }}</p>
      </div>
    </div>

    <!-- Attendance Worksheet Table Grid -->
    <div class="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800 overflow-hidden">
      <div class="px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800/40 border-b border-gray-200 dark:border-gray-800 flex justify-between items-center">
        <h3 class="font-bold text-gray-800 dark:text-gray-100 text-xs flex items-center gap-1.5">
          <UIcon name="i-lucide-calendar" class="w-3.5 h-3.5 text-teal-500" />
          Worker Attendance Sheet
        </h3>
        <UButton 
          v-if="period?.status === 'Open'"
          icon="i-lucide-plus" 
          label="Add Worker Row" 
          size="xs" 
          color="primary" 
          variant="outline"
          class="font-bold cursor-pointer text-[10px]" 
          @click="addWorkerRow" 
        />
      </div>

      <div class="overflow-auto max-h-[65vh] relative custom-scrollbar border border-gray-300 dark:border-gray-700 rounded-lg shadow-inner bg-white dark:bg-gray-900">
        <table class="w-full text-left border-collapse text-xs select-none">
          <thead class="bg-gray-100 dark:bg-gray-800 sticky top-0 z-20 shadow-xs">
            <tr>
              <!-- Row # Column -->
              <th class="px-2 py-2 font-bold text-gray-500 dark:text-gray-400 w-10 text-center text-[10px] border border-gray-300 dark:border-gray-700 bg-gray-100 dark:bg-gray-800">
                #
              </th>
              
              <!-- Sticky Labor Name -->
              <th class="px-3 py-2 font-bold text-gray-700 dark:text-gray-200 min-w-[200px] text-[10px] sticky left-0 z-30 bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.1)]">
                Labor Name
              </th>
              
              <!-- Daily Wage (Thick right border to separate from dates) -->
              <th class="px-2.5 py-2 font-bold text-gray-700 dark:text-gray-200 w-24 text-right text-[10px] border border-gray-300 dark:border-gray-700 border-r-2 border-r-teal-500/50 dark:border-r-teal-400/50 bg-gray-100 dark:bg-gray-800">
                Daily Wage (₹)
              </th>
              
              <!-- Date Headers -->
              <th 
                v-for="d in dates" 
                :key="dateKey(d)" 
                class="px-1 py-1.5 font-bold text-center w-8 min-w-[32px] text-[10px] border border-gray-300 dark:border-gray-700"
                :class="[isWeekend(d) ? 'bg-amber-100/70 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700' : 'text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800']"
              >
                <div class="text-[8px] uppercase font-bold opacity-80" :class="d.getDay() === 0 ? 'text-rose-600 dark:text-rose-400 font-extrabold' : ''">{{ formatWeekday(d) }}</div>
                <div class="font-extrabold text-[11px] leading-tight">{{ d.getDate() }}</div>
              </th>
              
              <!-- Summary: Days (Thick left border to separate from dates) -->
              <th class="px-2.5 py-2 font-bold text-gray-700 dark:text-gray-200 w-20 text-center text-[10px] border border-gray-300 dark:border-gray-700 border-l-2 border-l-teal-500/50 dark:border-l-teal-400/50 bg-gray-100 dark:bg-gray-800">
                Days
              </th>
              
              <!-- Summary: Total Wages -->
              <th class="px-3 py-2 font-bold text-gray-700 dark:text-gray-200 w-28 text-right text-[10px] border border-gray-300 dark:border-gray-700 bg-gray-100 dark:bg-gray-800">
                Total Wages (₹)
              </th>
              
              <!-- Actions -->
              <th v-if="period?.status === 'Open'" class="px-2 py-2 text-center w-10 border border-gray-300 dark:border-gray-700 bg-gray-100 dark:bg-gray-800"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="localWorkers.length === 0">
              <td :colspan="dates.length + 6" class="py-12 text-center text-gray-400 italic text-xs border border-gray-300 dark:border-gray-700">
                No workers added yet. Click "Add Worker Row" above to start logging attendance.
              </td>
            </tr>
            <tr 
              v-else 
              v-for="(w, wIdx) in localWorkers" 
              :key="w.id || wIdx" 
              class="group transition-colors even:bg-gray-50/60 dark:even:bg-gray-900/40 hover:bg-teal-50/60 dark:hover:bg-teal-950/30"
            >
              <!-- Row # -->
              <td class="px-1.5 py-1.5 text-center text-[10px] font-mono font-semibold text-gray-400 group-hover:text-teal-600 border border-gray-200 dark:border-gray-800 group-hover:border-teal-300/40">
                {{ wIdx + 1 }}
              </td>

              <!-- Worker Name (Sticky Column) -->
              <td class="px-3 py-1.5 sticky left-0 z-10 bg-white dark:bg-gray-900 group-even:bg-gray-50/60 dark:group-even:bg-gray-900/40 group-hover:bg-teal-50 dark:group-hover:bg-teal-950/60 border border-gray-200 dark:border-gray-800 group-hover:border-teal-300/40 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.08)]">
                <div class="flex items-center gap-1.5">
                  <span class="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"></span>
                  <input 
                    v-if="period?.status === 'Open'"
                    v-model="w.labor_name" 
                    type="text" 
                    placeholder="Enter worker name"
                    class="w-full bg-transparent border-0 border-b border-dashed border-gray-300 dark:border-gray-700 focus:border-teal-500 focus:ring-0 text-xs font-bold text-gray-900 dark:text-white px-1 py-0.5 tracking-wide uppercase"
                  />
                  <span v-else class="font-bold text-xs text-gray-900 dark:text-white uppercase tracking-wide">{{ w.labor_name }}</span>
                </div>
              </td>

              <!-- Daily Wage (Thick right border) -->
              <td class="px-2.5 py-1.5 text-right border border-gray-200 dark:border-gray-800 border-r-2 border-r-teal-500/50 dark:border-r-teal-400/50 group-hover:border-teal-300/40">
                <div class="flex items-center justify-end gap-1">
                  <span class="text-[10px] text-gray-400">₹</span>
                  <input 
                    v-if="period?.status === 'Open'"
                    v-model.number="w.daily_wage" 
                    type="number" 
                    min="0"
                    placeholder="0"
                    class="w-16 text-right bg-transparent border-0 border-b border-dashed border-gray-300 dark:border-gray-700 focus:border-teal-500 focus:ring-0 text-xs font-bold text-gray-900 dark:text-white px-1 py-0.5"
                  />
                  <span v-else class="font-bold text-xs text-gray-900 dark:text-white">{{ w.daily_wage }}</span>
                </div>
              </td>

              <!-- Attendance Cells -->
              <td 
                v-for="d in dates" 
                :key="dateKey(d)" 
                class="px-0.5 py-1 text-center border border-gray-200 dark:border-gray-800 group-hover:border-teal-300/40"
                :class="[isWeekend(d) ? 'bg-amber-50/40 dark:bg-amber-950/20' : '']"
              >
                <button 
                  type="button"
                  :disabled="period?.status !== 'Open'"
                  class="w-6 h-6 rounded-md text-[10px] font-black transition-all flex items-center justify-center mx-auto cursor-pointer shadow-xs active:scale-95 hover:scale-105"
                  :class="getCellClass(w.attendance[dateKey(d)])"
                  :title="`${w.labor_name || 'Worker'} | ${formatFullDate(d)}: Click to toggle (${getCellLabel(w.attendance[dateKey(d)])})`"
                  @click="cycleCell(wIdx, dateKey(d))"
                >
                  {{ getCellLabel(w.attendance[dateKey(d)]) }}
                </button>
              </td>

              <!-- Total Present Days (Thick left border) -->
              <td class="px-2.5 py-1.5 text-center font-extrabold text-xs text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-800 border-l-2 border-l-teal-500/50 dark:border-l-teal-400/50 group-hover:border-teal-300/40 bg-gray-50/30 dark:bg-gray-800/20">
                <span class="inline-block px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 font-mono">
                  {{ calculateWorkerPresentDays(w) }}
                </span>
              </td>

              <!-- Total Wages -->
              <td class="px-3 py-1.5 text-right font-black text-xs text-gray-900 dark:text-white border border-gray-200 dark:border-gray-800 group-hover:border-teal-300/40 bg-gray-50/30 dark:bg-gray-800/20">
                ₹{{ formatINR(calculateWorkerTotal(w)) }}
              </td>

              <!-- Delete Row Button -->
              <td v-if="period?.status === 'Open'" class="px-1.5 py-1 text-center border border-gray-200 dark:border-gray-800 group-hover:border-teal-300/40">
                <UButton 
                  icon="i-lucide-trash-2" 
                  variant="ghost" 
                  color="error" 
                  size="xs" 
                  class="cursor-pointer p-1"
                  title="Remove worker row"
                  @click="removeWorkerRow(wIdx)" 
                />
              </td>
            </tr>
          </tbody>
          <!-- Footer Totals Row -->
          <tfoot class="bg-gray-100 dark:bg-gray-800 border-t-2 border-gray-300 dark:border-gray-600 font-bold sticky bottom-0 z-20">
            <tr>
              <td class="px-2 py-2 text-center text-[10px] text-gray-500 border border-gray-300 dark:border-gray-700">∑</td>
              <td class="px-3 py-2 text-xs font-bold text-gray-800 dark:text-gray-100 sticky left-0 z-30 bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.1)]">
                Total ({{ localWorkers.length }} Workers)
              </td>
              <td class="px-2.5 py-2 text-right text-[10px] text-gray-500 border border-gray-300 dark:border-gray-700 border-r-2 border-r-teal-500/50 dark:border-r-teal-400/50">—</td>
              <td 
                v-for="d in dates" 
                :key="'tot-' + dateKey(d)" 
                class="px-0.5 py-1.5 text-center text-[9px] font-black text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-gray-700"
                :class="[isWeekend(d) ? 'bg-amber-100/60 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300' : '']"
                :title="`Total Present on ${formatFullDate(d)}: ${calculateDateTotalPresent(dateKey(d))}`"
              >
                {{ calculateDateTotalPresent(dateKey(d)) }}
              </td>
              <td class="px-2.5 py-2 text-center text-xs font-black text-gray-900 dark:text-white border border-gray-300 dark:border-gray-700 border-l-2 border-l-teal-500/50 dark:border-l-teal-400/50">
                {{ totalPresentDaysSum }}
              </td>
              <td class="px-3 py-2 text-right text-xs font-black text-emerald-600 dark:text-emerald-400 border border-gray-300 dark:border-gray-700">
                ₹{{ formatINR(sumWages) }}
              </td>
              <td v-if="period?.status === 'Open'" class="border border-gray-300 dark:border-gray-700"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>

    <!-- Expenses & Advances Bottom Grid -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <!-- Miscellaneous Expenses Panel -->
      <div class="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800 p-3.5 space-y-3">
        <div class="flex justify-between items-center">
          <h3 class="font-bold text-gray-800 dark:text-gray-100 text-xs flex items-center gap-1.5">
            <UIcon name="i-lucide-receipt" class="w-3.5 h-3.5 text-teal-500" />
            Miscellaneous Period Expenses
          </h3>
          <UButton 
            v-if="period?.status === 'Open'"
            icon="i-lucide-plus" 
            label="Add Expense" 
            size="xs" 
            color="neutral" 
            variant="outline"
            class="font-bold cursor-pointer text-[10px]" 
            @click="addExpenseRow" 
          />
        </div>

        <div class="space-y-1.5">
          <div v-if="localExpenses.length === 0" class="text-xs text-gray-400 italic text-center py-4">
            No period expenses logged.
          </div>
          <div 
            v-else 
            v-for="(exp, eIdx) in localExpenses" 
            :key="eIdx" 
            class="flex items-center gap-2.5 p-1.5 bg-gray-50 dark:bg-gray-800/40 rounded-lg text-xs"
          >
            <input 
              v-if="period?.status === 'Open'"
              v-model="exp.description" 
              type="text" 
              placeholder="Expense description"
              class="flex-1 bg-transparent text-xs font-semibold text-gray-900 dark:text-white border-0 border-b border-dashed border-gray-300 dark:border-gray-700 focus:ring-0 px-1 py-0.5"
            />
            <span v-else class="flex-1 text-xs font-semibold text-gray-900 dark:text-white">{{ exp.description }}</span>

            <input 
              v-if="period?.status === 'Open'"
              v-model.number="exp.amount" 
              type="number" 
              placeholder="Amount"
              class="w-20 bg-transparent text-xs font-bold text-gray-900 dark:text-white border-0 border-b border-dashed border-gray-300 dark:border-gray-700 focus:ring-0 text-right px-1 py-0.5"
            />
            <span v-else class="text-xs font-bold text-gray-900 dark:text-white">₹{{ exp.amount }}</span>

            <UButton 
              v-if="period?.status === 'Open'"
              icon="i-lucide-x" 
              variant="ghost" 
              color="error" 
              size="xs" 
              class="cursor-pointer"
              @click="removeExpenseRow(eIdx)" 
            />
          </div>
        </div>
      </div>

      <!-- Advances Issued Panel -->
      <div class="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800 p-3.5 space-y-3">
        <div class="flex justify-between items-center">
          <h3 class="font-bold text-gray-800 dark:text-gray-100 text-xs flex items-center gap-1.5">
            <UIcon name="i-lucide-hand-coins" class="w-3.5 h-3.5 text-amber-500" />
            Advances & Mid-Period Payments
          </h3>
          <UButton 
            v-if="period?.status === 'Open'"
            icon="i-lucide-plus" 
            label="Issue Advance" 
            size="xs" 
            color="warning" 
            variant="outline"
            class="font-bold cursor-pointer text-[10px]" 
            @click="openAdvanceModal" 
          />
        </div>

        <div class="space-y-1.5">
          <div v-if="advances.length === 0" class="text-xs text-gray-400 italic text-center py-4">
            No advances paid for this work period.
          </div>
          <div 
            v-else 
            v-for="adv in advances" 
            :key="adv.id" 
            class="flex items-center justify-between p-2 bg-amber-50/50 dark:bg-amber-950/20 rounded-lg border border-amber-100 dark:border-amber-900/30 text-xs"
          >
            <div>
              <div class="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <span>Advance Issued</span>
                <span v-if="adv.ledger_voucher_group_id === 'ALLOCATED_FROM_LEDGER'" class="text-[8px] font-extrabold bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 px-1.5 py-0.5 rounded">
                  ⚡ Allocated from Ledger
                </span>
                <span v-if="adv.tds_mode && adv.tds_mode !== 'NONE'" class="text-[8px] font-extrabold bg-indigo-100 dark:bg-indigo-900 text-indigo-800 dark:text-indigo-200 px-1.5 py-0.5 rounded">
                  {{ adv.tds_mode === 'GROSS_UP' ? '⚡ TDS Gross-Up (Firm Bears)' : '⚡ TDS Deducted' }} (₹{{ formatINR(adv.tds_amount) }})
                </span>
              </div>
              <div class="text-[9px] text-amber-600 dark:text-amber-400">
                Paid on {{ formatDate(adv.payment_date) }} • {{ adv.paid_from_bank_account_id ? 'Bank Account' : (adv.ledger_voucher_group_id === 'ALLOCATED_FROM_LEDGER' ? 'General Ledger Advance' : 'Cash') }}
                <span v-if="adv.gross_amount && Number(adv.gross_amount) !== Number(adv.amount)"> • Gross: ₹{{ formatINR(adv.gross_amount) }}</span>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <div class="text-xs font-black text-amber-700 dark:text-amber-300">
                ₹{{ formatINR(adv.amount) }}
              </div>
              <UButton 
                v-if="period?.status === 'Open'"
                icon="i-lucide-unlink" 
                variant="ghost" 
                color="neutral" 
                size="xs" 
                title="Unlink from this period (return to unallocated)"
                class="cursor-pointer p-1"
                @click="handleDeallocateAdvance(adv.id)" 
              />
              <UButton 
                v-if="period?.status === 'Open'"
                icon="i-lucide-trash-2" 
                variant="ghost" 
                color="error" 
                size="xs" 
                title="Revoke / Delete Advance"
                class="cursor-pointer p-1"
                :loading="revokingAdvanceId === adv.id"
                @click="handleRevokeAdvance(adv)" 
              />
            </div>
          </div>
        </div>

        <!-- Unallocated Advances Available for Allocation -->
        <div v-if="period?.status === 'Open' && unallocatedAdvances.length > 0" class="mt-3 p-3 bg-blue-50/70 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-900/50 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
              <UIcon name="i-lucide-arrow-down-left" class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Unallocated General Advances ({{ unallocatedAdvances.length }})
            </span>
            <span class="text-[9px] text-blue-600 dark:text-blue-400 font-semibold">Available to link to this period</span>
          </div>

          <div class="space-y-1.5">
            <div 
              v-for="unalloc in unallocatedAdvances" 
              :key="unalloc.id"
              class="flex items-center justify-between p-2 bg-white dark:bg-zinc-800 rounded-lg border border-blue-100 dark:border-zinc-700 text-xs shadow-2xs"
            >
              <div>
                <div class="font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                  <span>General Advance</span>
                  <span class="text-[9px] font-mono font-semibold text-blue-600 dark:text-blue-400">{{ unalloc.ledger_voucher_group_id }}</span>
                </div>
                <div class="text-[9px] text-gray-500 dark:text-gray-400">
                  Paid on {{ formatDate(unalloc.payment_date) }} • {{ unalloc.payment_mode || 'BANK' }}
                  <span v-if="unalloc.tds_amount && Number(unalloc.tds_amount) > 0"> • TDS: ₹{{ formatINR(unalloc.tds_amount) }}</span>
                </div>
              </div>

              <div class="flex items-center gap-3">
                <span class="font-black text-xs text-blue-700 dark:text-blue-300">
                  ₹{{ formatINR(unalloc.amount) }}
                </span>
                <UButton
                  size="2xs"
                  color="primary"
                  variant="solid"
                  icon="i-lucide-link"
                  label="Allocate to this Period"
                  class="font-bold cursor-pointer text-[10px]"
                  :loading="allocatingAdvanceId === unalloc.id"
                  @click="handleAllocateAdvance(unalloc.id)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Record Advance Modal -->
    <UModal v-model:open="isAdvanceModalOpen">
      <template #content>
        <div class="bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-xl border border-gray-100 dark:border-gray-800 p-6 space-y-4">
          <div class="border-b border-gray-100 dark:border-gray-800 pb-3 flex justify-between items-center">
            <h3 class="text-base font-bold text-gray-900 dark:text-white uppercase tracking-wider">
              Record Advance Payment
            </h3>
            <UButton icon="i-lucide-x" size="xs" color="neutral" variant="ghost" @click="isAdvanceModalOpen = false" />
          </div>

          <form @submit.prevent="submitAdvance" class="space-y-4 text-xs">
            <div class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Advance Amount (INR)*</label>
              <UInput v-model.number="advanceForm.amount" type="number" min="1" step="0.01" size="sm" class="w-full font-semibold" required />
            </div>
            <div class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Payment Date*</label>
              <UInput v-model="advanceForm.payment_date" type="date" size="sm" class="w-full font-semibold cursor-pointer" required />
            </div>
            <div class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Payment Mode*</label>
              <USelect v-model="advanceForm.payment_mode" :items="['CASH', 'BANK', 'CHEQUE', 'UPI']" size="sm" class="w-full font-semibold cursor-pointer" />
            </div>
            <div v-if="advanceForm.payment_mode !== 'CASH'" class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Paid From Bank Account*</label>
              <USelect v-model="advanceForm.bank_account_id" :items="bankAccountOptions" size="sm" class="w-full font-semibold cursor-pointer" />
            </div>

            <!-- Section 194C / 195A TDS Option -->
            <div class="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl space-y-2.5">
              <div class="flex items-center justify-between">
                <label class="flex items-center gap-2 cursor-pointer">
                  <input 
                    v-model="applyAdvanceTds" 
                    type="checkbox" 
                    class="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-gray-300 dark:border-gray-700 cursor-pointer" 
                  />
                  <span class="text-xs font-bold text-amber-900 dark:text-amber-200">
                    ⚡ Apply Income Tax TDS u/s 194C
                  </span>
                </label>
                <span v-if="applyAdvanceTds && advanceTdsData?.pan" class="text-[9px] font-mono font-bold bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-100 px-1.5 py-0.5 rounded">
                  PAN: {{ advanceTdsData.pan }}
                </span>
              </div>

              <!-- TDS Details if checked -->
              <div v-if="applyAdvanceTds" class="space-y-2 pt-1 border-t border-amber-200/60 dark:border-amber-900/40 text-xs">
                <!-- Loading -->
                <div v-if="loadingAdvanceTds" class="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5 py-1">
                  <UIcon name="i-lucide-loader-2" class="w-3.5 h-3.5 animate-spin" />
                  <span>Checking Financial Year TDS turnover u/s 194C...</span>
                </div>

                <template v-else-if="advanceTdsData">
                  <!-- Threshold Banner -->
                  <div 
                    v-if="advanceTdsData.threshold.requiresCatchUp"
                    class="p-2 bg-rose-100 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 rounded-lg text-rose-800 dark:text-rose-200 text-[10px]"
                  >
                    🚨 <strong>₹1,00,000 Annual Limit Breached!</strong> Catch-up TDS required on prior ₹{{ formatINR(advanceTdsData.threshold.catchUpBase) }} payments.
                  </div>
                  <div 
                    v-else-if="advanceTdsData.threshold.isThresholdBreached"
                    class="p-1.5 bg-amber-100/70 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 rounded text-[10px] flex items-center gap-1"
                  >
                    <span>⚠️</span>
                    <span>Threshold exceeded (YTD: ₹{{ formatINR(advanceTdsData.newYtd) }}). Applicable Rate: <strong>{{ advanceTdsData.applicableRate }}%</strong></span>
                  </div>
                  <div 
                    v-else
                    class="p-1.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 rounded text-[10px] flex items-center gap-1"
                  >
                    <span>ℹ️</span>
                    <span>Below ₹30k/₹1L threshold. (Applicable Rate: {{ advanceTdsData.applicableRate }}%)</span>
                  </div>

                  <!-- TDS Mode Selection -->
                  <div class="grid grid-cols-2 gap-2 pt-1">
                    <label 
                      class="p-2 rounded-lg border cursor-pointer transition-all flex flex-col justify-between"
                      :class="advanceTdsMode === 'GROSS_UP' 
                        ? 'border-amber-500 bg-white dark:bg-gray-800 ring-2 ring-amber-500/20 shadow-xs' 
                        : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20'"
                    >
                      <div class="flex items-center gap-1.5">
                        <input v-model="advanceTdsMode" type="radio" value="GROSS_UP" class="text-amber-600 focus:ring-amber-500 cursor-pointer" />
                        <span class="text-[11px] font-bold text-amber-950 dark:text-amber-200">Firm Bears Tax</span>
                      </div>
                      <p class="text-[9px] text-gray-500 dark:text-gray-400 mt-1">
                        Leader gets full ₹{{ formatINR(advanceForm.amount) }}.
                      </p>
                      <div class="mt-1 text-[10px] font-mono font-bold text-amber-700 dark:text-amber-300">
                        Gross: ₹{{ formatINR(advanceTdsData.grossUpOption.grossAmount) }}
                      </div>
                    </label>

                    <label 
                      class="p-2 rounded-lg border cursor-pointer transition-all flex flex-col justify-between"
                      :class="advanceTdsMode === 'DEDUCT' 
                        ? 'border-amber-500 bg-white dark:bg-gray-800 ring-2 ring-amber-500/20 shadow-xs' 
                        : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20'"
                    >
                      <div class="flex items-center gap-1.5">
                        <input v-model="advanceTdsMode" type="radio" value="DEDUCT" class="text-amber-600 focus:ring-amber-500 cursor-pointer" />
                        <span class="text-[11px] font-bold text-amber-950 dark:text-amber-200">Deduct from Leader</span>
                      </div>
                      <p class="text-[9px] text-gray-500 dark:text-gray-400 mt-1">
                        Leader gets net payout.
                      </p>
                      <div class="mt-1 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300">
                        Net: ₹{{ formatINR(advanceTdsData.standardOption.netPayout) }}
                      </div>
                    </label>
                  </div>

                  <!-- Breakdown Summary Box -->
                  <div class="p-2 bg-white dark:bg-gray-800 rounded-lg border border-amber-200 dark:border-amber-900/60 text-[11px] font-mono space-y-1">
                    <div class="flex justify-between text-gray-500 dark:text-gray-400">
                      <span>{{ advanceTdsMode === 'GROSS_UP' ? 'Total Firm Contract Cost:' : 'Gross Contract Value:' }}</span>
                      <span class="font-bold text-gray-900 dark:text-white">
                        ₹{{ formatINR(advanceTdsMode === 'GROSS_UP' ? advanceTdsData.grossUpOption.grossAmount : advanceTdsData.standardOption.grossAmount) }}
                      </span>
                    </div>
                    <div class="flex justify-between text-rose-600 dark:text-rose-400 font-bold">
                      <span>{{ advanceTdsMode === 'GROSS_UP' ? 'TDS Borne by Firm (Sec 195A):' : 'TDS Deducted (Sec 194C):' }}</span>
                      <span>
                        ₹{{ formatINR(advanceTdsMode === 'GROSS_UP' ? advanceTdsData.grossUpOption.tdsAmount : advanceTdsData.standardOption.tdsAmount) }}
                      </span>
                    </div>
                    <div class="flex justify-between text-emerald-600 dark:text-emerald-400 font-black border-t border-gray-100 dark:border-gray-700 pt-1">
                      <span>Actual Net Payout to Leader:</span>
                      <span>
                        ₹{{ formatINR(advanceTdsMode === 'GROSS_UP' ? advanceTdsData.grossUpOption.netPayout : advanceTdsData.standardOption.netPayout) }}
                      </span>
                    </div>
                  </div>
                </template>
              </div>
            </div>

            <div class="flex justify-end gap-2.5 pt-3 border-t border-gray-100 dark:border-gray-800">
              <UButton label="Cancel" variant="ghost" color="neutral" size="sm" @click="isAdvanceModalOpen = false" />
              <UButton type="submit" label="Post Advance" color="warning" variant="solid" size="sm" class="font-bold cursor-pointer" :loading="postingAdvance" />
            </div>
          </form>
        </div>
      </template>
    </UModal>

    <!-- Final Settlement Modal -->
    <UModal v-model:open="isSettlementModalOpen">
      <template #content>
        <div class="bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-xl border border-gray-100 dark:border-gray-800 p-6 space-y-4">
          <div class="border-b border-gray-100 dark:border-gray-800 pb-3 flex justify-between items-center">
            <h3 class="text-base font-bold text-gray-900 dark:text-white uppercase tracking-wider">
              Execute Final Period Settlement
            </h3>
            <UButton icon="i-lucide-x" size="xs" color="neutral" variant="ghost" @click="isSettlementModalOpen = false" />
          </div>

          <div class="bg-gray-50 dark:bg-gray-800/50 p-4 rounded-xl space-y-2 text-xs border border-gray-100 dark:border-gray-800">
            <div class="flex justify-between text-gray-500">
              <span>Gross Wages:</span>
              <span class="font-bold text-gray-900 dark:text-white">₹{{ formatINR(sumWages) }}</span>
            </div>
            <div class="flex justify-between text-gray-500">
              <span>Misc Expenses:</span>
              <span class="font-bold text-gray-900 dark:text-white">₹{{ formatINR(sumExpenses) }}</span>
            </div>
            <div class="flex justify-between text-amber-600">
              <span>Less Advances:</span>
              <span class="font-bold">- ₹{{ formatINR(sumAdvances) }}</span>
            </div>
            <div class="flex justify-between text-sm font-black text-teal-600 dark:text-teal-400 border-t border-gray-200 dark:border-gray-700 pt-2">
              <span>Calculated Net Payable:</span>
              <span>₹{{ formatINR(netPayable) }}</span>
            </div>
          </div>

          <form @submit.prevent="submitSettlement" class="space-y-4 text-xs">
            <div class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Actual Cash/Bank Payout (INR)*</label>
              <UInput v-model.number="settlementForm.paid_amount" type="number" min="0" step="0.01" size="sm" class="w-full font-black text-sm" required />
            </div>
            <div v-if="Math.abs(netPayable - (settlementForm.paid_amount || 0)) > 0.01" class="space-y-1">
              <label class="text-[10px] font-bold text-amber-500 uppercase tracking-wider">Adjustment Reason (Discount/Advance/Discrepancy)</label>
              <UInput v-model="settlementForm.adjustment_reason" placeholder="Explain adjustment rationale..." size="sm" class="w-full font-semibold" />
            </div>
            <div class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Payment Date*</label>
              <UInput v-model="settlementForm.payment_date" type="date" size="sm" class="w-full font-semibold cursor-pointer" required />
            </div>
            <div class="space-y-1" v-if="settlementForm.paid_amount > 0">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Payment Mode*</label>
              <USelect v-model="settlementForm.payment_mode" :items="['CASH', 'BANK', 'CHEQUE', 'UPI']" size="sm" class="w-full font-semibold cursor-pointer" />
            </div>
            <div v-if="settlementForm.paid_amount > 0 && settlementForm.payment_mode !== 'CASH'" class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Paid From Bank Account*</label>
              <USelect v-model="settlementForm.bank_account_id" :items="bankAccountOptions" size="sm" class="w-full font-semibold cursor-pointer" />
            </div>

            <div class="flex justify-end gap-2.5 pt-3 border-t border-gray-100 dark:border-gray-800">
              <UButton label="Cancel" variant="ghost" color="neutral" size="sm" @click="isSettlementModalOpen = false" />
              <UButton type="submit" label="Complete Settlement" color="success" variant="solid" size="sm" class="font-bold cursor-pointer" :loading="settlingPeriod" />
            </div>
          </form>
        </div>
      </template>
    </UModal>

    <!-- Edit Dates Modal -->
    <UModal v-model:open="isEditDatesModalOpen" title="Rectify Work Period Dates">
      <template #content>
        <div class="bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-xl border border-gray-100 dark:border-gray-800 p-6 space-y-4">
          <div class="border-b border-gray-100 dark:border-gray-800 pb-3 flex justify-between items-center">
            <div>
              <h3 class="text-base font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                Rectify Work Period Dates
              </h3>
              <p class="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                Adjust start date and end date for {{ period?.leader_name }}'s work period.
              </p>
            </div>
            <UButton icon="i-lucide-x" size="xs" color="neutral" variant="ghost" @click="isEditDatesModalOpen = false" />
          </div>

          <form @submit.prevent="handleUpdateDates" class="space-y-4 text-xs">
            <div class="grid grid-cols-2 gap-4">
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Start Date*</label>
                <UInput v-model="editDatesForm.start_date" type="date" size="sm" class="w-full font-semibold cursor-pointer" required />
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">End Date*</label>
                <UInput v-model="editDatesForm.end_date" type="date" size="sm" class="w-full font-semibold cursor-pointer" required />
              </div>
            </div>

            <div class="flex justify-end gap-2.5 pt-3 border-t border-gray-100 dark:border-gray-800">
              <UButton label="Cancel" variant="ghost" color="neutral" size="sm" @click="isEditDatesModalOpen = false" />
              <UButton type="submit" label="Save Dates" color="primary" variant="solid" size="sm" class="font-bold cursor-pointer" :loading="updatingDates" />
            </div>
          </form>
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, reactive, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useLabor } from '~/composables/useLabor';
import { useAccounting } from '~/composables/useAccounting';
import { useConfirm } from '~/composables/useConfirm';
import { useToast } from '#imports';

definePageMeta({
  layout: 'default'
});

const route = useRoute();
const toast = useToast();
const { confirm } = useConfirm();
const lastSavedTime = ref<string | null>(null);
const { checkTdsThreshold } = useAccounting();
const { 
  fetchPeriodDetails, 
  periodDetails, 
  syncPeriodData, 
  payAdvance, 
  allocateAdvance,
  deleteAdvance,
  updatePeriod,
  unsettlePeriod,
  settlePeriod, 
  exportPeriodExcel 
} = useLabor();

const period = computed(() => periodDetails.value?.period);
const advances = computed(() => periodDetails.value?.advances || []);
const unallocatedAdvances = computed(() => periodDetails.value?.unallocatedAdvances || []);
const bankAccounts = computed(() => periodDetails.value?.bankAccounts || []);
const leaderLedgerBalance = computed(() => periodDetails.value?.leaderLedgerBalance);

const hasCoreLedgerDebit = computed(() => {
  const balance = leaderLedgerBalance.value?.current_balance;
  return balance !== undefined && balance !== null && Number.isFinite(Number(balance)) &&
    Number(balance) > 0 && leaderLedgerBalance.value?.current_balance_type === 'DR';
});

const localWorkers = ref<any[]>([]);
const localExpenses = ref<any[]>([]);
const savingData = ref(false);
const revokingAdvanceId = ref<string | null>(null);

const isAdvanceModalOpen = ref(false);
const postingAdvance = ref(false);
const advanceRequestId = ref('');
const advanceForm = reactive({
  amount: 0,
  payment_date: new Date().toISOString().split('T')[0],
  payment_mode: 'CASH',
  bank_account_id: ''
});

const applyAdvanceTds = ref(false);
const advanceTdsMode = ref<'GROSS_UP' | 'DEDUCT'>('GROSS_UP');
const advanceTdsData = ref<any>(null);
const loadingAdvanceTds = ref(false);

const fetchAdvanceTds = async () => {
  if (!applyAdvanceTds.value || !period.value || !advanceForm.amount || advanceForm.amount <= 0) {
    advanceTdsData.value = null;
    return;
  }
  loadingAdvanceTds.value = true;
  try {
    const res: any = await checkTdsThreshold({
      leaderId: period.value.leader_id,
      accountHead: period.value.leader_name,
      amount: Number(advanceForm.amount) || 0,
      paymentDate: advanceForm.payment_date
    });
    if (res.success && res.data) {
      advanceTdsData.value = res.data;
    }
  } catch (err) {
    console.warn('Advance TDS check notice:', err);
  } finally {
    loadingAdvanceTds.value = false;
  }
};

watch([applyAdvanceTds, () => advanceForm.amount, () => advanceForm.payment_date], () => {
  if (applyAdvanceTds.value) {
    fetchAdvanceTds();
  }
});

const isSettlementModalOpen = ref(false);
const settlingPeriod = ref(false);
const settlementRequestId = ref('');
const settlementForm = reactive({
  paid_amount: 0,
  payment_date: new Date().toISOString().split('T')[0],
  payment_mode: 'CASH',
  bank_account_id: '',
  adjustment_reason: ''
});

const isEditDatesModalOpen = ref(false);
const updatingDates = ref(false);
const editDatesForm = reactive({
  start_date: '',
  end_date: ''
});

const openEditDatesModal = () => {
  if (!period.value) return;
  editDatesForm.start_date = period.value.start_date.split('T')[0];
  editDatesForm.end_date = period.value.end_date.split('T')[0];
  isEditDatesModalOpen.value = true;
};

const handleUpdateDates = async () => {
  if (!editDatesForm.start_date || !editDatesForm.end_date) return;
  updatingDates.value = true;
  try {
    await updatePeriod(String(route.params.id), {
      start_date: editDatesForm.start_date,
      end_date: editDatesForm.end_date
    });
    isEditDatesModalOpen.value = false;
    await loadDetails();
  } catch (err: any) {
    toast.add({ title: 'Update Failed', description: err.message || 'Failed to update period dates', color: 'error' });
  } finally {
    updatingDates.value = false;
  }
};

const handleUnsettleCurrentPeriod = async () => {
  const confirmed = await confirm({
    title: 'Reopen & Unsettle Period',
    message: 'Are you sure you want to reopen and unsettle this work period?',
    warningText: 'This will reverse the settlement voucher in General Accounting and restore the period to Open status.',
    variant: 'warning',
    confirmLabel: 'Reopen Period',
  });
  if (confirmed) {
    try {
      await unsettlePeriod(String(route.params.id));
      await loadDetails();
    } catch (err: any) {
      toast.add({ title: 'Reopen Failed', description: err.message || 'Failed to reopen work period', color: 'error' });
    }
  }
};

const dates = computed(() => {
  if (!period.value?.start_date || !period.value?.end_date) return [];
  const start = new Date(period.value.start_date);
  const end = new Date(period.value.end_date);
  const list: Date[] = [];
  const curr = new Date(start);
  while (curr <= end) {
    list.push(new Date(curr));
    curr.setDate(curr.getDate() + 1);
  }
  return list;
});

const bankAccountOptions = computed(() => {
  return bankAccounts.value.map((b: any) => ({
    label: `${b.account_name} (${b.bank_name || 'Bank'})`,
    value: b._id
  }));
});

const loadDetails = async () => {
  const periodId = route.params.id as string;
  await fetchPeriodDetails(periodId);

  // Set workers
  const rawWorkers = periodDetails.value?.workers || [];
  const rawAttendanceMap = periodDetails.value?.attendance || {};

  localWorkers.value = rawWorkers.map((w: any) => {
    const attObj = rawAttendanceMap[w.id] || {};
    const formattedAtt: Record<string, string> = {};
    Object.entries(attObj).forEach(([dStr, val]) => {
      formattedAtt[dStr] = mapDayValueToStatus(val);
    });

    return {
      id: w.id,
      labor_name: w.labor_name,
      daily_wage: Number(w.daily_wage),
      attendance: formattedAtt
    };
  });

  if (localWorkers.value.length === 0 && period.value?.status === 'Open') {
    addWorkerRow();
  }

  // Set expenses
  localExpenses.value = (periodDetails.value?.expenses || []).map((e: any) => ({
    description: e.description,
    amount: Number(e.amount)
  }));
};

onMounted(loadDetails);

const dateKey = (d: Date): string => d.toISOString().split('T')[0] || '';
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const formatWeekday = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short' }).charAt(0);
const formatFullDate = (d: Date) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', weekday: 'short' });

const formatDate = (dateStr: string) => {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatDateRange = (startStr: string, endStr: string) => {
  if (!startStr || !endStr) return '';
  return `${formatDate(startStr)} to ${formatDate(endStr)}`;
};

const formatINR = (val: number) => {
  return Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const mapDayValueToStatus = (val: any) => {
  const v = parseFloat(val);
  if (isNaN(v) || v === 0) return 'L';
  if (v === 0.5) return '½';
  if (v === 1.0) return 'P';
  if (v === 2.0) return '2';
  return String(v);
};

const getCellLabel = (status: string | undefined) => {
  if (!status || status === 'L') return '.';
  if (status === '2') return '2';
  return status;
};

const getCellClass = (status: string | undefined) => {
  if (status === 'P') return 'bg-emerald-500 text-white shadow-inner font-black';
  if (status === 'L') return 'bg-rose-500 text-white shadow-inner font-black';
  if (status === '½') return 'bg-amber-500 text-white shadow-inner font-black';
  if (status === '2' || status === '2.0') return 'bg-purple-600 text-white shadow-inner font-black';
  if (status && status !== 'L') return 'bg-indigo-600 text-white shadow-inner font-black';
  return 'text-gray-400 dark:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800';
};

const cycleCell = (wIdx: number, dateStr: string) => {
  if (period.value?.status !== 'Open') return;
  const worker = localWorkers.value[wIdx];
  if (!worker) return;
  const curr = worker.attendance[dateStr] || 'L';
  let next = 'L';
  if (curr === 'L') next = 'P';
  else if (curr === 'P') next = '½';
  else if (curr === '½') next = '2';
  else if (curr === '2') next = 'L';
  else next = 'L';
  worker.attendance[dateStr] = next;
};

const calculateWorkerPresentDays = (w: any) => {
  let days = 0;
  dates.value.forEach((d) => {
    const status = w.attendance[dateKey(d)] || 'L';
    if (status === 'P') days += 1.0;
    else if (status === '½') days += 0.5;
    else if (status === '2' || status === '2.0') days += 2.0;
    else if (status !== 'L') days += parseFloat(status) || 0;
  });
  return days;
};

const calculateWorkerTotal = (w: any) => {
  return calculateWorkerPresentDays(w) * (w.daily_wage || 0);
};

const calculateDateTotalPresent = (dateKeyStr: string) => {
  let count = 0;
  localWorkers.value.forEach((w) => {
    const status = w.attendance[dateKeyStr];
    if (status === 'P') count += 1;
    else if (status === '½') count += 0.5;
    else if (status === '2' || status === '2.0') count += 2;
    else if (status && status !== 'L') count += parseFloat(status) || 0;
  });
  return count > 0 ? count : '-';
};

const totalPresentDaysSum = computed(() => {
  return localWorkers.value.reduce((acc, w) => acc + calculateWorkerPresentDays(w), 0);
});

const sumWages = computed(() => {
  return localWorkers.value.reduce((acc: number, w: any) => acc + calculateWorkerTotal(w), 0);
});

const sumExpenses = computed(() => {
  return localExpenses.value.reduce((acc: number, e: any) => acc + (Number(e.amount) || 0), 0);
});

const sumAdvances = computed(() => {
  return advances.value.reduce((acc: number, a: any) => acc + Number(a.amount || 0), 0);
});

const netPayable = computed(() => {
  return sumWages.value + sumExpenses.value - sumAdvances.value;
});

const addWorkerRow = () => {
  const emptyAtt: Record<string, string> = {};
  dates.value.forEach((d) => {
    emptyAtt[dateKey(d)] = 'P';
  });
  localWorkers.value.push({
    labor_name: '',
    daily_wage: 500,
    attendance: emptyAtt
  });
};

const removeWorkerRow = (idx: number) => {
  localWorkers.value.splice(idx, 1);
};

const addExpenseRow = () => {
  localExpenses.value.push({ description: '', amount: 0 });
};

const removeExpenseRow = (idx: number) => {
  localExpenses.value.splice(idx, 1);
};

const handleSync = async () => {
  const periodId = route.params.id as string;
  savingData.value = true;
  try {
    const formattedWorkers = localWorkers.value
      .filter((w) => w.labor_name.trim())
      .map((w) => {
        const attPayload: Record<string, number> = {};
        Object.entries(w.attendance).forEach(([dStr, status]) => {
          let numVal = 0;
          if (status === 'P') numVal = 1.0;
          else if (status === '½') numVal = 0.5;
          else if (status === 'L') numVal = 0.0;
          else numVal = parseFloat(status as string) || 0;
          attPayload[dStr] = numVal;
        });

        return {
          id: w.id,
          labor_name: w.labor_name.trim(),
          daily_wage: Number(w.daily_wage) || 0,
          attendance: attPayload
        };
      });

    await syncPeriodData(periodId, {
      workers: formattedWorkers,
      expenses: localExpenses.value.filter((e) => e.description.trim() && Number(e.amount) > 0)
    });

    await loadDetails();
    lastSavedTime.value = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    toast.add({
      title: 'Attendance Sheet Saved',
      description: `Successfully saved ${formattedWorkers.length} worker(s). Total Wages: ₹${formatINR(sumWages.value)}`,
      icon: 'i-lucide-check-circle-2',
      color: 'success'
    });
  } catch (err: any) {
    console.error('Save & Sync error:', err);
    toast.add({
      title: 'Sync Failed',
      description: err.message || 'Error syncing attendance sheet',
      icon: 'i-lucide-alert-triangle',
      color: 'error'
    });
  } finally {
    savingData.value = false;
  }
};

const openAdvanceModal = () => {
  advanceRequestId.value = crypto.randomUUID();
  advanceForm.amount = 0;
  advanceForm.payment_date = new Date().toISOString().split('T')[0];
  advanceForm.payment_mode = 'CASH';
  advanceForm.bank_account_id = bankAccountOptions.value[0]?.value || '';
  applyAdvanceTds.value = false;
  advanceTdsMode.value = 'GROSS_UP';
  advanceTdsData.value = null;
  isAdvanceModalOpen.value = true;
};

const submitAdvance = async () => {
  if (!advanceForm.amount || advanceForm.amount <= 0) return;
  if (!advanceRequestId.value) {
    toast.add({ title: 'Missing Request Key', description: 'The advance request has no idempotency key. Close and reopen the form before retrying.', color: 'warning' });
    return;
  }
  const selectedTds = applyAdvanceTds.value
    ? advanceTdsMode.value === 'GROSS_UP' ? advanceTdsData.value?.grossUpOption : advanceTdsData.value?.standardOption
    : null;
  if (applyAdvanceTds.value && (
    advanceTdsData.value?.isAuthoritative !== true ||
    !selectedTds ||
    !Number.isFinite(Number(selectedTds.tdsAmount)) ||
    !Number.isFinite(Number(selectedTds.grossAmount))
  )) {
    toast.add({ title: 'TDS Required', description: advanceTdsData.value?.warning || 'An authoritative TDS calculation is required before posting this advance.', color: 'warning' });
    return;
  }
  postingAdvance.value = true;
  try {
    let payload: any = {
      period_id: period.value.id,
      amount: Number(advanceForm.amount),
      payment_date: advanceForm.payment_date,
      payment_mode: advanceForm.payment_mode,
      bank_account_id: advanceForm.payment_mode === 'CASH' ? null : advanceForm.bank_account_id,
      idempotency_key: advanceRequestId.value,
      tds_mode: applyAdvanceTds.value ? advanceTdsMode.value : 'NONE',
      tds_rate: applyAdvanceTds.value ? Number(advanceTdsData.value.applicableRate) : 0,
      tds_amount: applyAdvanceTds.value ? Number(selectedTds.tdsAmount) : 0,
      gross_amount: applyAdvanceTds.value ? Number(selectedTds.grossAmount) : Number(advanceForm.amount)
    };

    if (applyAdvanceTds.value) {
      payload.amount = Number(selectedTds.netPayout);
    }

    await payAdvance(payload);
    isAdvanceModalOpen.value = false;
    await loadDetails();
  } catch (err: any) {
    toast.add({ title: 'Payment Failed', description: err.message || 'Error recording advance payment', color: 'error' });
  } finally {
    postingAdvance.value = false;
  }
};

const handleRevokeAdvance = async (adv: any) => {
  const isAllocated = adv.ledger_voucher_group_id === 'ALLOCATED_FROM_LEDGER';
  const confirmed = await confirm({
    title: isAllocated ? 'Revoke Allocated Advance' : 'Revoke Advance',
    message: isAllocated
      ? `Revoke allocated advance of ₹${formatINR(adv.amount)}?`
      : `Revoke advance of ₹${formatINR(adv.amount)} paid on ${formatDate(adv.payment_date)}?`,
    warningText: isAllocated
      ? 'This will remove the advance deduction from this work period.'
      : 'This will delete the advance and reverse the ledger voucher.',
    variant: 'danger',
    confirmLabel: 'Revoke Advance',
  });

  if (confirmed) {
    revokingAdvanceId.value = adv.id;
    try {
      await deleteAdvance(adv.id);
      await loadDetails();
    } catch (err: any) {
      toast.add({ title: 'Revoke Failed', description: err.message || 'Error revoking advance', color: 'error' });
    } finally {
      revokingAdvanceId.value = null;
    }
  }
};

const allocatingAdvanceId = ref<string | null>(null);

const handleAllocateAdvance = async (advanceId: string) => {
  if (!period.value?.id) return;
  allocatingAdvanceId.value = advanceId;
  try {
    const res: any = await allocateAdvance({
      advance_id: advanceId,
      period_id: period.value.id
    });
    if (res.success) {
      await loadDetails();
    }
  } catch (err: any) {
    toast.add({ title: 'Allocation Failed', description: err?.data?.statusMessage || err.message || 'Failed to allocate advance', color: 'error' });
  } finally {
    allocatingAdvanceId.value = null;
  }
};

const handleDeallocateAdvance = async (advanceId: string) => {
  const confirmed = await confirm({
    title: 'Unlink Advance',
    message: 'Unlink this advance from this work period?',
    warningText: 'It will return to general unallocated advances.',
    variant: 'warning',
    confirmLabel: 'Unlink Advance',
  });
  if (!confirmed) return;
  allocatingAdvanceId.value = advanceId;
  try {
    const res: any = await allocateAdvance({
      advance_id: advanceId,
      period_id: null
    });
    if (res.success) {
      await loadDetails();
    }
  } catch (err: any) {
    toast.add({ title: 'Unlink Failed', description: err?.data?.statusMessage || err.message || 'Failed to unlink advance', color: 'error' });
  } finally {
    allocatingAdvanceId.value = null;
  }
};

const openSettlementModal = () => {
  settlementRequestId.value = crypto.randomUUID();
  settlementForm.paid_amount = netPayable.value;
  settlementForm.payment_date = new Date().toISOString().split('T')[0];
  settlementForm.payment_mode = 'CASH';
  settlementForm.bank_account_id = bankAccountOptions.value[0]?.value || '';
  settlementForm.adjustment_reason = '';
  isSettlementModalOpen.value = true;
};

const submitSettlement = async () => {
  if (!settlementRequestId.value) {
    toast.add({ title: 'Missing Request Key', description: 'The settlement request has no idempotency key. Close and reopen the form before retrying.', color: 'warning' });
    return;
  }
  settlingPeriod.value = true;
  try {
    await settlePeriod({
      period_id: period.value.id,
      paid_amount: settlementForm.paid_amount,
      payment_date: settlementForm.payment_date,
      payment_mode: settlementForm.payment_mode,
      bank_account_id: (settlementForm.paid_amount > 0 && settlementForm.payment_mode !== 'CASH') ? settlementForm.bank_account_id : null,
      adjustment_reason: settlementForm.adjustment_reason,
      idempotency_key: settlementRequestId.value
    });
    isSettlementModalOpen.value = false;
    await loadDetails();
  } catch (err: any) {
    toast.add({ title: 'Settlement Failed', description: err.message || 'Error completing settlement', color: 'error' });
  } finally {
    settlingPeriod.value = false;
  }
};

const handleExportExcel = async () => {
  if (!period.value) return;
  try {
    await exportPeriodExcel(period.value.id, period.value.leader_name);
  } catch (err: any) {
    toast.add({ title: 'Export Failed', description: err.message || 'Error downloading Excel report', color: 'error' });
  }
};
</script>
