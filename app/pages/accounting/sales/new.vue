<template>
  <div class="invoice-page">
    <div v-if="state.isReturnMode && state.currentBill" class="return-banner">
      <span>Sales return for bill #{{ state.currentBill.bno }}</span>
      <button type="button" @click="router.push('/accounting/sales/new')">Cancel return</button>
    </div>

    <header class="page-header">
      <div class="title-block">
        <p>{{ state.currentFirmName }}</p>
        <h1>{{ state.isReturnMode ? 'Sales Return' : (isEditMode ? (state.meta.btype === 'PROFORMA' ? 'Edit Proforma Invoice' : (state.meta.btype === 'DELIVERY_NOTE' ? 'Edit Delivery Note' : 'Edit Sales Invoice')) : (state.meta.btype === 'PROFORMA' ? 'Proforma Invoice' : (state.meta.btype === 'DELIVERY_NOTE' ? 'Delivery Note' : 'Sales Invoice'))) }}</h1>
      </div>

      <div class="header-fields">
        <label v-if="!state.isReturnMode && !isEditMode">
          <span>Document Type</span>
          <select 
            ref="docTypeSelectRef" 
            v-model="state.meta.btype" 
            @change="onDocTypeChange"
            @keydown.enter.prevent="onDocTypeEnter"
          >
            <option value="SALES">Sales Invoice</option>
            <option value="PROFORMA">Proforma Invoice</option>
            <option value="DELIVERY_NOTE">Delivery Note</option>
          </select>
        </label>
        <label v-else-if="isEditMode">
          <span>Document Type</span>
          <input :value="state.meta.btype === 'PROFORMA' ? 'Proforma Invoice' : (state.meta.btype === 'DELIVERY_NOTE' ? 'Delivery Note' : 'Sales Invoice')" type="text" readonly class="readonly-input" style="width: 140px" />
        </label>
        <label>
          <span>Bill No</span>
          <input :value="state.meta.billNo || (state.isReturnMode ? 'CN-AUTO' : 'AUTO')" type="text" readonly class="readonly-input" />
        </label>
        <label>
          <span>Invoice date</span>
          <input 
            ref="billDateInputRef"
            v-model="state.meta.billDate" 
            type="date" 
            @keydown.enter.prevent="onDateEnter"
            @keydown.backspace="onDateBackspace($event)"
          />
        </label>
        <label v-if="state.firmLocations.length >= 1">
          <span>Billing from GSTIN</span>
          <select 
            ref="firmGstinSelectRef"
            :value="state.activeFirmLocation?.gst_number || ''" 
            @change="onFirmGstinChange"
            @keydown.enter.prevent="onFirmGstinEnter"
            @keydown.backspace="onFirmGstinBackspace($event)"
          >
            <option v-for="location in state.firmLocations" :key="location.gst_number || location.state_code" :value="location.gst_number || ''">
              {{ location.gst_number || 'No GSTIN' }} - {{ location.state || location.state_code || '' }}{{ location.is_default ? ' (Default)' : '' }}
            </option>
          </select>
        </label>
        <label v-if="state.gstEnabled">
          <span>Transaction type</span>
          <select 
            ref="txTypeSelectRef"
            v-model="state.meta.billType"
            @keydown.enter.prevent="onTxTypeEnter"
            @keydown.backspace="onTxTypeBackspace($event)"
          >
            <option value="intra-state">Intra-State (CGST + SGST)</option>
            <option value="inter-state">Inter-State (IGST)</option>
          </select>
        </label>
        <label v-if="state.gstEnabled" class="inline-toggle">
          <input 
            ref="reverseChargeInputRef"
            v-model="state.meta.reverseCharge" 
            type="checkbox" 
            @keydown.enter.prevent="onReverseChargeEnter"
            @keydown.backspace="onReverseChargeBackspace($event)"
          />
          <span>Reverse Charge</span>
        </label>
        <div class="gst-status" :class="{ off: !state.gstEnabled }">
          GST: {{ state.gstEnabled ? 'ON' : 'OFF' }}
        </div>
      </div>

      <div class="header-actions">
        <button class="ghost-btn" type="button" @click="resetForm" title="Clear Bill (F9)">Discard (F9)</button>
        <button class="primary-btn" type="button" :disabled="loading || !canSave" @click="saveInvoice" title="Save Invoice (F8)">
          {{ state.currentBill?.status === 'CONVERTED' ? 'Converted (Read-Only)' : (loading ? 'Saving...' : state.isReturnMode ? 'Create Credit Note' : (isEditMode ? (state.meta.btype === 'PROFORMA' ? 'Update Proforma' : (state.meta.btype === 'DELIVERY_NOTE' ? 'Update Delivery Note' : 'Update Invoice')) : (state.meta.btype === 'PROFORMA' ? 'Save Proforma' : (state.meta.btype === 'DELIVERY_NOTE' ? 'Save Delivery Note' : 'Save Invoice')))) }}
          <span>F8</span>
        </button>
      </div>
    </header>

    <main class="workspace">
      <aside class="side-panel">
        <PartyManager
          :state="state"
          title="Bill To"
          empty-subtitle="Customer record (Press F3 to Select)"
          @open-modal="showPartyModal = true"
          @create-party="showCreatePartyModal = true"
          @edit-party="openEditPartyModal(state.selectedParty)"
          @location-change="onPartyLocationChange"
        />

        <section class="detail-panel">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Details</p>
              <h2>Dispatch and reference</h2>
            </div>
            <button type="button" @click="showOtherChargesModal = true">Charges F4</button>
          </div>

          <div class="field-grid">
            <label>
              <span>Reference / PO No</span>
              <input ref="referenceInputRef" v-model="state.meta.referenceNo" type="text" placeholder="Optional" @keydown.enter.prevent="onDetailEnter($event)" @keydown.backspace="onReferenceBackspace($event)" />
            </label>
            <label>
              <span>PO Date (Optional)</span>
              <input v-model="state.meta.referenceDate" type="date" @keydown.enter.prevent="onDetailEnter($event)" @keydown.backspace="onDetailBackspace($event)" />
            </label>
            <label>
              <span>Vehicle no</span>
              <input v-model="state.meta.vehicleNo" type="text" placeholder="KA-01-XX-1234" @keydown.enter.prevent="onDetailEnter($event)" @keydown.backspace="onDetailBackspace($event)" />
            </label>
            <label>
              <span>Dispatch through</span>
              <input v-model="state.meta.dispatchThrough" type="text" placeholder="Transport, courier, self" @keydown.enter.prevent="onDetailEnter($event)" @keydown.backspace="onDetailBackspace($event)" />
            </label>
            <label class="wide">
              <span>Narration (Shift+Enter for new line)</span>
              <textarea v-model="state.meta.narration" rows="4" placeholder="Additional notes... (Enter jumps to Cart / Stock F2)" @keydown.enter="onNarrationEnter" @keydown.backspace="onDetailBackspace($event)"></textarea>
            </label>
          </div>
        </section>
      </aside>

      <section class="main-panel">
        <CartManager
          :state="state"
          mode="sales"
          :original-qty-map="originalQtyMap"
          @add-item="onAddCartItem"
          @add-service="addServiceLine"
          @remove-item="removeCartItem"
          @replace-item="onReplaceCartItem"
          @backspace-out="onCartBackspaceOut"
          @cart-complete="onCartComplete"
          @service-input="handleServiceInput"
          @qty-change="onCartQtyChange"
        />
        <InvoiceSummary :state="state" :totals="totals" />
      </section>
    </main>

    <!-- Modals -->
    <StockModal v-model="showStockModal" :stocks="state.stocks" @select="onStockSelect" @create-stock="showCreateStockModal = true" @edit-stock="onEditStock" />
    <CreateStockModal v-model="showCreateStockModal" @saved="fetchData" />
    <EditStockModal v-model="showEditStockModal" :stock="selectedStockToEdit" @saved="fetchData" />
    <PartyModal v-model="showCreatePartyModal" @saved="(p: any) => { fetchData(); onPartySelect(p); }" />
    <PartyModal v-model="showEditPartyModal" :account-id="selectedPartyToEdit?._id" :initial-data="selectedPartyToEdit" @saved="onPartyEditedAndSaved" />
    <OtherChargesModal v-model="showOtherChargesModal" :other-charges="state.otherCharges" />

    <!-- Print & Success Modal with Complete Zero-Mouse Keyboard Support -->
    <UModal v-model:open="showPrintModal" :title="createdBill?.btype === 'PROFORMA' ? 'Proforma Invoice Saved Successfully' : (createdBill?.btype === 'DELIVERY_NOTE' ? 'Delivery Challan Saved Successfully' : 'Invoice Created Successfully')">
      <template #body>
        <div 
          class="p-6 flex flex-col items-center text-center gap-4 bg-white dark:bg-zinc-900 rounded-2xl outline-none" 
          tabindex="0" 
          ref="printModalContainerRef"
          @keydown="handlePrintModalKeydown"
        >
          <div class="p-3 bg-emerald-500/10 dark:bg-emerald-500/20 rounded-full text-emerald-600 dark:text-emerald-400">
            <UIcon name="i-heroicons-check-circle" class="w-12 h-12" />
          </div>
          <div>
            <h3 class="text-lg font-black text-gray-900 dark:text-white">{{ createdBill?.btype === 'PROFORMA' ? 'Proforma' : (createdBill?.btype === 'DELIVERY_NOTE' ? 'Delivery Challan' : 'Invoice') }} #{{ createdBill?.bno }} Saved</h3>
            <p class="text-xs text-gray-500 dark:text-zinc-400 mt-1 font-medium">
              Press <kbd class="px-1.5 py-0.5 bg-slate-100 dark:bg-zinc-800 rounded font-bold font-mono">P</kbd> for PDF, <kbd class="px-1.5 py-0.5 bg-slate-100 dark:bg-zinc-800 rounded font-bold font-mono">E</kbd> for Excel, or <kbd class="px-1.5 py-0.5 bg-slate-100 dark:bg-zinc-800 rounded font-bold font-mono">Enter / ESC</kbd> for Next Bill
            </p>
          </div>
          <div class="flex flex-wrap gap-2.5 mt-2 w-full justify-center">
            <UButton 
              color="primary" 
              icon="i-heroicons-arrow-down-tray" 
              label="Download PDF (P)" 
              class="font-bold print-btn"
              @click="downloadCreatedPDF" 
            />
            <UButton 
              color="info" 
              icon="i-heroicons-envelope" 
              label="Email Party" 
              class="font-bold print-btn"
              :disabled="!createdPartyEmail"
              :title="createdPartyEmail ? `Send PDF to ${createdPartyEmail}` : 'Party has no valid email ID'"
              @click="showCreatedEmailModal = true" 
            />
            <UButton 
              color="success" 
              icon="i-heroicons-table-cells" 
              label="Export Excel (E)" 
              class="font-bold print-btn"
              @click="downloadCreatedExcel" 
            />
            <UButton 
              color="neutral" 
              variant="outline" 
              label="Next Bill (ESC)" 
              class="font-bold print-btn"
              @click="closePrintModal" 
            />
          </div>
        </div>
      </template>
    </UModal>

    <!-- Keyboard Shortcuts Cheatsheet Modal (F1 / ?) -->
    <EmailDocumentModal
      v-if="createdBill"
      v-model="showCreatedEmailModal"
      :title="`Email ${createdBill?.btype === 'PROFORMA' ? 'Proforma Invoice' : (createdBill?.btype === 'DELIVERY_NOTE' ? 'Delivery Challan' : 'Tax Invoice')}`"
      :subtitle="`${createdBill?.bno || ''} • ${createdBill?.partyName || state.selectedParty?.name || ''}`"
      :attachment-name="`Invoice_${String(createdBill?.bno || 'invoice').replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`"
      :default-to="createdPartyEmail || ''"
      :lock-recipient="true"
      :default-subject="`${createdBill?.btype === 'PROFORMA' ? 'Proforma Invoice' : (createdBill?.btype === 'DELIVERY_NOTE' ? 'Delivery Challan' : 'Tax Invoice')} ${createdBill?.bno || ''}`"
      :default-message="`Please find attached document #${createdBill?.bno || ''} for your records.`"
      :send-handler="sendCreatedBillEmail"
    />

    <!-- Keyboard Shortcuts Cheatsheet Modal (F1 / ?) -->
    <UModal v-model:open="showHelpModal" title="Sales Invoice Keyboard Cheatsheet">
      <template #body>
        <div class="p-4 space-y-4 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-primary text-sm">F2</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Stock Browser</p>
              <p class="text-[10px] text-slate-400">Search & add products/batches</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-emerald-600 text-sm">F3</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Party Selector</p>
              <p class="text-[10px] text-slate-400">Search & select customer record</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-indigo-600 text-sm">F4</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Other Charges</p>
              <p class="text-[10px] text-slate-400">Add freight, packing, delivery</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-amber-600 text-sm">F5</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Add Service</p>
              <p class="text-[10px] text-slate-400">Add custom non-inventory line</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-rose-600 text-sm">F8 / Ctrl+S</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Save Invoice</p>
              <p class="text-[10px] text-slate-400">Finalize & create document</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-blue-600 text-sm">Alt + H / F7</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Party-Item History</p>
              <p class="text-[10px] text-slate-400">View past billed rates & apply</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-purple-600 text-sm">Insert / Ctrl+N</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Register New</p>
              <p class="text-[10px] text-slate-400">Quick create Party or Stock</p>
            </div>
          </div>
          <div class="pt-2 border-t border-slate-200 text-slate-500 text-[11px] flex justify-between items-center gap-2">
            <span><kbd>Enter</kbd> Next • <kbd>Backspace</kbd> Prev • <kbd>Shift+F2</kbd> / <kbd>Alt+⌫</kbd> Replace Item • <kbd>Ctrl+D</kbd> / <kbd>Del</kbd> Remove Line</span>
            <UButton size="xs" color="neutral" variant="outline" label="Got it (ESC)" @click="showHelpModal = false" />
          </div>
        </div>
      </template>
    </UModal>

    <!-- Party Selection Drawer -->
    <div v-if="showPartyModal" class="drawer-backdrop" @click.self="showPartyModal = false">
      <div class="party-drawer" role="dialog" aria-modal="true" aria-label="Choose party" @keydown="handlePartyDrawerKeydown">
        <header class="drawer-head">
          <div>
            <p class="eyebrow">Records</p>
            <h2>Choose party</h2>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" class="create-party-btn text-xs font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 px-2 py-1 rounded" @click="openCreatePartyFromDrawer">
              + New Party (Insert)
            </button>
            <button type="button" class="drawer-close" @click="showPartyModal = false">Close</button>
          </div>
        </header>
        <div class="search-box">
          <input 
            ref="partySearchInputRef"
            v-model="partySearchQuery" 
            type="text" 
            placeholder="Search party... (↑↓ Navigate • Enter Select • Ctrl+E Edit • Insert New • ESC Close)" 
            class="search-input" 
          />
        </div>
        <div class="party-list">
          <button 
            v-for="(party, idx) in filteredParties" 
            :key="party._id" 
            class="party-option" 
            :class="{ active: partySelectedIndex === idx }" 
            type="button" 
            @click="onPartySelect(party)"
          >
            <div class="flex items-center justify-between w-full">
              <strong>{{ party.name || party.firm }}</strong>
              <span v-if="party.gstLocations?.length > 1" class="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                {{ party.gstLocations.length }} Branches / GSTINs
              </span>
            </div>
            <span>{{ party.gstin || party.gstLocations?.[0]?.gstin || 'UNREGISTERED' }} | {{ party.state || party.gstLocations?.[0]?.state || '-' }}</span>
          </button>
          <div v-if="filteredParties.length === 0" class="p-8 text-center text-slate-400 text-xs">
            <p>No matching party found.</p>
            <button type="button" class="mt-2 text-emerald-600 font-bold underline" @click="openCreatePartyFromDrawer">
              Press Insert to Register New Party
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Custom Print Configuration Modal (Alt+P) -->
    <PrintConfigModal 
      v-model="showPrintConfigModal" 
      :bill="createdBill || (isEditMode ? { _id: route.params.id, bno: state.meta.billNo } : null)" 
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { getCurrentFinancialYear, getTodayIstDate } from '~~/shared/utils/tax-calc';
import { useRouter, useRoute } from 'vue-router';
import { useBillingState } from '@/composables/useBillingState';
import PartyManager from '@/components/accounting/PartyManager.vue';
import CartManager from '@/components/inventory/CartManager.vue';
import InvoiceSummary from '@/components/accounting/InvoiceSummary.vue';
import StockModal from '@/components/inventory/StockModal.vue';
import CreateStockModal from '@/components/inventory/CreateStockModal.vue';
import EditStockModal from '@/components/inventory/EditStockModal.vue';
import PartyModal from '@/components/accounting/PartyModal.vue';
import OtherChargesModal from '@/components/accounting/OtherChargesModal.vue';
import PrintConfigModal from '@/components/accounting/PrintConfigModal.vue';
import EmailDocumentModal, { type EmailDocumentSendContext } from '@/components/accounting/EmailDocumentModal.vue';
import { resolveEntityEmail } from '~~/shared/utils/email-validation';
import { computeDocumentBoqSubtotal } from '~~/shared/utils/quotation-doc';
import { api } from '@/utils/api';
import { useKeyboardNavigation } from '@/composables/useKeyboardNavigation';
import { useConfirm } from '@/composables/useConfirm';
import { evaluateStockWarning, getStockCartKey } from '@/utils/stock-warning';

