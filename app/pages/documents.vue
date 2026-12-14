<template>
  <div class="h-[calc(100vh-64px)] flex flex-col p-4 bg-gray-50 dark:bg-black gap-3 overflow-hidden">
    <!-- Header -->
    <DocHeader @add="openAddModal" @telegram="isTelegramModalOpen = true" />

    <!-- Tab Selector -->
    <div class="flex items-center justify-between gap-2 flex-wrap shrink-0">
      <div class="flex items-center gap-1 bg-white/70 dark:bg-gray-900/70 border border-gray-200 dark:border-gray-800 p-0.5 rounded-lg w-fit text-[10px] font-bold uppercase tracking-wider">
        <UButton
          @click="activeTab = 'dashboard'"
          size="xs"
          :color="activeTab === 'dashboard' ? 'primary' : 'neutral'"
          :variant="activeTab === 'dashboard' ? 'solid' : 'ghost'"
          icon="i-lucide-bar-chart-3"
          class="font-black uppercase cursor-pointer"
        >
          Dashboard
        </UButton>
        <UButton
          @click="activeTab = 'details'"
          size="xs"
          :color="activeTab === 'details' ? 'primary' : 'neutral'"
          :variant="activeTab === 'details' ? 'solid' : 'ghost'"
          icon="i-lucide-folder-open"
          class="font-black uppercase cursor-pointer"
        >
          Registry Details ({{ rawDocuments.length }})
        </UButton>
      </div>

      <div v-if="warningDocsCount > 0" class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-800 dark:text-amber-300">
        <UIcon name="i-lucide-alert-triangle" class="w-3.5 h-3.5 text-amber-600" />
        <span>{{ warningDocsCount }} WO{{ warningDocsCount === 1 ? '' : 's' }} over-billed or over-paid</span>
      </div>
    </div>

    <!-- Tab 1: Dashboard View -->
    <div v-if="activeTab === 'dashboard'" class="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
      <!-- Client vs Subcontractor Commercial Strips -->
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <!-- Client Work Orders (Receivable) -->
        <div class="bg-white dark:bg-gray-900 rounded-xl border border-teal-100 dark:border-teal-900/50 p-3.5 shadow-2xs space-y-2.5">
          <div class="flex items-center justify-between">
            <h3 class="text-[10px] font-black uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
              <UIcon name="i-lucide-briefcase" class="w-3.5 h-3.5" />
              <span>Client Work Orders — Receivable ({{ clientStats.count }})</span>
            </h3>
            <UButton @click="jumpToCategory('CLIENT_WO')" size="xs" variant="link" color="primary" class="text-[10px] font-bold cursor-pointer p-0">
              View All →
            </UButton>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div class="p-2.5 rounded-lg bg-slate-50 dark:bg-gray-800/60">
              <span class="text-[9px] font-bold text-gray-400 uppercase block">Final Agreement</span>
              <span class="text-sm font-extrabold text-gray-900 dark:text-gray-100 font-mono">{{ formatCurrency(clientStats.finalAgreement) }}</span>
            </div>
            <div class="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30">
              <span class="text-[9px] font-bold text-indigo-700 dark:text-indigo-400 uppercase block">RA Billed</span>
              <span class="text-sm font-extrabold text-indigo-700 dark:text-indigo-300 font-mono">{{ formatCurrency(clientStats.totalBilled) }}</span>
            </div>
            <div class="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30">
              <span class="text-[9px] font-bold text-emerald-700 dark:text-emerald-400 uppercase block">Received</span>
              <span class="text-sm font-extrabold text-emerald-700 dark:text-emerald-300 font-mono">{{ formatCurrency(clientStats.totalPaid) }}</span>
            </div>
            <div class="p-2.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/30">
              <span class="text-[9px] font-bold text-amber-700 dark:text-amber-400 uppercase block">Balance Due</span>
              <span class="text-sm font-extrabold text-amber-700 dark:text-amber-300 font-mono">{{ formatCurrency(clientStats.balance) }}</span>
            </div>
          </div>
        </div>

        <!-- Subcontractor Work Orders (Payable) -->
        <div class="bg-white dark:bg-gray-900 rounded-xl border border-amber-100 dark:border-amber-900/50 p-3.5 shadow-2xs space-y-2.5">
          <div class="flex items-center justify-between">
            <h3 class="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <UIcon name="i-lucide-hard-hat" class="w-3.5 h-3.5" />
              <span>Subcontractor Work Orders — Payable ({{ subStats.count }})</span>
            </h3>
            <UButton @click="jumpToCategory('SUBCONTRACT_WO')" size="xs" variant="link" color="warning" class="text-[10px] font-bold cursor-pointer p-0">
              View All →
            </UButton>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div class="p-2.5 rounded-lg bg-slate-50 dark:bg-gray-800/60">
              <span class="text-[9px] font-bold text-gray-400 uppercase block">Final Agreement</span>
              <span class="text-sm font-extrabold text-gray-900 dark:text-gray-100 font-mono">{{ formatCurrency(subStats.finalAgreement) }}</span>
            </div>
            <div class="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30">
              <span class="text-[9px] font-bold text-indigo-700 dark:text-indigo-400 uppercase block">RA Billed</span>
              <span class="text-sm font-extrabold text-indigo-700 dark:text-indigo-300 font-mono">{{ formatCurrency(subStats.totalBilled) }}</span>
            </div>
            <div class="p-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30">
              <span class="text-[9px] font-bold text-teal-700 dark:text-teal-400 uppercase block">Paid</span>
              <span class="text-sm font-extrabold text-teal-700 dark:text-teal-300 font-mono">{{ formatCurrency(subStats.totalPaid) }}</span>
            </div>
            <div class="p-2.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/30">
              <span class="text-[9px] font-bold text-rose-700 dark:text-rose-400 uppercase block">Balance Payable</span>
              <span class="text-sm font-extrabold text-rose-700 dark:text-rose-300 font-mono">{{ formatCurrency(subStats.balance) }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 4 Secondary KPI Cards -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <UCard class="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-2xs">
          <div class="flex items-center justify-between">
            <div class="space-y-1">
              <span class="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Total Records</span>
              <div class="text-xl font-extrabold text-gray-800 dark:text-gray-100">{{ totalDocsCount }}</div>
            </div>
            <div class="p-2.5 bg-slate-50 dark:bg-slate-900 text-slate-500 rounded-lg flex items-center justify-center shrink-0 w-10 h-10">
              <UIcon name="i-lucide-file-text" class="w-5 h-5" />
            </div>
          </div>
        </UCard>

        <UCard class="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-2xs">
          <div class="flex items-center justify-between">
            <div class="space-y-1">
              <span class="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Compliance Docs</span>
              <div class="text-xl font-extrabold text-sky-600 dark:text-sky-400">{{ complianceDocsCount }}</div>
            </div>
            <div class="p-2.5 bg-sky-50 dark:bg-sky-950/40 text-sky-500 rounded-lg flex items-center justify-center shrink-0 w-10 h-10">
              <UIcon name="i-lucide-shield-check" class="w-5 h-5" />
            </div>
          </div>
        </UCard>

        <UCard class="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-2xs">
          <div class="flex items-center justify-between">
            <div class="space-y-1">
              <span class="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Expiring Soon (&lt;30d)</span>
              <div class="text-xl font-extrabold text-amber-600 dark:text-amber-400">{{ expiringSoonDocsCount }}</div>
            </div>
            <div class="p-2.5 bg-amber-50 dark:bg-amber-950/40 text-amber-500 rounded-lg flex items-center justify-center shrink-0 w-10 h-10">
              <UIcon name="i-lucide-clock" class="w-5 h-5" />
            </div>
          </div>
        </UCard>

        <UCard class="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-2xs">
          <div class="flex items-center justify-between">
            <div class="space-y-1">
              <span class="text-[9px] font-bold text-gray-400 uppercase tracking-wider">Expired Alerts</span>
              <div class="text-xl font-extrabold text-red-600 dark:text-red-400">{{ expiredDocsCount }}</div>
            </div>
            <div class="p-2.5 bg-red-50 dark:bg-red-950/40 text-red-500 rounded-lg flex items-center justify-center shrink-0 w-10 h-10">
              <UIcon name="i-lucide-alert-triangle" class="w-5 h-5" />
            </div>
          </div>
        </UCard>
      </div>

      <!-- Charts Grid -->
      <div class="grid grid-cols-1 lg:grid-cols-5 gap-3.5">
        <div class="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-100 dark:border-gray-800 shadow-2xs lg:col-span-3 flex flex-col h-[300px]">
          <h3 class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
            <UIcon name="i-lucide-bar-chart-2" class="w-3.5 h-3.5 text-teal-500" />
            <span>Work Order Financial Progress (Agreement vs Billed vs Paid)</span>
          </h3>
          <div class="flex-1 min-h-0 relative">
            <canvas ref="barChartRef"></canvas>
          </div>
        </div>

        <div class="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-100 dark:border-gray-800 shadow-2xs lg:col-span-2 flex flex-col h-[300px]">
          <h3 class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
            <UIcon name="i-lucide-pie-chart" class="w-3.5 h-3.5 text-teal-500" />
            <span>Status Distribution</span>
          </h3>
          <div class="flex-1 min-h-0 relative">
            <canvas ref="doughnutChartRef"></canvas>
          </div>
        </div>
      </div>

      <!-- Insights Grid -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <!-- Top Pending Balances -->
        <div class="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-100 dark:border-gray-800 shadow-2xs flex flex-col">
          <h3 class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <UIcon name="i-lucide-indian-rupee" class="w-3.5 h-3.5 text-emerald-500" />
            <span>Top Pending Work Order Balances</span>
          </h3>
          <div class="flex-1 overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-gray-100 dark:border-gray-800">
                  <th class="py-2 text-[10px] font-bold text-gray-400 uppercase">Work Order</th>
                  <th class="py-2 text-[10px] font-bold text-gray-400 uppercase text-right">Final Agmt</th>
                  <th class="py-2 text-[10px] font-bold text-gray-400 uppercase text-right">Balance</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100/50 dark:divide-gray-800/50">
                <tr
                  v-for="doc in topBalanceContracts"
                  :key="doc.id"
                  @click="openDetailModal(doc)"
                  class="hover:bg-gray-50/50 dark:hover:bg-gray-800/40 transition cursor-pointer"
                >
                  <td class="py-2.5 pr-2">
                    <div class="font-semibold text-gray-800 dark:text-gray-200 max-w-[220px] truncate">{{ doc.name }}</div>
                    <div class="text-[10px] text-gray-400">{{ doc.doc_category === 'SUBCONTRACT_WO' ? 'Subcontract' : 'Client WO' }} • {{ doc.party_name || doc.reference_number }}</div>
                  </td>
                  <td class="py-2.5 text-right font-mono text-gray-600 dark:text-gray-300">{{ formatCurrency(doc.final_agreement_amount ?? doc.value) }}</td>
                  <td class="py-2.5 text-right font-mono font-bold text-amber-700 dark:text-amber-400">{{ formatCurrency(doc.agreement_balance ?? 0) }}</td>
                </tr>
                <tr v-if="topBalanceContracts.length === 0">
                  <td colspan="3" class="py-6 text-center text-gray-400 font-medium">No pending Work Order balances.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Top Expiry Risks -->
        <div class="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-100 dark:border-gray-800 shadow-2xs flex flex-col">
          <h3 class="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <UIcon name="i-lucide-alert-circle" class="w-3.5 h-3.5 text-amber-500" />
            <span>Top Expiry Risks (Upcoming)</span>
          </h3>
          <div class="flex-1 overflow-x-auto">
            <table class="w-full text-left text-xs border-collapse">
              <thead>
                <tr class="border-b border-gray-100 dark:border-gray-800">
                  <th class="py-2 text-[10px] font-bold text-gray-400 uppercase">Document Name</th>
                  <th class="py-2 text-[10px] font-bold text-gray-400 uppercase text-center">Expiry Date</th>
                  <th class="py-2 text-[10px] font-bold text-gray-400 uppercase text-center">Urgency</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100/50 dark:divide-gray-800/50">
                <tr
                  v-for="doc in upcomingExpiries"
                  :key="doc.id"
                  @click="openDetailModal(doc)"
                  class="hover:bg-gray-50/50 dark:hover:bg-gray-800/40 transition cursor-pointer"
                >
                  <td class="py-2.5 font-semibold text-gray-800 dark:text-gray-200 max-w-[200px] truncate">{{ doc.name }}</td>
                  <td class="py-2.5 text-center text-gray-500 font-medium">{{ formatDate(doc.expiry_date) }}</td>
                  <td class="py-2.5 text-center">
                    <UBadge
                      v-if="doc.daysRemaining !== null && doc.daysRemaining < 0"
                      color="error"
                      variant="subtle"
                      size="xs"
                      class="font-black uppercase"
                    >
                      Expired ({{ Math.abs(doc.daysRemaining) }}d ago)
                    </UBadge>
                    <UBadge
                      v-else-if="doc.daysRemaining !== null && doc.daysRemaining <= 30"
                      color="warning"
                      variant="subtle"
                      size="xs"
                      class="font-black uppercase"
                    >
                      ⏱️ {{ doc.daysRemaining }}d Left
                    </UBadge>
                    <UBadge
                      v-else-if="doc.daysRemaining !== null"
                      color="success"
                      variant="subtle"
                      size="xs"
                      class="font-black uppercase"
                    >
                      Safe ({{ doc.daysRemaining }}d)
                    </UBadge>
                    <span v-else class="text-gray-400">—</span>
                  </td>
                </tr>
                <tr v-if="upcomingExpiries.length === 0">
                  <td colspan="3" class="py-6 text-center text-gray-400 font-medium">No documents with upcoming expiry dates.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- Tab 2: Details View -->
    <div v-if="activeTab === 'details'" class="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
      <DocFilters
        v-model:searchQuery="searchQuery"
        v-model:categoryFilter="categoryFilter"
        v-model:statusFilter="statusFilter"
        :exporting="exportingExcel"
        @download="downloadExcel"
      />

      <div class="min-h-0">
        <DocTable
          :documents="paginatedDocuments"
          :loading="loading"
          :sortBy="sortBy"
          :sortOrder="sortOrder"
          @manage="openDetailModal"
          @edit="openEditModal"
          @delete="deleteDoc"
          @sort="handleSort"
        />
      </div>

      <DocPagination
        v-if="sortedDocuments.length > 0"
        v-model:currentPage="currentPage"
        v-model:pageSize="pageSize"
        :totalItems="sortedDocuments.length"
      />
    </div>

    <!-- Modal Form (Add / Edit Header) -->
    <UModal v-model:open="isModalOpen" :ui="{ content: 'w-full sm:max-w-2xl md:max-w-3xl lg:max-w-4xl' }">
      <template #content>
        <div class="bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-xl border border-gray-100 dark:border-gray-800 flex flex-col max-h-[90vh]">
          <div class="px-6 py-4 bg-gradient-to-r from-teal-500 to-cyan-500 text-white flex justify-between items-center shrink-0">
            <h2 class="text-sm font-bold uppercase tracking-wider flex items-center gap-2">
              <UIcon :name="isEditMode ? 'i-lucide-edit-3' : 'i-lucide-plus-circle'" class="w-4 h-4" />
              <span>{{ isEditMode ? 'Edit Work Order / Document' : 'Add Work Order / Document' }}</span>
            </h2>
            <UButton
              @click="isModalOpen = false"
              icon="i-lucide-x"
              size="xs"
              color="neutral"
              variant="ghost"
              class="text-white hover:bg-white/20 cursor-pointer"
            />
          </div>

          <div class="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
            <!-- Category & Status Row -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Record Category*</label>
                <USelect
                  v-model="form.docCategory"
                  :items="categorySelectOptions"
                  size="sm"
                  class="w-full font-semibold cursor-pointer"
                />
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Status</label>
                <USelect
                  v-model="form.status"
                  :items="statusOptions"
                  size="sm"
                  class="w-full font-semibold cursor-pointer"
                />
              </div>
            </div>

            <!-- Name & Reference -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Work Order / Document Name*</label>
                <UInput
                  v-model="form.name"
                  type="text"
                  placeholder="e.g. Metro Phase-2 Civil Works"
                  size="sm"
                  class="w-full font-semibold"
                />
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">WO / Reference Number*</label>
                <UInput
                  v-model="form.referenceNumber"
                  type="text"
                  placeholder="e.g. WO/2026/041"
                  size="sm"
                  class="w-full font-semibold"
                />
              </div>
            </div>

            <!-- Party & Project Site -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                  {{ form.docCategory === 'SUBCONTRACT_WO' ? 'Subcontractor / Vendor Name' : 'Client / Issuing Party Name' }}
                </label>
                <UInput
                  v-model="form.partyName"
                  type="text"
                  placeholder="Enter client or contractor name"
                  size="sm"
                  class="w-full font-semibold"
                />
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Project / Site</label>
                <UInput
                  v-model="form.projectSite"
                  type="text"
                  placeholder="e.g. Site-A / Flyover North"
                  size="sm"
                  class="w-full font-semibold"
                />
              </div>
            </div>

            <!-- Description -->
            <div class="space-y-1">
              <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Scope / Description</label>
              <UTextarea
                v-model="form.description"
                :rows="2"
                placeholder="Brief summary of work order scope or document details"
                size="sm"
                class="w-full font-semibold"
              />
            </div>

            <!-- Dates Row -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Start Date</label>
                <UInput v-model="form.startDate" type="date" size="sm" class="w-full font-semibold cursor-pointer" />
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                  {{ form.docCategory === 'COMPLIANCE' ? 'Original Expiry Date*' : 'Completion / Expiry Date' }}
                </label>
                <UInput v-model="form.originalExpiryDate" type="date" size="sm" class="w-full font-semibold cursor-pointer" />
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Extended Expiry Date</label>
                <UInput v-model="form.extendedExpiryDate" type="date" size="sm" class="w-full font-semibold cursor-pointer" />
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Closed Date</label>
                <UInput v-model="form.closedDate" type="date" size="sm" class="w-full font-semibold cursor-pointer" />
              </div>
            </div>

            <!-- Original WO Value & Attachment -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                  {{ form.docCategory === 'COMPLIANCE' ? 'Document / BG Value (INR)' : 'Original Work Order Value (INR)' }}
                </label>
                <UInput
                  v-model.number="form.baseValue"
                  type="number"
                  min="0"
                  step="0.01"
                  size="sm"
                  class="w-full font-semibold"
                />
                <p v-if="isEditMode && form.docCategory !== 'COMPLIANCE'" class="text-[10px] text-gray-400">
                  Use the Work Order workspace ("Manage") to log Variations, Running Bills, and Payments without overwriting this base value.
                </p>
              </div>
              <div class="space-y-1">
                <label class="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Primary Copy Attachment (Max 10 MB)</label>
                <div class="border border-dashed border-gray-200 dark:border-gray-700 hover:border-teal-400 p-2 rounded-lg flex flex-col items-center justify-center transition bg-gray-50/50 dark:bg-gray-800/50">
                  <input
                    :key="uploadInputKey"
                    type="file"
                    @change="handleFileChange"
                    accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                    class="text-xs text-gray-500 focus:outline-none w-full file:mr-2 file:py-0.5 file:px-2 file:rounded file:border-0 file:text-[9px] file:font-bold file:bg-teal-50 dark:file:bg-teal-950/60 file:text-teal-700 dark:file:text-teal-400 hover:file:bg-teal-100 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>

          <div class="px-5 py-3.5 bg-gray-50 dark:bg-gray-800/80 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-2.5 shrink-0">
            <UButton @click="isModalOpen = false" color="warning" variant="solid" size="xs" class="font-bold cursor-pointer">
              Cancel
            </UButton>
            <UButton @click="submitForm" :loading="loading" color="primary" variant="solid" size="xs" class="font-bold cursor-pointer">
              {{ isEditMode ? 'Save Changes' : 'Create Record' }}
            </UButton>
          </div>
        </div>
      </template>
    </UModal>

    <!-- Work Order Detail Workspace Modal -->
    <WorkOrderDetailModal
      v-model:open="isDetailModalOpen"
      :detail="activeDetail"
      :loading="detailLoading"
      @updated="handleDetailUpdated"
      @edit-header="openEditFromDetail"
    />

    <!-- Telegram Notifications Modal -->
    <UModal v-model:open="isTelegramModalOpen" :ui="{ content: 'w-full sm:max-w-lg' }">
      <template #content>
        <div class="bg-white dark:bg-gray-900 rounded-xl overflow-hidden shadow-xl border border-gray-100 dark:border-gray-800 flex flex-col">
          <div class="px-5 py-3.5 bg-gradient-to-r from-sky-500 to-teal-500 text-white flex justify-between items-center">
            <h2 class="text-sm font-bold uppercase tracking-wider flex items-center gap-2">
              <UIcon name="i-lucide-bell" class="w-4 h-4" />
              <span>Telegram Expiry Notifications</span>
            </h2>
            <UButton
              @click="isTelegramModalOpen = false"
              icon="i-lucide-x"
              size="xs"
              color="neutral"
              variant="ghost"
              class="text-white hover:bg-white/20 cursor-pointer"
            />
          </div>
          <div class="p-5">
            <ConnectTelegramCard />
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, computed, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import { api } from '../utils/api'
import { useDocuments, type DocumentDetailBundle, type DocumentItem } from '../composables/useDocuments'
import { useConfirm } from '../composables/useConfirm'
import { useToast } from '#imports'
import * as ExcelJS from 'exceljs'
import { Chart, BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend, ArcElement, DoughnutController } from 'chart.js'
import DocHeader from '../components/documents/DocHeader.vue'
import DocFilters from '../components/documents/DocFilters.vue'
import DocTable from '../components/documents/DocTable.vue'
import DocPagination from '../components/documents/DocPagination.vue'
import ConnectTelegramCard from '../components/documents/ConnectTelegramCard.vue'
import WorkOrderDetailModal from '../components/documents/WorkOrderDetailModal.vue'
import {
  DOC_CATEGORY_OPTIONS,
  DOC_STATUS_OPTIONS,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  validateAttachmentMeta,
  type DocCategory,
} from '../../shared/utils/documents-calc'

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend, ArcElement, DoughnutController)

