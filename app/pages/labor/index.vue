<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-950 p-4 w-full mx-auto space-y-4 animate-fadeIn">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-gray-200 dark:border-gray-800 pb-3 shrink-0">
      <div>
        <h1 class="text-xl font-bold text-gray-900 dark:text-white tracking-tight uppercase flex items-center gap-1.5">
          <span>👷</span> Labor Management
        </h1>
        <p class="text-gray-500 dark:text-gray-400 font-medium text-xs mt-0.5">
          Track work batches, worker attendance matrix, and double-entry ledger payouts.
        </p>
      </div>
      <div class="flex gap-2 w-full sm:w-auto">
        <UButton 
          icon="i-lucide-user-plus" 
          label="New Leader" 
          color="neutral" 
          variant="outline" 
          size="xs" 
          class="font-bold cursor-pointer"
          @click="openLeaderModal()" 
        />
        <UButton 
          icon="i-lucide-calendar-days" 
          label="Start Work Period" 
          color="primary" 
          size="xs" 
          class="font-bold cursor-pointer"
          @click="openPeriodModal()" 
        />
      </div>
    </div>

    <!-- Quick Stats -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
      <div class="p-3 bg-gradient-to-r from-teal-600 to-cyan-600 rounded-xl text-white shadow-sm flex items-center justify-between">
        <div>
          <p class="text-[9px] font-bold uppercase tracking-wider opacity-90">Total Labor Leaders</p>
          <p class="text-xl font-black mt-0.5">{{ leaders.length }}</p>
        </div>
        <div class="p-2 bg-white/10 rounded-lg">
          <UIcon name="i-lucide-users" class="w-5 h-5" />
        </div>
      </div>
      <div class="p-3 bg-gradient-to-r from-emerald-600 to-teal-600 rounded-xl text-white shadow-sm flex items-center justify-between">
        <div>
          <p class="text-[9px] font-bold uppercase tracking-wider opacity-90">Active Open Periods</p>
          <p class="text-xl font-black mt-0.5">{{ openPeriodsCount }}</p>
        </div>
        <div class="p-2 bg-white/10 rounded-lg">
          <UIcon name="i-lucide-clock" class="w-5 h-5" />
        </div>
      </div>
      <div class="p-3 bg-gradient-to-r from-gray-800 to-gray-900 rounded-xl text-white shadow-sm flex items-center justify-between">
        <div>
          <p class="text-[9px] font-bold uppercase tracking-wider opacity-90">Total Batches</p>
          <p class="text-xl font-black mt-0.5">{{ periods.length }}</p>
        </div>
        <div class="p-2 bg-white/10 rounded-lg">
          <UIcon name="i-lucide-archive" class="w-5 h-5" />
        </div>
      </div>
    </div>

    <!-- Main Content Grid -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <!-- Recent Work Periods -->
      <div class="lg:col-span-2 space-y-3">
        <div class="flex justify-between items-center">
          <h2 class="text-sm font-bold text-gray-800 dark:text-gray-100 flex items-center gap-1.5">
            <UIcon name="i-lucide-list-checks" class="w-4 h-4 text-teal-500" />
            Recent Work Periods
          </h2>
          <div class="flex items-center gap-1.5">
            <span class="text-[9px] font-bold uppercase text-gray-400 dark:text-gray-500 tracking-wider">Filter:</span>
            <USelect 
              v-model="leaderFilter"
              :items="leaderFilterOptions" 
              size="xs"
              class="w-36 font-semibold cursor-pointer" 
            />
          </div>
        </div>

        <div v-if="loading && periods.length === 0" class="flex justify-center py-12 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl">
          <UIcon name="i-lucide-loader-2" class="w-6 h-6 animate-spin text-teal-500" />
        </div>

        <div v-else-if="filteredPeriods.length === 0" class="bg-white dark:bg-gray-900 border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-xl p-10 text-center">
          <div class="w-12 h-12 bg-gray-50 dark:bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-2">
            <UIcon name="i-lucide-calendar" class="w-6 h-6 text-gray-400 dark:text-gray-600" />
          </div>
          <h3 class="text-gray-900 dark:text-white font-bold text-xs mb-0.5">No work periods found</h3>
          <p class="text-gray-500 dark:text-gray-400 text-[11px] max-w-xs mx-auto">Start a new work period to track worker attendance and settle payments.</p>
        </div>

        <div v-else class="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800 overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead class="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-100 dark:border-gray-800">
                <tr>
                  <th class="px-3.5 py-2.5 text-[9px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Leader / Batch ID</th>
                  <th class="px-3.5 py-2.5 text-[9px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Date Range</th>
                  <th class="px-3.5 py-2.5 text-[9px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Status</th>
                  <th class="px-3.5 py-2.5 text-[9px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-right">Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
                <tr 
                  v-for="p in filteredPeriods" 
                  :key="p.id" 
                  class="hover:bg-gray-50/60 dark:hover:bg-gray-800/30 transition cursor-pointer group"
                  @click="navigateTo(`/labor/period/${p.id}`)"
                >
                  <td class="px-3.5 py-2.5">
                    <div class="font-bold text-xs text-gray-900 dark:text-white group-hover:text-teal-600 dark:group-hover:text-teal-400 transition">{{ p.leader_name }}</div>
                    <div class="text-[9px] text-gray-400 dark:text-gray-500 font-mono">ID: {{ p.id.substring(0, 8) }}</div>
                  </td>
                  <td class="px-3.5 py-2.5 font-semibold text-xs text-gray-600 dark:text-gray-300">
                    {{ formatDate(p.start_date) }} - {{ formatDate(p.end_date) }}
                  </td>
                  <td class="px-3.5 py-2.5">
                    <UBadge 
                      :color="p.status === 'Open' ? 'success' : 'neutral'" 
                      variant="subtle" 
                      size="xs"
                      class="uppercase font-bold tracking-wider text-[8px] px-1.5 py-0.5"
                    >
                      {{ p.status }}
                    </UBadge>
                  </td>
                  <td class="px-3.5 py-2.5 text-right" @click.stop>
                    <div class="flex items-center justify-end gap-1.5">
                      <!-- Edit / Rectify Period (Open only) -->
                      <UButton 
                        v-if="p.status === 'Open'"
                        icon="i-lucide-pencil" 
                        variant="ghost" 
                        color="neutral" 
                        size="xs" 
                        class="cursor-pointer"
                        title="Rectify / Edit Period Dates"
                        @click="openPeriodModal(p)"
                      />
                      <!-- Delete Period (Open only) -->
                      <UButton 
                        v-if="p.status === 'Open'"
                        icon="i-lucide-trash-2" 
                        variant="ghost" 
                        color="error" 
                        size="xs" 
                        class="cursor-pointer"
                        title="Delete Period"
                        @click="handleDeletePeriod(p.id)"
                      />
                      <!-- Reopen / Unsettle Period (Settled only) -->
                      <UButton 
                        v-if="p.status === 'Settled'"
                        icon="i-lucide-rotate-ccw" 
                        variant="ghost" 
                        color="warning" 
                        size="xs" 
                        class="cursor-pointer"
                        title="Reopen / Unsettle Period"
                        @click="handleUnsettlePeriod(p.id, p.leader_name)"
                      />
                      <UButton 
                        label="Worksheet" 
                        size="xs" 
                        color="primary" 
                        variant="solid"
                        class="font-bold cursor-pointer text-[10px] py-1 px-2.5" 
                        :to="`/labor/period/${p.id}`" 
                      />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Leaders Sidebar -->
      <div class="space-y-3">
        <h2 class="text-sm font-bold text-gray-800 dark:text-gray-100 flex items-center gap-1.5">
          <UIcon name="i-lucide-users" class="w-4 h-4 text-teal-500" />
          Labor Leaders
        </h2>
        <div class="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-200 dark:border-gray-800 p-2 divide-y divide-gray-100 dark:divide-gray-800">
          <div v-if="leaders.length === 0" class="text-gray-400 dark:text-gray-500 text-xs text-center py-8 italic font-medium">
            No leaders registered yet.
          </div>
          <div 
            v-else 
            v-for="l in leaders" 
            :key="l.id" 
            class="p-2.5 flex flex-col group hover:bg-gray-50 dark:hover:bg-gray-800/30 transition rounded-lg"
          >
            <div class="flex justify-between items-center mb-0.5">
              <div class="font-bold text-xs text-gray-900 dark:text-white">{{ l.name }}</div>
              <div class="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <UButton 
                  icon="i-lucide-edit-3" 
                  variant="ghost" 
                  color="neutral" 
                  size="xs" 
                  class="cursor-pointer p-1"
                  @click="openLeaderModal(l)" 
                />
                <UButton 
                  icon="i-lucide-trash-2" 
                  variant="ghost" 
                  color="error" 
                  size="xs" 
                  class="cursor-pointer p-1"
                  @click="handleDeleteLeader(l.id, l.name)" 
                />
              </div>
            </div>
            
            <div class="flex justify-between items-center mb-1">
              <div class="text-[10px] text-gray-500 dark:text-gray-400 font-medium flex items-center gap-1">
                <span>📞</span> {{ l.phone || 'No phone recorded' }}
              </div>
              <UBadge 
                :color="l.status === 'Active' ? 'primary' : 'neutral'" 
                variant="subtle" 
                size="xs"
                class="uppercase font-bold text-[8px] px-1 py-0.2"
              >
                {{ l.status }}
              </UBadge>
            </div>

            <!-- PAN & Aadhaar Badges -->
            <div v-if="l.pan || l.aadhaar_number" class="flex flex-wrap gap-1 mb-1.5">
              <span v-if="l.pan" class="text-[8px] font-mono font-bold bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 px-1 py-0.2 rounded border border-purple-200 dark:border-purple-800">
                PAN: {{ l.pan }}
              </span>
              <span v-if="l.aadhaar_number" class="text-[8px] font-mono font-bold bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-1 py-0.2 rounded border border-amber-200 dark:border-amber-800">
                Aadhaar: {{ l.aadhaar_number }}
              </span>
            </div>

            <div v-if="l.bank_name" class="bg-gray-50 dark:bg-gray-800/40 p-2 rounded-md border border-gray-100 dark:border-gray-800 space-y-0.5">
              <div class="flex items-center gap-1 text-[9px] font-bold text-gray-500 dark:text-gray-400">
                <UIcon name="i-lucide-landmark" class="w-3 h-3 text-teal-500" />
                {{ l.bank_name }}
              </div>
              <div class="text-[8px] font-mono text-gray-400 pl-4">
                {{ l.account_number || 'No A/C' }} • {{ l.ifsc_code || 'No IFSC' }}
              </div>
            </div>
            <div v-else class="text-[8px] text-gray-400 dark:text-gray-600 italic">No bank details added</div>

            <!-- Direct Advance Action -->
            <div class="mt-2 pt-2 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <span class="text-[9px] font-semibold text-gray-400">Direct Payment</span>
              <UButton 
                icon="i-lucide-banknotes" 
                label="Pay Advance" 
                color="warning" 
                variant="subtle" 
                size="xs" 
                class="font-bold cursor-pointer text-[10px] py-1 px-2.5"
                @click="openDirectAdvanceModal(l)" 
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Unified Master Party/Account Modal for Labor Leaders -->
    <PartyAccountMasterModal
      v-model="isLeaderModalOpen"
      :account-id="editingLeaderAccountId"
      :initial-data="editingLeader"
      default-type="LABOR_LEADER"
      @saved="onLeaderSaved"
    />

    <!-- Period Modal -->
    <UModal v-model:open="isPeriodModalOpen" :title="editingPeriod ? 'Edit Work Period' : 'Start Work Period'">
      <template #content>
        <div class="bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-xl border border-gray-100 dark:border-gray-800 p-6 space-y-4">
          <div class="border-b border-gray-100 dark:border-gray-800 pb-3 flex justify-between items-center">
            <div>
              <h3 class="text-base font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                {{ editingPeriod ? 'Rectify / Edit Work Period' : 'Start New Work Period' }}
              </h3>
              <p v-if="editingPeriod" class="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                Update period date range or leader.
              </p>
            </div>
            <UButton icon="i-lucide-x" size="xs" color="neutral" variant="ghost" @click="isPeriodModalOpen = false" />
          </div>

          <form @submit.prevent="submitPeriod" class="space-y-4 text-xs">
            <div class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Select Labor Leader*</label>
              <USelect 
                v-model="periodForm.leader_id" 
                :items="leaderSelectOptions" 
                size="sm"
                class="w-full font-semibold cursor-pointer" 
              />
            </div>
            <div class="grid grid-cols-2 gap-4">
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Start Date*</label>
                <UInput v-model="periodForm.start_date" type="date" size="sm" class="w-full font-semibold cursor-pointer" required />
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">End Date*</label>
                <UInput v-model="periodForm.end_date" type="date" size="sm" class="w-full font-semibold cursor-pointer" required />
              </div>
            </div>

            <div class="flex justify-end gap-2.5 pt-3 border-t border-gray-100 dark:border-gray-800">
              <UButton label="Cancel" variant="ghost" color="neutral" size="sm" @click="isPeriodModalOpen = false" />
              <UButton type="submit" :label="editingPeriod ? 'Update Period' : 'Initialize Period'" color="primary" variant="solid" size="sm" class="font-bold cursor-pointer" :loading="savingPeriod" />
            </div>
          </form>
        </div>
      </template>
    </UModal>

    <!-- Direct Advance Modal -->
    <UModal v-model:open="isAdvanceModalOpen" :title="`Issue Advance: ${selectedAdvanceLeader?.name || ''}`">
      <template #content>
        <div class="bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-xl border border-gray-100 dark:border-gray-800 p-6 space-y-4 max-w-lg mx-auto">
          <div class="border-b border-gray-100 dark:border-gray-800 pb-3 flex justify-between items-center">
            <div>
              <h3 class="text-base font-bold text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                <span>💸</span> Issue Advance Payout
              </h3>
              <p class="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                Leader: <span class="font-bold text-gray-900 dark:text-white">{{ selectedAdvanceLeader?.name }}</span>
                <span v-if="selectedAdvanceLeader?.pan" class="ml-1.5 font-mono text-[10px] bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 px-1 py-0.2 rounded border border-purple-200 dark:border-purple-800">PAN: {{ selectedAdvanceLeader.pan }}</span>
              </p>
            </div>
            <UButton icon="i-lucide-x" size="xs" color="neutral" variant="ghost" @click="isAdvanceModalOpen = false" />
          </div>

          <form @submit.prevent="submitAdvance" class="space-y-4 text-xs">
            <!-- Period Allocation Dropdown -->
            <div class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider flex items-center justify-between">
                <span>Work Period Allocation</span>
                <span class="text-[9px] text-teal-600 dark:text-teal-400 font-semibold lowercase">unallocated is supported</span>
              </label>
              <USelect 
                v-model="advanceTargetPeriodId" 
                :items="advanceTargetPeriodOptions" 
                size="sm"
                class="w-full font-semibold cursor-pointer" 
              />
              <p class="text-[10px] text-gray-400 dark:text-gray-500 italic mt-0.5">
                {{ !advanceTargetPeriodId ? '📌 Unallocated: Records as an advance on account. Can be allocated to a period when created.' : '🗓️ Will be allocated directly to this open work period.' }}
              </p>
            </div>

            <!-- Amount & Payment Date -->
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Amount (₹)*</label>
                <UInput 
                  v-model.number="advanceForm.amount" 
                  type="number" 
                  step="0.01" 
                  min="1" 
                  size="sm" 
                  placeholder="0.00"
                  class="w-full font-mono font-bold" 
                  required 
                />
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Payment Date*</label>
                <UInput 
                  v-model="advanceForm.payment_date" 
                  type="date" 
                  size="sm" 
                  class="w-full font-semibold cursor-pointer" 
                  required 
                />
              </div>
            </div>

            <!-- Payment Mode -->
            <div class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Payment Mode*</label>
              <div class="grid grid-cols-2 gap-2">
                <button 
                  type="button" 
                  class="py-1.5 px-3 rounded-lg border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                  :class="advanceForm.payment_mode === 'BANK' ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-500 text-teal-700 dark:text-teal-300' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'"
                  @click="advanceForm.payment_mode = 'BANK'"
                >
                  <UIcon name="i-lucide-landmark" class="w-3.5 h-3.5" />
                  Bank Transfer
                </button>
                <button 
                  type="button" 
                  class="py-1.5 px-3 rounded-lg border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                  :class="advanceForm.payment_mode === 'CASH' ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 text-amber-700 dark:text-amber-300' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'"
                  @click="advanceForm.payment_mode = 'CASH'"
                >
                  <UIcon name="i-lucide-banknote" class="w-3.5 h-3.5" />
                  Cash
                </button>
              </div>
            </div>

            <!-- Bank Account Selector (if BANK) -->
            <div v-if="advanceForm.payment_mode === 'BANK'" class="space-y-1 animate-fadeIn">
              <label class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Paid From Bank Account*</label>
              <USelect 
                v-model="advanceForm.bank_account_id" 
                :items="bankAccountOptions" 
                size="sm"
                class="w-full font-semibold cursor-pointer" 
                required 
              />
            </div>

            <!-- Statutory TDS Assistant (Section 194C) -->
            <div class="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-800 space-y-2.5">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs">⚖️</span>
                  <span class="font-bold text-[11px] text-gray-800 dark:text-gray-200 uppercase tracking-wider">Statutory TDS Assistant (Sec 194C)</span>
                </div>
                <input 
                  type="checkbox" 
                  v-model="applyAdvanceTds" 
                  class="rounded text-teal-600 focus:ring-teal-500 cursor-pointer w-4 h-4" 
                />
              </div>

              <div v-if="applyAdvanceTds" class="space-y-2 pt-1 border-t border-gray-200 dark:border-gray-700 animate-fadeIn">
                <div v-if="loadingAdvanceTds" class="flex items-center gap-1.5 text-xs text-gray-500">
                  <UIcon name="i-lucide-loader-2" class="w-3.5 h-3.5 animate-spin text-teal-500" />
                  Evaluating statutory thresholds...
                </div>
                <div v-else-if="advanceTdsData" class="space-y-2">
                  <div class="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      class="p-2 rounded-lg border text-left transition cursor-pointer"
                      :class="advanceTdsMode === 'GROSS_UP' ? 'bg-purple-50 dark:bg-purple-950/40 border-purple-500 text-purple-900 dark:text-purple-200' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'"
                      @click="advanceTdsMode = 'GROSS_UP'"
                    >
                      <div class="font-bold text-[10px] uppercase">Tax Borne by Firm (195A)</div>
                      <div class="text-[9px] opacity-80 mt-0.5">Leader gets ₹{{ formatINR(advanceForm.amount) }} net</div>
                      <div class="text-xs font-mono font-bold mt-1 text-purple-600 dark:text-purple-400">
                        + TDS: ₹{{ formatINR(advanceTdsData.grossUpOption?.tdsAmount) }}
                      </div>
                    </button>
                    <button
                      type="button"
                      class="p-2 rounded-lg border text-left transition cursor-pointer"
                      :class="advanceTdsMode === 'DEDUCT' ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-500 text-teal-900 dark:text-teal-200' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'"
                      @click="advanceTdsMode = 'DEDUCT'"
                    >
                      <div class="font-bold text-[10px] uppercase">Standard TDS Deduction (194C)</div>
                      <div class="text-[9px] opacity-80 mt-0.5">TDS deducted from advance</div>
                      <div class="text-xs font-mono font-bold mt-1 text-teal-600 dark:text-teal-400">
                        Net: ₹{{ formatINR(advanceTdsData.standardOption?.netPayout) }}
                      </div>
                    </button>
                  </div>

                  <!-- Summary Box -->
                  <div class="bg-white dark:bg-gray-900 p-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-[11px] space-y-1 font-mono">
                    <div class="flex justify-between text-gray-500">
                      <span>Rate ({{ advanceTdsData.entityType }}):</span>
                      <span class="font-bold text-gray-900 dark:text-white">{{ advanceTdsData.applicableRate }}%</span>
                    </div>
                    <div class="flex justify-between text-gray-500">
                      <span>Gross Payment:</span>
                      <span class="font-bold text-gray-900 dark:text-white">
                        ₹{{ formatINR(advanceTdsMode === 'GROSS_UP' ? advanceTdsData.grossUpOption?.grossAmount : advanceTdsData.standardOption?.grossAmount) }}
                      </span>
                    </div>
                    <div class="flex justify-between text-purple-600 dark:text-purple-400">
                      <span>TDS Liability:</span>
                      <span class="font-bold">
                        ₹{{ formatINR(advanceTdsMode === 'GROSS_UP' ? advanceTdsData.grossUpOption?.tdsAmount : advanceTdsData.standardOption?.tdsAmount) }}
                      </span>
                    </div>
                    <div class="flex justify-between text-teal-600 dark:text-teal-400 pt-1 border-t border-gray-100 dark:border-gray-800 font-bold">
                      <span>Net Outflow:</span>
                      <span>
                        ₹{{ formatINR(advanceTdsMode === 'GROSS_UP' ? advanceTdsData.grossUpOption?.netPayout : advanceTdsData.standardOption?.netPayout) }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Modal Action Buttons -->
            <div class="flex justify-end gap-2.5 pt-3 border-t border-gray-100 dark:border-gray-800">
              <UButton label="Cancel" variant="ghost" color="neutral" size="sm" @click="isAdvanceModalOpen = false" />
              <UButton 
                type="submit" 
                label="Confirm & Issue Advance" 
                color="warning" 
                variant="solid" 
                size="sm" 
                class="font-bold cursor-pointer" 
                :loading="postingAdvance" 
              />
            </div>
          </form>
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, reactive, watch } from 'vue';
import { useLabor } from '~/composables/useLabor';
import { useBanking } from '~/composables/useBanking';
import { useAccounting } from '~/composables/useAccounting';
import { useConfirm } from '~/composables/useConfirm';
import PartyAccountMasterModal from '@/components/accounting/PartyAccountMasterModal.vue';