const router = useRouter();
const route = useRoute();
const toast = useToast();
const { confirm } = useConfirm();
const { state, totals, fetchData, fetchNextBillNo, determineGstBillType, populateConsigneeFromBillTo, normalizePartyGstInfo } = useBillingState();
const { saveFocus, restoreFocus, trackPageFocus, handleEnterKey, handleBackspaceKey } = useKeyboardNavigation();

const docTypeSelectRef = ref<HTMLSelectElement | null>(null);
const billDateInputRef = ref<HTMLInputElement | null>(null);
const firstInputRef = computed<HTMLElement | null>(() => docTypeSelectRef.value || billDateInputRef.value);
const firmGstinSelectRef = ref<HTMLSelectElement | null>(null);
const txTypeSelectRef = ref<HTMLSelectElement | null>(null);
const reverseChargeInputRef = ref<HTMLInputElement | null>(null);
const referenceInputRef = ref<HTMLElement | null>(null);
const partySearchInputRef = ref<HTMLInputElement | null>(null);
const printModalContainerRef = ref<HTMLElement | null>(null);
const partySelectedIndex = ref(0);

function focusInitialInput() {
  nextTick(() => {
    if (docTypeSelectRef.value) {
      docTypeSelectRef.value.focus();
      return;
    }
    if (billDateInputRef.value) {
      billDateInputRef.value.focus();
      billDateInputRef.value.select?.();
      return;
    }
    const first = document.querySelector(
      '.header-fields select:not([disabled]), .header-fields input:not([readonly]):not([type="hidden"])'
    ) as HTMLElement;
    if (first && typeof first.focus === 'function') {
      first.focus();
      if (first instanceof HTMLInputElement) first.select?.();
    }
  });
}