definePageMeta({
  layout: 'default',
})

const { selectedFirmId } = useAuth()
const route = useRoute()
const sourceQuotationId = ref<string | null>(null)
const {
  loading,
  detailLoading,
  documents: rawDocuments,
  fetchDocuments: loadDocs,
  fetchDocumentsForExport,
  fetchDocumentDetail,
  createDocument,
  updateDocument,
  deleteDocument: removeDoc,
} = useDocuments()
const toast = useToast()
const { confirm } = useConfirm()

const activeTab = ref<'dashboard' | 'details'>('dashboard')

let barChart: Chart | null = null
let doughnutChart: Chart | null = null
const barChartRef = ref<HTMLCanvasElement | null>(null)
const doughnutChartRef = ref<HTMLCanvasElement | null>(null)

const searchQuery = ref('')
const categoryFilter = ref('ALL')
const statusFilter = ref('ALL')
const sortBy = ref('expiry_date')
const sortOrder = ref('asc')
const currentPage = ref(1)
const pageSize = ref(10)
const exportingExcel = ref(false)

const isModalOpen = ref(false)
const isTelegramModalOpen = ref(false)
const isDetailModalOpen = ref(false)
const activeDetail = ref<DocumentDetailBundle | null>(null)
const isEditMode = ref(false)
const editingId = ref<string | null>(null)