definePageMeta({
  layout: 'default'
});

const toast = useToast();
const { confirm } = useConfirm();
const { fetchBankAccounts, bankAccounts } = useBanking();
const { checkTdsThreshold } = useAccounting();

const { 
  loading, 
  leaders, 
  periods, 
  fetchLeaders, 
  createLeader, 
  updateLeader, 
  deleteLeader, 
  fetchPeriods, 
  createPeriod, 
  updatePeriod,
  deletePeriod,
  unsettlePeriod,
  payAdvance
} = useLabor();

const leaderFilter = ref('All Leaders');
const isLeaderModalOpen = ref(false);
const editingLeader = ref<any>(null);
const editingLeaderAccountId = ref<string | null>(null);

const isPeriodModalOpen = ref(false);
const editingPeriod = ref<any>(null);
const savingPeriod = ref(false);

const periodForm = reactive({
  leader_id: '',
  start_date: new Date().toISOString().split('T')[0],
  end_date: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
});

onMounted(async () => {
  await Promise.all([
    fetchLeaders(),
    fetchPeriods(),
    fetchBankAccounts()
  ]);
});

const formatINR = (val: number) => {
  return Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

// Direct Advance State
const isAdvanceModalOpen = ref(false);
const postingAdvance = ref(false);
const selectedAdvanceLeader = ref<any>(null);
const advanceTargetPeriodId = ref<string>('');
const advanceForm = reactive({
  amount: 0,
  payment_date: new Date().toISOString().split('T')[0],
  payment_mode: 'BANK',
  bank_account_id: ''
});
const applyAdvanceTds = ref(false);
const advanceTdsMode = ref<'GROSS_UP' | 'DEDUCT'>('GROSS_UP');
const advanceTdsData = ref<any>(null);
const loadingAdvanceTds = ref(false);

const advanceTargetPeriodOptions = computed(() => {
  if (!selectedAdvanceLeader.value) return [{ label: '📌 Unallocated (Advance on Account)', value: '' }];
  const leaderOpenPeriods = periods.value.filter(
    (p: any) => p.leader_id === selectedAdvanceLeader.value.id && p.status === 'Open'
  );
  return [
    { label: '📌 Unallocated (Advance on Account)', value: '' },
    ...leaderOpenPeriods.map((p: any) => ({
      label: `🗓️ Work Period #${p.id.substring(0, 8)} (${formatDate(p.start_date)} - ${formatDate(p.end_date)})`,
      value: p.id
    }))
  ];
});

const bankAccountOptions = computed(() => {
  return bankAccounts.value.map((b: any) => ({
    label: `${b.account_name} (${b.bank_name || 'Bank'})`,
    value: b._id
  }));
});

const openDirectAdvanceModal = (leader: any) => {
  selectedAdvanceLeader.value = leader;
  advanceTargetPeriodId.value = '';
  advanceForm.amount = 0;
  advanceForm.payment_date = new Date().toISOString().split('T')[0];
  advanceForm.payment_mode = 'BANK';
  advanceForm.bank_account_id = bankAccounts.value[0]?._id || '';
  applyAdvanceTds.value = false;
  advanceTdsMode.value = 'GROSS_UP';
  advanceTdsData.value = null;
  isAdvanceModalOpen.value = true;
};

const fetchAdvanceTds = async () => {
  if (!applyAdvanceTds.value || !selectedAdvanceLeader.value || !advanceForm.amount || advanceForm.amount <= 0) {
    advanceTdsData.value = null;
    return;
  }
  loadingAdvanceTds.value = true;
  try {
    const res: any = await checkTdsThreshold({
      leaderId: selectedAdvanceLeader.value.id,
      accountHead: selectedAdvanceLeader.value.name,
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

const submitAdvance = async () => {
  if (!selectedAdvanceLeader.value || !advanceForm.amount || advanceForm.amount <= 0) return;
  postingAdvance.value = true;
  try {
    const selectedTds = applyAdvanceTds.value
      ? advanceTdsMode.value === 'GROSS_UP' ? advanceTdsData.value?.grossUpOption : advanceTdsData.value?.standardOption
      : null;

    const payload: any = {
      leader_id: selectedAdvanceLeader.value.id,
      period_id: advanceTargetPeriodId.value || null,
      amount: applyAdvanceTds.value && selectedTds ? Number(selectedTds.netPayout) : Number(advanceForm.amount),
      payment_date: advanceForm.payment_date,
      payment_mode: advanceForm.payment_mode,
      bank_account_id: advanceForm.payment_mode === 'CASH' ? null : advanceForm.bank_account_id,
      idempotency_key: crypto.randomUUID(),
      tds_mode: applyAdvanceTds.value ? advanceTdsMode.value : 'NONE',
      tds_rate: applyAdvanceTds.value && advanceTdsData.value ? Number(advanceTdsData.value.applicableRate) : 0,
      tds_amount: applyAdvanceTds.value && selectedTds ? Number(selectedTds.tdsAmount) : 0,
      gross_amount: applyAdvanceTds.value && selectedTds ? Number(selectedTds.grossAmount) : Number(advanceForm.amount)
    };

    await payAdvance(payload);
    isAdvanceModalOpen.value = false;
    toast.add({
      title: 'Advance Recorded',
      description: `Advance of ₹${formatINR(Number(advanceForm.amount))} issued to ${selectedAdvanceLeader.value.name}${advanceTargetPeriodId.value ? ' (allocated to period)' : ' (unallocated on account)'}.`,
      icon: 'i-lucide-check-circle-2',
      color: 'success'
    });
    await Promise.all([
      fetchLeaders(),
      fetchPeriods()
    ]);
  } catch (err: any) {
    toast.add({ title: 'Advance Error', description: err.message || 'Error recording advance', color: 'error' });
  } finally {
    postingAdvance.value = false;
  }
};

const openPeriodsCount = computed(() => {
  return periods.value.filter((p: any) => p.status === 'Open').length;
});

const leaderFilterOptions = computed(() => {
  return ['All Leaders', ...leaders.value.map((l: any) => l.name)];
});

const leaderSelectOptions = computed(() => {
  return leaders.value
    .filter((l: any) => l.status === 'Active')
    .map((l: any) => ({ label: l.name, value: l.id }));
});

const filteredPeriods = computed(() => {
  if (!leaderFilter.value || leaderFilter.value === 'All Leaders') {
    return periods.value;
  }
  return periods.value.filter((p: any) => p.leader_name === leaderFilter.value);
});

const formatDate = (dateStr: string) => {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

const openLeaderModal = (leader: any = null) => {
  editingLeader.value = leader ? {
    ...leader,
    account_name: leader.name,
    account_type: 'LABOR_LEADER',
    name: leader.name,
    phone: leader.phone || '',
    pan: leader.pan || '',
    aadhaar_number: leader.aadhaar_number || '',
    bank_name: leader.bank_name || '',
    account_number: leader.account_number || '',
    ifsc_code: leader.ifsc_code || '',
    status: leader.status || 'Active'
  } : null;
  editingLeaderAccountId.value = null;
  isLeaderModalOpen.value = true;
};

const onLeaderSaved = async () => {
  await fetchLeaders();
};

const handleDeleteLeader = async (id: string, name: string) => {
  const confirmed = await confirm({
    title: 'Delete Leader',
    message: `Are you sure you want to delete leader "${name}"?`,
    variant: 'danger',
    confirmLabel: 'Delete Leader',
  });
  if (confirmed) {
    try {
      await deleteLeader(id);
      await fetchLeaders();
    } catch (err: any) {
      toast.add({ title: 'Delete Failed', description: err.message || 'Failed to delete leader', color: 'error' });
    }
  }
};

const openPeriodModal = (period: any = null) => {
  editingPeriod.value = period;
  if (period) {
    periodForm.leader_id = period.leader_id;
    periodForm.start_date = period.start_date.split('T')[0];
    periodForm.end_date = period.end_date.split('T')[0];
  } else {
    periodForm.leader_id = leaderSelectOptions.value[0]?.value || '';
    periodForm.start_date = new Date().toISOString().split('T')[0];
    periodForm.end_date = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
  }
  isPeriodModalOpen.value = true;
};

const submitPeriod = async () => {
  if (!periodForm.leader_id || !periodForm.start_date || !periodForm.end_date) return;
  savingPeriod.value = true;
  try {
    if (editingPeriod.value) {
      await updatePeriod(editingPeriod.value.id, periodForm);
    } else {
      await createPeriod(periodForm);
    }
    isPeriodModalOpen.value = false;
    await fetchPeriods();
  } catch (err: any) {
    toast.add({ title: 'Save Failed', description: err.message || 'Error saving work period', color: 'error' });
  } finally {
    savingPeriod.value = false;
  }
};

const handleUnsettlePeriod = async (id: string, leaderName: string) => {
  const confirmed = await confirm({
    title: 'Reopen & Unsettle Period',
    message: `Are you sure you want to reopen and unsettle the work period for ${leaderName}?`,
    warningText: 'This will reverse the settlement voucher in General Accounting and restore the period to Open status.',
    variant: 'warning',
    confirmLabel: 'Reopen Period',
  });
  if (confirmed) {
    try {
      await unsettlePeriod(id);
      await fetchPeriods();
    } catch (err: any) {
      toast.add({ title: 'Reopen Failed', description: err.message || 'Failed to reopen work period', color: 'error' });
    }
  }
};

const handleDeletePeriod = async (id: string) => {
  const confirmed = await confirm({
    title: 'Delete Open Work Period',
    message: 'Are you sure you want to delete this open work period?',
    warningText: 'Any unreversed advances will be safely reversed.',
    variant: 'danger',
    confirmLabel: 'Delete Period',
  });
  if (confirmed) {
    try {
      await deletePeriod(id);
      await fetchPeriods();
    } catch (err: any) {
      toast.add({ title: 'Delete Failed', description: err.message || 'Failed to delete work period', color: 'error' });
    }
  }
};
</script>