const showStockModal = ref(false);
const replacingRowIndex = ref<number | null>(null);
const showPartyModal = ref(false);
const partySearchQuery = ref('');
const showPrintModal = ref(false);
const showPrintConfigModal = ref(false);
const showHelpModal = ref(false);
const createdBill = ref<any>(null);
const isEditMode = ref(false);
const originalQtyMap = ref<Record<string, number>>({});
const sourceQuotationId = ref<string | null>(null);

watch(showPartyModal, (isOpen) => {
  if (isOpen) {
    saveFocus();
    partySelectedIndex.value = 0;
    nextTick(() => partySearchInputRef.value?.focus());
  } else {
    partySearchQuery.value = '';
  }
});

watch(showPrintModal, (isOpen) => {
  if (isOpen) {
    nextTick(() => {
      printModalContainerRef.value?.focus();
    });
  } else {
    if (isEditMode.value) {
      router.push('/accounting/bills');
    } else {
      resetFormState();
      focusInitialInput();
      setTimeout(focusInitialInput, 50);
    }
  }
});

watch(partySearchQuery, () => {
  partySelectedIndex.value = 0;
});

watch(partySelectedIndex, () => {
  nextTick(() => {
    const activeEl = document.querySelector('.party-option.active');
    activeEl?.scrollIntoView({ block: 'nearest' });
  });
});

function onDocTypeEnter() {
  if (billDateInputRef.value) {
    billDateInputRef.value.focus();
  } else {
    advanceToFirmOrParty();
  }
}

function onDateEnter() {
  advanceToFirmOrParty();
}

function onDateBackspace(e: KeyboardEvent) {
  const target = e.target as HTMLInputElement;
  if (docTypeSelectRef.value && (!target.value || e.ctrlKey || e.altKey)) {
    e.preventDefault();
    docTypeSelectRef.value.focus();
  }
}

function advanceToFirmOrParty() {
  if (state.firmLocations.length > 1 && firmGstinSelectRef.value) {
    firmGstinSelectRef.value.focus();
  } else if (state.gstEnabled && txTypeSelectRef.value) {
    txTypeSelectRef.value.focus();
  } else {
    advanceToPartyOrInward();
  }
}

function onFirmGstinEnter() {
  if (state.gstEnabled && txTypeSelectRef.value) {
    txTypeSelectRef.value.focus();
  } else {
    advanceToPartyOrInward();
  }
}

function onFirmGstinBackspace(e: KeyboardEvent) {
  e.preventDefault();
  billDateInputRef.value?.focus();
}

function onTxTypeEnter() {
  if (reverseChargeInputRef.value) {
    reverseChargeInputRef.value.focus();
  } else {
    advanceToPartyOrInward();
  }
}

function onTxTypeBackspace(e: KeyboardEvent) {
  e.preventDefault();
  if (state.firmLocations.length > 1 && firmGstinSelectRef.value) {
    firmGstinSelectRef.value.focus();
  } else {
    billDateInputRef.value?.focus();
  }
}