const categorySelectOptions = DOC_CATEGORY_OPTIONS
const statusOptions = DOC_STATUS_OPTIONS

const form = ref({
  docCategory: 'CLIENT_WO' as DocCategory,
  name: '',
  referenceNumber: '',
  partyName: '',
  projectSite: '',
  description: '',
  startDate: '',
  originalExpiryDate: '',
  closedDate: '',
  extendedExpiryDate: '',
  baseValue: 0,
  status: 'Active',
})
const fileToUpload = ref<File | null>(null)
const uploadInputKey = ref(0)

const fetchDocuments = async () => {
  if (!selectedFirmId.value) return
  try {
    await loadDocs('', sortBy.value, sortOrder.value)
    if (activeTab.value === 'dashboard') {
      renderCharts()
    }
  } catch (err: any) {
    toast.add({ title: 'Error fetching documents', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

const jumpToCategory = (category: DocCategory) => {
  categoryFilter.value = category
  activeTab.value = 'details'
}

const openDetailModal = async (doc: DocumentItem) => {
  isDetailModalOpen.value = true
  activeDetail.value = null
  try {
    activeDetail.value = await fetchDocumentDetail(doc.id)
  } catch (err: any) {
    isDetailModalOpen.value = false
    toast.add({ title: 'Failed to load details', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

const handleDetailUpdated = (detail: DocumentDetailBundle) => {
  activeDetail.value = detail
  fetchDocuments()
}

const openEditFromDetail = (doc: DocumentItem) => {
  isDetailModalOpen.value = false
  openEditModal(doc)
}

// 4-Sheet Excel Export
const downloadExcel = async () => {
  if (sortedDocuments.value.length === 0) {
    toast.add({ title: 'No records', description: 'Nothing to download', color: 'warning' })
    return
  }

  exportingExcel.value = true
  try {
    const res = await fetchDocumentsForExport(searchQuery.value, sortBy.value, sortOrder.value)
    const allDocs: DocumentItem[] = (res.data || []).filter((d: DocumentItem) => {
      if (categoryFilter.value !== 'ALL' && d.doc_category !== categoryFilter.value) return false
      if (statusFilter.value !== 'ALL' && (d.computed_status || d.status) !== statusFilter.value) return false
      return true
    })

    const allowedIds = new Set(allDocs.map((d) => d.id))
    const docNameMap = new Map(allDocs.map((d) => [d.id, `${d.name} (${d.reference_number})`]))
    const variations = (res.variations || []).filter((v: any) => allowedIds.has(v.document_id))
    const runningBills = (res.runningBills || []).filter((b: any) => allowedIds.has(b.document_id))
    const billMap = new Map(runningBills.map((b: any) => [b.id, b.bill_no]))
    const payments = (res.payments || []).filter((p: any) => allowedIds.has(p.document_id))

    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'BusinessPro Suite — Work Orders & Documents'
    workbook.created = new Date()

    // Sheet 1: Summary
    const ws1 = workbook.addWorksheet('Work Order Summary', {
      views: [{ state: 'frozen', xSplit: 0, ySplit: 2, showGridLines: true }],
    })
    ws1.mergeCells('A1:N1')
    const titleCell = ws1.getCell('A1')
    titleCell.value = 'WORK ORDERS & DOCUMENT REGISTRY SUMMARY'
    titleCell.font = { name: 'Segoe UI', size: 14, bold: true, color: { argb: 'FFFFFFFF' } }
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } }
    titleCell.alignment = { vertical: 'middle', horizontal: 'center' }
    ws1.getRow(1).height = 32

    const headers1 = [
      'Category',
      'Name',
      'WO / Ref No',
      'Party Name',
      'Project / Site',
      'Original WO Value',
      'Net Variations',
      'Final Agreement',
      'Total RA Billed',
      'Paid / Received',
      'Agreement Balance',
      'Unbilled Scope',
      'Effective Expiry',
      'Status',
    ]
    const hr1 = ws1.getRow(2)
    hr1.height = 24
    headers1.forEach((h, i) => {
      const c = hr1.getCell(i + 1)
      c.value = h
      c.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
      c.alignment = { vertical: 'middle', horizontal: 'center' }
    })

    ws1.columns = [
      { width: 18 }, { width: 28 }, { width: 20 }, { width: 24 }, { width: 20 },
      { width: 18 }, { width: 16 }, { width: 18 }, { width: 18 }, { width: 18 },
      { width: 18 }, { width: 18 }, { width: 15 }, { width: 15 },
    ]

    allDocs.forEach((doc, idx) => {
      const row = ws1.getRow(3 + idx)
      row.getCell(1).value = doc.doc_category
      row.getCell(2).value = doc.name
      row.getCell(3).value = doc.reference_number
      row.getCell(4).value = doc.party_name || ''
      row.getCell(5).value = doc.project_site || ''
      row.getCell(6).value = Number(doc.base_value ?? doc.value ?? 0)
      row.getCell(7).value = Number(doc.net_variation || 0)
      row.getCell(8).value = Number(doc.final_agreement_amount ?? doc.value ?? 0)
      row.getCell(9).value = Number(doc.total_billed || 0)
      row.getCell(10).value = Number(doc.total_paid || 0)
      row.getCell(11).value = Number(doc.agreement_balance ?? 0)
      row.getCell(12).value = Number(doc.unbilled_scope ?? 0)
      row.getCell(13).value = doc.effective_expiry_date || ''
      row.getCell(14).value = doc.computed_status || doc.status

      for (let col = 6; col <= 12; col++) {
        row.getCell(col).numFmt = '₹#,##0.00'
        row.getCell(col).alignment = { horizontal: 'right', vertical: 'middle' }
      }
    })

    // Sheet 2: Variations
    const ws2 = workbook.addWorksheet('Variations Log')
    ws2.addRow(['Work Order', 'VO No', 'Date', 'Type', 'Amount', 'Extended Expiry', 'Remarks']).font = { bold: true }
    ws2.columns = [{ width: 32 }, { width: 16 }, { width: 14 }, { width: 14 }, { width: 16 }, { width: 16 }, { width: 32 }]
    variations.forEach((v: any) => {
      const r = ws2.addRow([
        docNameMap.get(v.document_id) || v.document_id,
        v.variation_no,
        v.variation_date || '',
        v.variation_type,
        Number(v.amount || 0),
        v.extended_expiry_date || '',
        v.remarks || '',
      ])
      r.getCell(5).numFmt = '₹#,##0.00'
    })

    // Sheet 3: Running Bills
    const ws3 = workbook.addWorksheet('Running Bills')
    ws3.addRow(['Work Order', 'Bill No', 'Bill Date', 'Bill Amount', 'Remarks']).font = { bold: true }
    ws3.columns = [{ width: 32 }, { width: 16 }, { width: 14 }, { width: 18 }, { width: 34 }]
    runningBills.forEach((b: any) => {
      const r = ws3.addRow([
        docNameMap.get(b.document_id) || b.document_id,
        b.bill_no,
        b.bill_date || '',
        Number(b.bill_amount || 0),
        b.remarks || '',
      ])
      r.getCell(4).numFmt = '₹#,##0.00'
    })

    // Sheet 4: Payments
    const ws4 = workbook.addWorksheet('Payments')
    ws4.addRow(['Work Order', 'Linked RA Bill', 'Payment Date', 'Amount', 'Mode', 'Reference', 'Remarks']).font = { bold: true }
    ws4.columns = [{ width: 32 }, { width: 18 }, { width: 14 }, { width: 18 }, { width: 16 }, { width: 20 }, { width: 30 }]
    payments.forEach((p: any) => {
      const r = ws4.addRow([
        docNameMap.get(p.document_id) || p.document_id,
        p.running_bill_id ? billMap.get(p.running_bill_id) || 'RA Bill' : 'On Account / Advance',
        p.payment_date || '',
        Number(p.amount || 0),
        p.payment_mode || '',
        p.reference_no || '',
        p.remarks || '',
      ])
      r.getCell(4).numFmt = '₹#,##0.00'
    })

    const buffer = await workbook.xlsx.writeBuffer()
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Work_Orders_Directory_${new Date().toISOString().split('T')[0]}.xlsx`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(url)

    toast.add({ title: 'Excel report downloaded successfully!', color: 'success' })
  } catch (err: any) {
    console.error('Excel export error:', err)
    toast.add({ title: 'Failed to export Excel', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    exportingExcel.value = false
  }
}

const handleFileChange = (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.item(0)
  if (!file) return
  const check = validateAttachmentMeta({
    fileName: file.name,
    fileType: file.type,
    fileSize: file.size,
    maxBytes: MAX_DOCUMENT_FILE_SIZE_BYTES,
  })
  if (!check.ok) {
    toast.add({ title: 'File Rejected', description: check.error, color: 'error' })
    fileToUpload.value = null
    uploadInputKey.value++
  } else {
    fileToUpload.value = file
  }
}

const openAddModal = () => {
  isEditMode.value = false
  editingId.value = null
  form.value = {
    docCategory: categoryFilter.value !== 'ALL' ? (categoryFilter.value as DocCategory) : 'CLIENT_WO',
    name: '',
    referenceNumber: '',
    partyName: '',
    projectSite: '',
    description: '',
    startDate: '',
    originalExpiryDate: '',
    closedDate: '',
    extendedExpiryDate: '',
    baseValue: 0,
    status: 'Active',
  }
  fileToUpload.value = null
  uploadInputKey.value++
  isModalOpen.value = true
}

const openEditModal = (doc: DocumentItem) => {
  isEditMode.value = true
  editingId.value = doc.id
  form.value = {
    docCategory: doc.doc_category || 'CLIENT_WO',
    name: doc.name,
    referenceNumber: doc.reference_number,
    partyName: doc.party_name || '',
    projectSite: doc.project_site || '',
    description: doc.description || '',
    startDate: doc.start_date ? (doc.start_date.split('T')[0] || '') : '',
    originalExpiryDate: doc.original_expiry_date ? (doc.original_expiry_date.split('T')[0] || '') : '',
    closedDate: doc.closed_date ? (doc.closed_date.split('T')[0] || '') : '',
    extendedExpiryDate: doc.extended_expiry_date ? (doc.extended_expiry_date.split('T')[0] || '') : '',
    baseValue: Number(doc.base_value ?? doc.value ?? 0),
    status: doc.status,
  }
  fileToUpload.value = null
  uploadInputKey.value++
  isModalOpen.value = true
}

const submitForm = async () => {
  if (!form.value.name || !form.value.referenceNumber) {
    toast.add({ title: 'Validation Error', description: 'Name and Reference Number are required.', color: 'warning' })
    return
  }
  if (form.value.docCategory === 'COMPLIANCE' && !form.value.originalExpiryDate) {
    toast.add({ title: 'Validation Error', description: 'Original Expiry Date is required for Compliance documents.', color: 'warning' })
    return
  }

  const payload = {
    docCategory: form.value.docCategory,
    name: form.value.name,
    referenceNumber: form.value.referenceNumber,
    partyName: form.value.partyName,
    projectSite: form.value.projectSite,
    description: form.value.description,
    startDate: form.value.startDate || null,
    originalExpiryDate: form.value.originalExpiryDate || null,
    closedDate: form.value.closedDate || null,
    extendedExpiryDate: form.value.extendedExpiryDate || null,
    baseValue: form.value.baseValue,
    status: form.value.status,
  }

  try {
    const res = isEditMode.value && editingId.value
      ? await updateDocument(editingId.value, payload, fileToUpload.value)
      : await createDocument(payload, fileToUpload.value)

    if (res.success) {
      if (sourceQuotationId.value && !isEditMode.value) {
        await api.post(`/quotations/${sourceQuotationId.value}/convert`, {
          targetType: 'WORK_ORDER',
          targetId: res.data?.id || res.data?._id || '',
          targetNo: payload.referenceNumber,
        }).catch(() => {})
        sourceQuotationId.value = null
      }
      toast.add({
        title: 'Success',
        description: isEditMode.value ? 'Record updated successfully' : 'Record added successfully',
        color: 'success',
      })
      isModalOpen.value = false
      await fetchDocuments()
    }
  } catch (err: any) {
    toast.add({ title: 'Save Failed', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

const deleteDoc = async (id: string) => {
  const confirmed = await confirm({
    title: 'Delete Record',
    message: 'Are you sure you want to permanently delete this Work Order / document and all its variations, running bills, and payments?',
    variant: 'danger',
    confirmLabel: 'Delete Permanently',
  })
  if (!confirmed) return
  try {
    const res = await removeDoc(id)
    if (res.success) {
      toast.add({ title: 'Deleted', description: 'Record removed successfully', color: 'success' })
      fetchDocuments()
    }
  } catch (err: any) {
    toast.add({ title: 'Error deleting', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

// Filtering & Sorting
const filteredDocuments = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return rawDocuments.value.filter((doc) => {
    if (categoryFilter.value !== 'ALL' && doc.doc_category !== categoryFilter.value) return false
    if (statusFilter.value !== 'ALL' && (doc.computed_status || doc.status) !== statusFilter.value) return false
    if (!q) return true
    return (
      (doc.name && doc.name.toLowerCase().includes(q)) ||
      (doc.reference_number && doc.reference_number.toLowerCase().includes(q)) ||
      (doc.party_name && doc.party_name.toLowerCase().includes(q)) ||
      (doc.project_site && doc.project_site.toLowerCase().includes(q)) ||
      (doc.description && doc.description.toLowerCase().includes(q))
    )
  })
})

const sortedDocuments = computed(() => {
  const list = [...filteredDocuments.value]
  const field = sortBy.value
  const order = sortOrder.value === 'asc' ? 1 : -1

  list.sort((a, b) => {
    if (field === 'expiry_date') {
      const dateA = a.extended_expiry_date || a.original_expiry_date || '9999-12-31'
      const dateB = b.extended_expiry_date || b.original_expiry_date || '9999-12-31'
      return dateA.localeCompare(dateB) * order
    }
    if (field === 'name') return (a.name || '').localeCompare(b.name || '') * order
    if (field === 'reference_number') return (a.reference_number || '').localeCompare(b.reference_number || '') * order
    if (field === 'value') {
      return ((Number(a.final_agreement_amount ?? a.value) || 0) - (Number(b.final_agreement_amount ?? b.value) || 0)) * order
    }
    if (field === 'balance') {
      return ((Number(a.agreement_balance) || 0) - (Number(b.agreement_balance) || 0)) * order
    }
    return 0
  })
  return list
})

const handleSort = (field: string) => {
  if (sortBy.value === field) {
    if (sortOrder.value === 'asc') {
      sortOrder.value = 'desc'
    } else {
      sortBy.value = 'expiry_date'
      sortOrder.value = 'asc'
    }
  } else {
    sortBy.value = field
    sortOrder.value = 'asc'
  }
}

const paginatedDocuments = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return sortedDocuments.value.slice(start, start + pageSize.value)
})

watch([searchQuery, categoryFilter, statusFilter, sortBy, sortOrder], () => {
  currentPage.value = 1
})

watch(selectedFirmId, () => {
  fetchDocuments()
})

// Dashboard Stats
const summarizeCategory = (cat: DocCategory) => {
  const docs = rawDocuments.value.filter((d) => d.doc_category === cat && d.status !== 'Closed')
  return {
    count: docs.length,
    finalAgreement: docs.reduce((s, d) => s + Number(d.final_agreement_amount ?? d.value ?? 0), 0),
    totalBilled: docs.reduce((s, d) => s + Number(d.total_billed || 0), 0),
    totalPaid: docs.reduce((s, d) => s + Number(d.total_paid || 0), 0),
    balance: docs.reduce((s, d) => s + Number(d.agreement_balance ?? d.final_agreement_amount ?? d.value ?? 0), 0),
  }
}

const clientStats = computed(() => summarizeCategory('CLIENT_WO'))
const subStats = computed(() => summarizeCategory('SUBCONTRACT_WO'))

const totalDocsCount = computed(() => rawDocuments.value.length)
const complianceDocsCount = computed(() => rawDocuments.value.filter((d) => d.doc_category === 'COMPLIANCE').length)
const warningDocsCount = computed(() => rawDocuments.value.filter((d) => d.has_warning).length)

const expiredDocsCount = computed(() =>
  rawDocuments.value.filter((d) => (d.computed_status || d.status) === 'Expired').length
)

const expiringSoonDocsCount = computed(() =>
  rawDocuments.value.filter((d) => (d.computed_status || d.status) === 'Expiring Soon').length
)

const topBalanceContracts = computed(() => {
  return [...rawDocuments.value]
    .filter((d) => d.doc_category !== 'COMPLIANCE' && !['Closed', 'Completed'].includes(d.status))
    .sort((a, b) => Number(b.agreement_balance || 0) - Number(a.agreement_balance || 0))
    .slice(0, 5)
})

const upcomingExpiries = computed(() => {
  return [...rawDocuments.value]
    .filter((d) => !['Closed', 'Completed'].includes(d.status) && (d.extended_expiry_date || d.original_expiry_date))
    .map((d) => ({
      ...d,
      expiry_date: d.extended_expiry_date || d.original_expiry_date,
      daysRemaining: d.days_remaining ?? null,
    }))
    .sort((a, b) => {
      if (a.daysRemaining === null) return 1
      if (b.daysRemaining === null) return -1
      return a.daysRemaining - b.daysRemaining
    })
    .slice(0, 5)
})

const statusDistributionData = computed(() => {
  let expired = 0
  let expiringSoon = 0
  let active = 0
  let closed = 0

  for (const doc of rawDocuments.value) {
    const eff = (doc.computed_status || doc.status || '').toLowerCase()
    if (eff === 'closed' || eff === 'completed') closed++
    else if (eff === 'expired') expired++
    else if (eff === 'expiring soon') expiringSoon++
    else active++
  }

  return { expired, expiringSoon, active, closed }
})

const formatCurrency = (val: number | string) => {
  const num = parseFloat(String(val)) || 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num)
}

const formatDate = (dateStr: string | null | undefined) => {
  return formatDateTime(dateStr, '—').split(',')[0] || '—'
}

const formatCompact = (val: number) => {
  if (Math.abs(val) >= 10000000) return `₹${(val / 10000000).toFixed(1)}Cr`
  if (Math.abs(val) >= 100000) return `₹${(val / 100000).toFixed(1)}L`
  if (Math.abs(val) >= 1000) return `₹${(val / 1000).toFixed(1)}K`
  return `₹${val}`
}

const renderCharts = () => {
  nextTick(() => {
    renderBarChart()
    renderDoughnutChart()
  })
}

const renderBarChart = () => {
  if (!barChartRef.value) return
  if (barChart) barChart.destroy()
  const ctx = barChartRef.value.getContext('2d')
  if (!ctx) return

  barChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Client WOs (Receivable)', 'Subcontractor WOs (Payable)'],
      datasets: [
        {
          label: 'Final Agreement',
          data: [clientStats.value.finalAgreement, subStats.value.finalAgreement],
          backgroundColor: 'rgba(16, 185, 129, 0.78)',
          borderRadius: 6,
        },
        {
          label: 'RA Billed',
          data: [clientStats.value.totalBilled, subStats.value.totalBilled],
          backgroundColor: 'rgba(99, 102, 241, 0.78)',
          borderRadius: 6,
        },
        {
          label: 'Received / Paid',
          data: [clientStats.value.totalPaid, subStats.value.totalPaid],
          backgroundColor: 'rgba(20, 184, 166, 0.85)',
          borderRadius: 6,
        },
        {
          label: 'Balance',
          data: [clientStats.value.balance, subStats.value.balance],
          backgroundColor: 'rgba(245, 158, 11, 0.82)',
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 10, weight: 'bold' } },
        },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.95)',
          callbacks: {
            label: (c: any) => ` ${c.dataset.label}: ${formatCurrency(c.raw)}`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10, weight: 'bold' } } },
        y: {
          grid: { color: 'rgba(148, 163, 184, 0.08)' },
          ticks: { font: { size: 9 }, callback: (v: any) => formatCompact(v) },
        },
      },
    },
  })
}

const renderDoughnutChart = () => {
  if (!doughnutChartRef.value) return
  if (doughnutChart) doughnutChart.destroy()
  const ctx = doughnutChartRef.value.getContext('2d')
  if (!ctx) return

  const dist = statusDistributionData.value
  doughnutChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Expired', 'Expiring Soon', 'Active / In Progress', 'Completed / Closed'],
      datasets: [
        {
          data: [dist.expired, dist.expiringSoon, dist.active, dist.closed],
          backgroundColor: [
            'rgba(239, 68, 68, 0.75)',
            'rgba(245, 158, 11, 0.75)',
            'rgba(16, 185, 129, 0.75)',
            'rgba(100, 116, 139, 0.75)',
          ],
          borderWidth: 1.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'right',
          labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 10, weight: 'bold' } },
        },
      },
      cutout: '65%',
    },
  })
}

watch(activeTab, (newTab) => {
  if (newTab === 'dashboard') renderCharts()
})

watch(rawDocuments, () => {
  if (activeTab.value === 'dashboard') renderCharts()
}, { deep: true })

onMounted(async () => {
  await fetchDocuments()
  if (route.query.fromQuotation) {
    const qId = String(route.query.fromQuotation)
    try {
      const res = await api.get(`/quotations/${qId}`)
      if (res?.success && res.data) {
        const q = res.data
        sourceQuotationId.value = qId
        openAddModal()
        form.value.docCategory = 'CLIENT_WO'
        form.value.name = q.subject || ''
        form.value.referenceNumber = q.quotation_no || ''
        form.value.partyName = q.customer_snapshot?.company || q.customer_snapshot?.name || ''
        form.value.startDate = q.issue_date || ''
        form.value.baseValue = q.computed_totals?.enabled ? Number(q.computed_totals.subtotal || 0) : 0
        form.value.description = `Converted from Quotation ${q.quotation_no}${q.revision_no > 0 ? ` (Rev ${q.revision_no})` : ''}`
      }
    } catch {}
  }
})

onUnmounted(() => {
  if (barChart) barChart.destroy()
  if (doughnutChart) doughnutChart.destroy()
})
</script>