function onReverseChargeEnter() {
  advanceToPartyOrInward();
}

function onReverseChargeBackspace(e: KeyboardEvent) {
  e.preventDefault();
  if (state.gstEnabled && txTypeSelectRef.value) {
    txTypeSelectRef.value.focus();
  } else if (state.firmLocations.length > 1 && firmGstinSelectRef.value) {
    firmGstinSelectRef.value.focus();
  } else {
    billDateInputRef.value?.focus();
  }
}

function focusPartySection() {
  nextTick(() => {
    // 1. If debtor has multiple branches/GSTIN locations, focus the billing branch select
    const gstSelect = document.querySelector('.party-panel .gst-select') as HTMLSelectElement;
    if (gstSelect) {
      gstSelect.focus();
      return;
    }
    // 2. Focus the "Ship to billing address" checkbox directly!
    const shipToggle = document.querySelector('.party-panel .same-toggle input[type="checkbox"]') as HTMLInputElement;
    if (shipToggle) {
      shipToggle.focus();
      return;
    }
    // 3. Fallback to referenceInputRef
    referenceInputRef.value?.focus();
    if (referenceInputRef.value instanceof HTMLInputElement) referenceInputRef.value.select();
  });
}

function advanceToPartyOrInward() {
  if (!state.selectedParty) {
    saveFocus();
    showPartyModal.value = true;
  } else {
    focusPartySection();
  }
}

function onDetailEnter(e: KeyboardEvent) {
  const container = ((e.target as HTMLElement)?.closest('.side-panel') || (e.target as HTMLElement)?.closest('.detail-panel')) as HTMLElement;
  if (container) {
    handleEnterKey(e, container);
  }
}

function onDetailBackspace(e: KeyboardEvent) {
  const container = ((e.target as HTMLElement)?.closest('.side-panel') || (e.target as HTMLElement)?.closest('.detail-panel')) as HTMLElement;
  if (container) {
    handleBackspaceKey(e, container);
  }
}

function onReferenceBackspace(e: KeyboardEvent) {
  const target = e.target as HTMLInputElement;
  if (target && (target.value === '' || (target.selectionStart === 0 && target.selectionEnd === 0))) {
    e.preventDefault();
    // 1. If consignee is expanded, move back to the last visible consignee field
    if (!state.consigneeSameAsBillTo && state.selectedConsignee) {
      const shipInputs = Array.from(document.querySelectorAll('.party-panel .ship-fields input:not([type="hidden"]), .party-panel .ship-fields textarea, .party-panel .ship-fields select')) as HTMLElement[];
      const lastInput = shipInputs[shipInputs.length - 1];
      if (lastInput) {
        lastInput.focus();
        if (lastInput instanceof HTMLInputElement || lastInput instanceof HTMLTextAreaElement) {
          lastInput.select?.();
        }
        return;
      }
    }
    // 2. Otherwise focus the "Ship to billing address" checkbox!
    const shipToggle = document.querySelector('.party-panel .same-toggle input[type="checkbox"]') as HTMLInputElement;
    if (shipToggle) {
      shipToggle.focus();
      return;
    }
    // 3. Fallback to debtor GST location select if multiple branches
    const gstSelect = document.querySelector('.party-panel .gst-select') as HTMLSelectElement;
    if (gstSelect) {
      gstSelect.focus();
      return;
    }
    // 4. Fallback to header
    if (reverseChargeInputRef.value) {
      reverseChargeInputRef.value.focus();
    } else if (billDateInputRef.value) {
      billDateInputRef.value.focus();
    }
  }
}

function onNarrationEnter(e: KeyboardEvent) {
  if (e.shiftKey) return;
  e.preventDefault();
  if (state.cart.length > 0) {
    const firstQtyInput = document.querySelector('tr[data-row="0"] input.qty-input, tr[data-row="0"] input.item-name-input') as HTMLElement;
    if (firstQtyInput) {
      firstQtyInput.focus();
      if (firstQtyInput instanceof HTMLInputElement) firstQtyInput.select();
      return;
    }
  }
  if (state.isReturnMode) return;
  saveFocus();
  showStockModal.value = true;
}

function openCreatePartyFromDrawer() {
  showPartyModal.value = false;
  showCreatePartyModal.value = true;
}

function handlePartyDrawerKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (filteredParties.value.length > 0) {
      partySelectedIndex.value = (partySelectedIndex.value + 1) % filteredParties.value.length;
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (filteredParties.value.length > 0) {
      partySelectedIndex.value = (partySelectedIndex.value - 1 + filteredParties.value.length) % filteredParties.value.length;
    }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (filteredParties.value.length > 0 && partySelectedIndex.value < filteredParties.value.length) {
      const selected = filteredParties.value[partySelectedIndex.value];
      onPartySelect(selected);
    } else if (filteredParties.value.length === 0) {
      openCreatePartyFromDrawer();
    }
  } else if (e.key === 'Insert' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') || (e.altKey && e.key.toLowerCase() === 'c')) {
    e.preventDefault();
    openCreatePartyFromDrawer();
  } else if ((e.ctrlKey || e.metaKey || e.altKey) && e.key.toLowerCase() === 'e') {
    e.preventDefault();
    if (filteredParties.value.length > 0 && partySelectedIndex.value < filteredParties.value.length) {
      const selected = filteredParties.value[partySelectedIndex.value];
      openEditPartyModal(selected);
    }
  } else if (e.key === 'Escape') {
    e.preventDefault();
    showPartyModal.value = false;
    restoreFocus();
  }
}

function handlePrintModalKeydown(e: KeyboardEvent) {
  if (showCreatedEmailModal.value) return;
  if (e.key === 'p' || e.key === 'P') {
    e.preventDefault();
    downloadCreatedPDF();
  } else if (e.key === 'e' || e.key === 'E') {
    e.preventDefault();
    downloadCreatedExcel();
  } else if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'n' || e.key === 'N') {
    e.preventDefault();
    closePrintModal();
  }
}

function closePrintModal() {
  showPrintModal.value = false;
  if (!isEditMode.value) {
    resetFormState();
    focusInitialInput();
    setTimeout(focusInitialInput, 50);
  } else {
    router.push('/accounting/bills');
  }
}

function resetFormState() {
  state.cart = [];
  state.selectedParty = null;
  state.selectedPartyGstin = null;
  state.selectedPartyLocation = null;
  state.selectedConsignee = null;
  state.consigneeSameAsBillTo = true;
  state.meta.referenceNo = '';
  state.meta.referenceDate = '';
  state.meta.vehicleNo = '';
  state.meta.dispatchThrough = '';
  state.meta.narration = '';
  state.meta.reverseCharge = false;
  state.meta.billDate = getTodayIstDate();
  state.meta.billNo = '';
  state.otherCharges = [];
  state.currentBill = null;
  state.isReturnMode = false;
  state.returnFromBillId = null;
  originalQtyMap.value = {};
  createdBill.value = null;
  createdPartyEmail.value = null;
  showCreatedEmailModal.value = false;
  fetchNextBillNo(state.meta.btype);
  fetchData();
}

const showCreatedEmailModal = ref(false);
const createdPartyEmail = ref<string | null>(null);

async function sendCreatedBillEmail(ctx: EmailDocumentSendContext) {
  if (!createdBill.value?._id) throw new Error('Bill ID missing');
  return api.post(`/accounting/bills/${createdBill.value._id}/email`, {
    ...ctx.smtp,
    to: ctx.to,
    cc: ctx.cc,
    subject: ctx.subject,
    message: ctx.message,
  });
}

async function downloadCreatedPDF() {
  if (!createdBill.value) return;
  try {
    const blob = await api.get(`/accounting/bills/${createdBill.value._id}/pdf`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Invoice_${createdBill.value.bno}.pdf`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error('PDF download failed:', err);
  }
}

async function downloadCreatedExcel() {
  if (!createdBill.value) return;
  try {
    const blob = await api.get(`/accounting/bills/export`, { params: { id: createdBill.value._id }, responseType: 'blob' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Invoice_${createdBill.value.bno}.xlsx`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error('Excel export failed:', err);
  }
}

const filteredParties = computed(() => {
  const query = partySearchQuery.value.trim().toLowerCase();
  if (!query) return state.parties;
  return state.parties.filter(party => {
    const name = (party.name || party.firm || '').toLowerCase();
    const gstin = (party.gstin || '').toLowerCase();
    const stateName = (party.state || '').toLowerCase();
    const phone = (party.phone || '').toLowerCase();
    const hasBranchMatch = party.gstLocations?.some((loc: any) => 
      loc.gstin?.toLowerCase().includes(query) ||
      loc.state?.toLowerCase().includes(query) ||
      loc.address?.toLowerCase().includes(query)
    );
    return name.includes(query) || gstin.includes(query) || stateName.includes(query) || phone.includes(query) || hasBranchMatch;
  });
});

const showCreatePartyModal = ref(false);
const showEditPartyModal = ref(false);
const selectedPartyToEdit = ref<any>(null);
const showCreateStockModal = ref(false);
const showEditStockModal = ref(false);
const showOtherChargesModal = ref(false);
const selectedStockToEdit = ref<any>(null);
const loading = ref(false);

function restoreFocusIfUnfocused() {
  setTimeout(() => {
    const active = document.activeElement;
    if (!active || active.tagName === 'BODY' || active.closest('.drawer-backdrop, .fixed, [role="dialog"]')) {
      restoreFocus();
    }
  }, 60);
}

watch(showOtherChargesModal, (isOpen) => {
  if (isOpen) {
    saveFocus();
  } else {
    restoreFocusIfUnfocused();
  }
});

watch(showStockModal, (isOpen) => {
  if (isOpen) {
    saveFocus();
  } else {
    replacingRowIndex.value = null;
    restoreFocusIfUnfocused();
  }
});

watch(showCreatePartyModal, (isOpen) => {
  if (isOpen) {
    saveFocus();
  } else {
    restoreFocusIfUnfocused();
  }
});

watch(showEditPartyModal, (isOpen) => {
  if (isOpen) {
    saveFocus();
  } else {
    restoreFocusIfUnfocused();
  }
});

function openEditPartyModal(party: any) {
  if (!party) return;
  showPartyModal.value = false;
  selectedPartyToEdit.value = party;
  showEditPartyModal.value = true;
}

async function onPartyEditedAndSaved(updatedParty: any) {
  showEditPartyModal.value = false;
  await fetchData();
  if (updatedParty) {
    showPartyModal.value = false;
    onPartySelect(updatedParty);
  }
}

watch(showCreateStockModal, (isOpen) => {
  if (isOpen) {
    saveFocus();
  } else {
    restoreFocusIfUnfocused();
  }
});

watch(showEditStockModal, (isOpen) => {
  if (isOpen) {
    saveFocus();
  } else {
    restoreFocusIfUnfocused();
  }
});

watch(showHelpModal, (isOpen) => {
  if (isOpen) {
    saveFocus();
  } else {
    restoreFocusIfUnfocused();
  }
});

function onEditStock(stock: any) {
  selectedStockToEdit.value = stock;
  showEditStockModal.value = true;
}

const handleKeydown = (e: KeyboardEvent) => {
  // If ANY modal, drawer or dialog is open, do not intercept modal keys
  if (
    showStockModal.value ||
    showPartyModal.value ||
    showCreatePartyModal.value ||
    showEditPartyModal.value ||
    showCreateStockModal.value ||
    showEditStockModal.value ||
    showOtherChargesModal.value ||
    showPrintModal.value ||
    showPrintConfigModal.value ||
    showHelpModal.value
  ) {
    return;
  }

  if (e.key === 'F1' || (e.shiftKey && e.key === '?')) {
    e.preventDefault();
    showHelpModal.value = !showHelpModal.value;
  } else if ((e.altKey || (e.ctrlKey && e.shiftKey)) && (e.key === 'e' || e.key === 'E')) {
    e.preventDefault();
    if (state.selectedParty) {
      openEditPartyModal(state.selectedParty);
    } else {
      saveFocus();
      showPartyModal.value = true;
    }
  } else if ((e.altKey || (e.ctrlKey && e.shiftKey)) && (e.key === 'p' || e.key === 'P')) {
    e.preventDefault();
    if (isEditMode.value && route.params.id) {
      showPrintConfigModal.value = true;
    } else if (createdBill.value) {
      showPrintConfigModal.value = true;
    }
  } else if (e.key === 'F2' && !e.shiftKey) {
    e.preventDefault();
    if (state.isReturnMode) return;
    replacingRowIndex.value = null;
    saveFocus();
    showStockModal.value = true;
  } else if (e.key === 'F3') {
    e.preventDefault();
    saveFocus();
    showPartyModal.value = true;
  } else if (e.key === 'F4') {
    e.preventDefault();
    saveFocus();
    showOtherChargesModal.value = true;
  } else if (e.key === 'F5') {
    e.preventDefault();
    addServiceLine();
  } else if (e.key === 'F8' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) {
    e.preventDefault();
    if (canSave.value) saveInvoice();
  } else if (e.key === 'F9') {
    e.preventDefault();
    resetForm();
  } else if (e.key === 'Enter') {
    if (e.defaultPrevented) return;
    const activeEl = document.activeElement as HTMLElement;
    if (activeEl && !activeEl.closest('.table-wrap') && !activeEl.closest('.drawer-backdrop') && !activeEl.closest('.fixed') && !activeEl.closest('[role="dialog"]')) {
      const container = document.querySelector('.invoice-page') as HTMLElement;
      handleEnterKey(e, container);
    }
  } else if (e.key === 'Backspace') {
    if (e.defaultPrevented) return;
    const activeEl = document.activeElement as HTMLElement;
    if (activeEl && !activeEl.closest('.table-wrap') && !activeEl.closest('.drawer-backdrop') && !activeEl.closest('.fixed') && !activeEl.closest('[role="dialog"]')) {
      const container = document.querySelector('.invoice-page') as HTMLElement;
      handleBackspaceKey(e, container);
    }
  }
};

onMounted(async () => {
  window.addEventListener('keydown', handleKeydown);
  state.meta.btype = 'SALES';
  await fetchData();

  if (route.params.id) {
    isEditMode.value = true;
    await loadBillForEditing(route.params.id as string);
  } else if (route.query.returnFrom) {
    state.isReturnMode = true;
    state.returnFromBillId = route.query.returnFrom as string;
    await loadExistingBill(state.returnFromBillId);
    await fetchNextBillNo('CREDIT_NOTE');
  } else if (route.query.fromQuotation) {
    const qId = String(route.query.fromQuotation);
    sourceQuotationId.value = qId;
    const targetBtype = String(route.query.targetType || '').toUpperCase() === 'PROFORMA' ? 'PROFORMA' : 'SALES';
    state.meta.btype = targetBtype;
    await fetchNextBillNo(targetBtype);
    await loadFromQuotation(qId);
  } else {
    await fetchNextBillNo('SALES');
  }

  trackPageFocus();

  focusInitialInput();
  setTimeout(focusInitialInput, 50);
  setTimeout(focusInitialInput, 150);
});

async function onDocTypeChange() {
  await fetchNextBillNo(state.meta.btype);
  const seenKeys = new Set<string>();
  for (const item of state.cart) {
    if (!item?.stockId || item.itemType === 'SERVICE') continue;
    const key = getStockCartKey(item.stockId, item.batch);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    notifyStockWarningForItem(item);
  }
}

watch(
  () => state.meta.billDate,
  (newDate, oldDate) => {
    if (isEditMode.value || !newDate) return;
    if (!oldDate || getCurrentFinancialYear(newDate) !== getCurrentFinancialYear(oldDate)) {
      fetchNextBillNo(state.isReturnMode ? 'CREDIT_NOTE' : state.meta.btype);
    }
  }
);

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});

const canSave = computed(() => {
  if (state.currentBill?.status === 'CONVERTED') return false;
  return state.selectedParty && state.cart.length > 0 && state.cart.every(item => {
    const qty = state.isReturnMode ? item.returnQty : item.qty;
    return item.item && (parseFloat(qty) || 0) > 0 && (parseFloat(item.rate) || 0) >= 0;
  });
});

async function loadFromQuotation(id: string) {
  try {
    const res = await api.get(`/quotations/${id}`);
    if (!res?.success || !res.data) return;
    const q = res.data;
    state.meta.referenceNo = q.quotation_no || '';
    state.meta.narration = q.subject || '';
    if (q.party_id) {
      const party = state.parties.find((p: any) => String(p._id) === String(q.party_id));
      if (party) onPartySelect(party);
    }
    const boq = computeDocumentBoqSubtotal(q.body_doc || { type: 'doc', content: [] });
    if (boq.extractedRows.length > 0) {
      state.cart = boq.extractedRows.map(row => ({
        item: row.desc,
        hsn: '',
        qty: row.qty,
        uom: 'NOS',
        rate: row.rate,
        grate: q.summary_config?.gst_rate ?? 18,
        disc: row.disc || 0,
        itemType: 'SERVICE',
      }));
    } else if (q.computed_totals?.enabled && q.computed_totals.subtotal > 0) {
      state.cart = [
        {
          item: `${q.subject || 'Quoted Scope'} (Ref: ${q.quotation_no})`,
          hsn: '',
          qty: 1,
          uom: 'SRV',
          rate: q.computed_totals.subtotal,
          grate: q.summary_config?.gst_rate ?? 18,
          disc: 0,
          itemType: 'SERVICE',
        },
      ];
    }
  } catch (err) {
    console.error('Failed to prefill from quotation', err);
  }
}

async function loadExistingBill(id: string) {
  try {
    const res = await api.get(`/accounting/bills/${id}`);
    if (res.success) {
      const bill = res.data;
      state.currentBill = bill;
      const party = state.parties.find(p => p._id === bill.partyId);
      if (party) {
        state.selectedParty = party;
        const loc = party.gstLocations?.find((l: any) => l.gstin === bill.partyGstin);
        state.selectedPartyLocation = loc || null;
      } else {
        state.selectedParty = { _id: bill.partyId, name: bill.partyName, address: bill.partyAddress, gstin: bill.partyGstin };
        state.selectedPartyLocation = null;
      }
      state.selectedPartyGstin = bill.partyGstin;
      state.meta.billType = bill.billSubtype?.toLowerCase() === 'inter-state' ? 'inter-state' : 'intra-state';
      state.meta.reverseCharge = bill.reverseCharge;
      state.cart = bill.items.map((item: any) => ({ ...item, returnQty: 0, originalItem: true }));
    }
  } catch (err) {
    console.error('Failed to load original bill', err);
  }
}

async function loadBillForEditing(id: string) {
  try {
    const res = await api.get(`/accounting/bills/${id}`);
    if (res.success) {
      const bill = res.data;
      state.currentBill = bill;
      
      const party = state.parties.find(p => p._id === bill.partyId);
      if (party) {
        state.selectedParty = party;
        const loc = party.gstLocations?.find((l: any) => l.gstin === bill.partyGstin);
        state.selectedPartyLocation = loc || null;
      } else {
        state.selectedParty = { _id: bill.partyId, name: bill.partyName, address: bill.partyAddress, gstin: bill.partyGstin };
        state.selectedPartyLocation = null;
      }
      state.selectedPartyGstin = bill.partyGstin;
      
      if (bill.firmGstin) {
        const firmLoc = state.firmLocations.find(l => l.gst_number === bill.firmGstin);
        if (firmLoc) state.activeFirmLocation = firmLoc;
      }
      
      state.meta.btype = bill.btype || 'SALES';
      state.meta.billNo = bill.bno;
      state.meta.billDate = bill.bdate;
      state.meta.billType = bill.billSubtype?.toLowerCase() === 'inter-state' ? 'inter-state' : 'intra-state';
      state.meta.reverseCharge = bill.reverseCharge;
      state.meta.referenceNo = bill.orderNo || '';
      state.meta.referenceDate = bill.orderDate || '';
      state.meta.vehicleNo = bill.vehicleNo || '';
      state.meta.dispatchThrough = bill.dispatchThrough || '';
      state.meta.narration = bill.narration || '';
      
      state.cart = bill.items.map((item: any) => ({
        stockId: item.stockId,
        item: item.item,
        hsn: item.hsn,
        qty: item.qty,
        uom: item.uom,
        rate: item.rate,
        grate: item.grate,
        disc: item.disc || 0,
        itemType: item.itemType || 'GOODS',
        batch: item.batch || '',
        mrp: item.mrp || 0,
        narration: item.narration || '',
        pno: item.pno,
        oem: item.oem
      }));

      const qtySnapshot: Record<string, number> = {};
      if ((bill.btype === 'SALES' || bill.btype === 'DELIVERY_NOTE') && bill.status !== 'CANCELLED') {
        for (const item of bill.items || []) {
          if (item.itemType === 'SERVICE' || !item.stockId) continue;
          const key = getStockCartKey(item.stockId, item.batch);
          qtySnapshot[key] = (qtySnapshot[key] || 0) + (parseFloat(String(item.qty)) || 0);
        }
      }
      originalQtyMap.value = qtySnapshot;
      
      state.otherCharges = bill.otherCharges || [];
      
      state.selectedConsignee = {
        name: bill.consigneeName,
        address: bill.consigneeAddress,
        gstin: bill.consigneeGstin,
        state: bill.consigneeState,
        pin: bill.consigneePin
      };
      state.consigneeSameAsBillTo = false;
    }
  } catch (err) {
    console.error('Failed to load bill for editing', err);
  }
}

function onPartySelect(party: any) {
  const normParty = normalizePartyGstInfo(party);
  state.selectedParty = normParty;
  const primaryLoc = normParty.gstLocations?.find((l: any) => l.isPrimary) || normParty.gstLocations?.[0] || null;
  state.selectedPartyLocation = primaryLoc;
  state.selectedPartyGstin = primaryLoc?.gstin || normParty.gstin || 'UNREGISTERED';
  populateConsigneeFromBillTo();
  determineGstBillType();
  showPartyModal.value = false;
  focusPartySection();
}

function onPartyLocationChange(location?: any) {
  if (location) {
    state.selectedPartyLocation = location;
    state.selectedPartyGstin = location.gstin || state.selectedParty?.gstin || 'UNREGISTERED';
  }
  populateConsigneeFromBillTo();
  determineGstBillType();
}

function onFirmGstinChange(event: Event) {
  const gstin = (event.target as HTMLSelectElement).value;
  state.activeFirmLocation = state.firmLocations.find(location => (location.gst_number || '') === gstin) || state.firmLocations[0] || null;
  determineGstBillType();
}

watch([() => state.activeFirmLocation, () => state.selectedPartyLocation, () => state.selectedPartyGstin, () => state.consigneeSameAsBillTo, () => state.selectedConsignee], () => {
  determineGstBillType();
}, { deep: true });

function notifyStockWarningForItem(item: any) {
  const warning = evaluateStockWarning({
    item,
    stocks: state.stocks,
    cart: state.cart,
    mode: 'sales',
    btype: state.meta.btype,
    isReturnMode: state.isReturnMode,
    originalQtyMap: originalQtyMap.value
  });
  if (warning?.shouldWarn) {
    toast.add({
      title: warning.title,
      description: warning.description,
      color: 'warning'
    });
  }
}

function onCartQtyChange(index: number) {
  const item = state.cart[index];
  if (item) {
    notifyStockWarningForItem(item);
  }
}

function onAddCartItem() {
  if (state.isReturnMode) return;
  replacingRowIndex.value = null;
  saveFocus();
  showStockModal.value = true;
}

function onReplaceCartItem(index: number) {
  if (state.isReturnMode || index < 0 || index >= state.cart.length) return;
  saveFocus();
  replacingRowIndex.value = index;
  showStockModal.value = true;
}

function onCartBackspaceOut() {
  const narration = document.querySelector('.detail-panel textarea') as HTMLTextAreaElement;
  if (narration) {
    narration.focus();
    const len = narration.value.length;
    narration.setSelectionRange?.(len, len);
  }
}

function onCartComplete() {
  const saveBtn = document.querySelector('.header-actions .primary-btn') as HTMLElement;
  saveBtn?.focus();
}

function onStockSelect(stock: any) {
  const selectedBatch = stock.selectedBatch;
  const batchNo = selectedBatch?.batch || '';
  const replaceIdx = replacingRowIndex.value;
  replacingRowIndex.value = null;

  const newLine = {
    stockId: stock._id,
    item: stock.item,
    hsn: stock.hsn,
    qty: 1,
    uom: selectedBatch?.uom || stock.uom,
    rate: selectedBatch?.rate || stock.rate,
    grate: selectedBatch?.grate || stock.grate,
    disc: 0,
    itemType: 'GOODS',
    batch: batchNo,
    mrp: selectedBatch?.mrp || stock.mrp
  };

  let targetIndex = 0;
  let targetRow: any;

  if (replaceIdx !== null && state.cart[replaceIdx]) {
    const existingOther = state.cart.find((item, idx) =>
      idx !== replaceIdx && item.stockId === stock._id && (item.batch || '') === batchNo
    );
    if (existingOther) {
      existingOther.qty++;
      state.cart.splice(replaceIdx, 1);
      targetRow = existingOther;
      targetIndex = state.cart.indexOf(existingOther);
    } else {
      state.cart.splice(replaceIdx, 1, newLine);
      targetRow = newLine;
      targetIndex = replaceIdx;
    }
  } else {
    const existing = state.cart.find(item => item.stockId === stock._id && (item.batch || '') === batchNo);
    if (existing) {
      existing.qty++;
      targetRow = existing;
      targetIndex = state.cart.indexOf(existing);
    } else {
      state.cart.push(newLine);
      targetRow = newLine;
      targetIndex = state.cart.length - 1;
    }
  }

  notifyStockWarningForItem(targetRow);
  showStockModal.value = false;
  nextTick(() => {
    const qtyInput = document.querySelector(`tr[data-row="${targetIndex}"] input.qty-input`) as HTMLElement;
    if (qtyInput) {
      qtyInput.focus();
      if (qtyInput instanceof HTMLInputElement) qtyInput.select();
    }
  });
}

function addServiceLine() {
  state.cart.push({
    item: '',
    hsn: '',
    qty: 1,
    uom: 'SRV',
    rate: 0,
    grate: 18,
    disc: 0,
    itemType: 'SERVICE'
  });
  nextTick(() => {
    const lastIndex = state.cart.length - 1;
    const itemInput = document.querySelector(`tr[data-row="${lastIndex}"] input.item-name-input`) as HTMLElement;
    if (itemInput) {
      itemInput.focus();
      if (itemInput instanceof HTMLInputElement) itemInput.select();
    }
  });
}

function removeCartItem(index: number) {
  state.cart.splice(index, 1);
  nextTick(() => {
    if (state.cart.length > 0) {
      const targetIndex = Math.min(index, state.cart.length - 1);
      const targetRow = document.querySelector(`tr[data-row="${targetIndex}"]`);
      if (targetRow) {
        const input = (targetRow.querySelector('input.qty-input') || targetRow.querySelector('input.item-name-input')) as HTMLElement;
        if (input) {
          input.focus();
          if (input instanceof HTMLInputElement) input.select();
          return;
        }
      }
    } else {
      const emptyBtn = document.querySelector('.empty-state button') as HTMLElement;
      if (emptyBtn) {
        emptyBtn.focus();
        return;
      }
      const narration = document.querySelector('.detail-panel textarea') as HTMLElement;
      narration?.focus();
    }
  });
}

function handleServiceInput() {}

async function resetForm() {
  const confirmed = await confirm({
    title: 'Discard Invoice Details',
    message: 'Clear current invoice details?',
    variant: 'warning',
    confirmLabel: 'Clear Details',
  });
  if (confirmed) {
    resetFormState();
    nextTick(() => firstInputRef.value?.focus());
  }
}

async function saveInvoice() {
  if (!canSave.value || loading.value) return;

  loading.value = true;
  try {
    const payload = state.isReturnMode
      ? {
          originalBillId: state.returnFromBillId,
          returnCart: state.cart.map(item => ({
            ...item,
            qty: parseFloat(item.returnQty) || 0
          })).filter(item => item.qty > 0),
          narration: state.meta.narration,
          bdate: state.meta.billDate
        }
      : {
          meta: {
            ...state.meta,
            btype: state.meta.btype || 'SALES',
            firmGstin: state.activeFirmLocation?.gst_number || null,
            partyGstin: state.selectedPartyGstin || null
          },
          party: state.selectedParty,
          cart: state.cart,
          otherCharges: state.otherCharges,
          consignee: state.selectedConsignee
        };

    let res;
    if (state.isReturnMode) {
      res = await api.post('/accounting/credit-notes', payload);
    } else if (isEditMode.value) {
      const endpoint = state.meta.btype === 'PROFORMA' 
        ? `/accounting/proforma/${route.params.id}` 
        : (state.meta.btype === 'DELIVERY_NOTE' ? `/accounting/delivery-note/${route.params.id}` : `/accounting/sales/${route.params.id}`);
      res = await api.put(endpoint, payload);
    } else {
      const endpoint = state.meta.btype === 'PROFORMA' 
        ? '/accounting/proforma' 
        : (state.meta.btype === 'DELIVERY_NOTE' ? '/accounting/delivery-note' : '/accounting/sales');
      res = await api.post(endpoint, payload);
    }

    if (res.success) {
      createdBill.value = res.data || { _id: route.params.id, bno: state.meta.billNo };
      createdPartyEmail.value = resolveEntityEmail(res.data) || resolveEntityEmail(state.selectedParty);
      if (sourceQuotationId.value && createdBill.value?._id) {
        await api.post(`/quotations/${sourceQuotationId.value}/convert`, {
          targetType: state.meta.btype === 'PROFORMA' ? 'PROFORMA' : 'SALES',
          targetId: createdBill.value._id,
          targetNo: createdBill.value.bno,
        }).catch(() => {});
      }
      showPrintModal.value = true;
    }
  } catch (err: any) {
    toast.add({ title: 'Save Failed', description: err.message || 'Failed to save invoice', color: 'error' });
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.invoice-page {
  height: calc(100vh - 84px);
  min-height: calc(100vh - 84px);
  display: flex;
  flex-direction: column;
  background: #f8fafc;
  color: #0f172a;
  border: 1px solid #cbd5e1;
  border-radius: 0;
  overflow: hidden;
  margin: 0;
}
.return-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 24px;
  background: #92400e;
  color: white;
  font-size: 13px;
  font-weight: 800;
}
.return-banner button {
  border: 1px solid rgba(255,255,255,0.45);
  background: transparent;
  color: white;
  border-radius: 6px;
  padding: 6px 10px;
  cursor: pointer;
}
.page-header {
  display: flex;
  align-items: center;
  gap: 0;
  padding: 8px 12px 8px 0;
  background: white;
  border-bottom: 1px solid #dbe3ee;
  flex-wrap: wrap;
}
.title-block {
  width: 340px;
  flex: 0 0 340px;
  box-sizing: border-box;
  padding-left: 12px;
  padding-right: 12px;
  border-right: 1px solid #dbe3ee;
}
.title-block p,
.eyebrow {
  margin: 0 0 4px;
  color: #64748b;
  font-size: 10px;
  font-weight: 850;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
h1 {
  margin: 0;
  font-size: 18px;
  line-height: 1;
  font-weight: 800;
}
.header-fields {
  flex: 1 1 auto;
  display: flex;
  align-items: flex-end;
  gap: 10px;
  flex-wrap: wrap;
  padding-left: 12px;
}
.header-fields label {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.header-fields label span {
  font-size: 9px;
  font-weight: 800;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
.header-fields input,
.header-fields select {
  height: 28px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #0f172a;
  border-radius: 4px;
  padding: 0 6px;
  font-size: 11px;
  font-weight: 700;
  outline: none;
}
.header-fields input:focus,
.header-fields select:focus {
  border-color: #2563eb;
  background: white;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15);
}
.header-fields .readonly-input {
  background: #f1f5f9;
  color: #475569;
  cursor: not-allowed;
}
.inline-toggle {
  flex-direction: row !important;
  align-items: center;
  gap: 6px !important;
  height: 28px;
  margin-top: 0;
  cursor: pointer;
}
.inline-toggle input {
  height: auto;
}
.gst-status {
  margin-top: 0;
  height: 28px;
  display: inline-flex;
  align-items: center;
  padding: 0 8px;
  border-radius: 4px;
  background: #dcfce7;
  color: #166534;
  font-size: 10px;
  font-weight: 800;
}
.gst-status.off {
  background: #fee2e2;
  color: #991b1b;
}
.header-actions {
  margin-left: auto;
  display: flex;
  gap: 6px;
}
.ghost-btn,
.primary-btn {
  height: 32px;
  padding: 0 12px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.ghost-btn {
  border: 1px solid #cbd5e1;
  background: white;
  color: #475569;
}
.ghost-btn:hover {
  background: #f1f5f9;
}
.primary-btn {
  border: none;
  background: #2563eb;
  color: white;
}
.primary-btn:hover:not(:disabled) {
  background: #1d4ed8;
}
.primary-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.primary-btn span {
  padding: 1px 4px;
  background: rgba(255, 255, 255, 0.25);
  border-radius: 3px;
  font-size: 9px;
}
.workspace {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
.side-panel {
  width: 340px;
  flex: 0 0 340px;
  background: white;
  border-right: 1px solid #dbe3ee;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}
.main-panel {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.detail-panel {
  padding: 12px;
  border-top: 1px solid #e2e8f0;
}
.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.panel-head h2 {
  margin: 0;
  font-size: 12px;
  font-weight: 800;
  text-transform: uppercase;
  color: #0f172a;
}
.panel-head button {
  font-size: 10px;
  font-weight: 800;
  color: #2563eb;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  padding: 3px 8px;
  border-radius: 4px;
  cursor: pointer;
}
.field-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.field-grid label {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.field-grid label.wide {
  grid-column: span 2;
}
.field-grid span {
  font-size: 9px;
  font-weight: 800;
  color: #64748b;
  text-transform: uppercase;
}
.field-grid input,
.field-grid textarea {
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #0f172a;
  border-radius: 4px;
  padding: 5px 6px;
  font-size: 11px;
  font-weight: 700;
  outline: none;
}
.field-grid input:focus,
.field-grid textarea:focus {
  border-color: #2563eb;
  background: white;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15);
}
.drawer-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(4px);
  z-index: 50;
  display: flex;
  justify-content: flex-end;
}
.party-drawer {
  width: 420px;
  max-width: 90vw;
  height: 100%;
  background: white;
  box-shadow: -4px 0 24px rgba(0, 0, 0, 0.15);
  display: flex;
  flex-direction: column;
}
.drawer-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid #e2e8f0;
}
.drawer-head h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
}
.drawer-close {
  background: transparent;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.search-box {
  padding: 12px 20px;
  border-bottom: 1px solid #e2e8f0;
  background: #f8fafc;
}
.search-input {
  width: 100%;
  border: 2px solid #2563eb;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 700;
  outline: none;
  background: white;
}
.party-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}
.party-option {
  width: 100%;
  text-align: left;
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 6px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  transition: all 0.15s;
}
.party-option:hover {
  background: #eff6ff;
  border-color: #93c5fd;
}
.party-option.active {
  background: #2563eb;
  border-color: #1d4ed8;
  color: white;
}
.party-option.active strong,
.party-option.active span {
  color: white;
}
.party-option strong {
  font-size: 13px;
  font-weight: 800;
  color: #0f172a;
}
.party-option span {
  font-size: 10px;
  color: #64748b;
  font-weight: 700;
}
.party-bal-badge {
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  white-space: nowrap;
  letter-spacing: -0.01em;
}
.bal-dr {
  background: #fffbeb;
  color: #b45309;
  border: 1px solid #fde68a;
}
.bal-cr {
  background: #ecfdf5;
  color: #047857;
  border: 1px solid #a7f3d0;
}
.bal-nil {
  background: #f8fafc;
  color: #64748b;
  border: 1px solid #e2e8f0;
}
.party-option.active .party-bal-badge {
  background: rgba(255, 255, 255, 0.22) !important;
  border-color: rgba(255, 255, 255, 0.45) !important;
  color: #ffffff !important;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
}
kbd {
  padding: 1px 4px;
  background: #e2e8f0;
  color: #1e293b;
  border-radius: 3px;
  font-family: monospace;
  font-size: 10px;
  font-weight: 800;
}
</style>
