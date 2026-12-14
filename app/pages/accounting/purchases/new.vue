<template>
  <div class="invoice-page purchase-page">
    <div v-if="state.isReturnMode && state.currentBill" class="return-banner">
      <span>Purchase return for bill #{{ state.currentBill.bno }}</span>
      <button type="button" @click="router.push('/accounting/purchases/new')">Cancel return</button>
    </div>

    <header class="page-header">
      <div class="title-block">
        <p>{{ state.currentFirmName }}</p>
        <h1>{{ state.isReturnMode ? 'Debit Note' : (isEditMode ? 'Edit Purchase Bill' : 'Purchase Bill') }}</h1>
      </div>

      <div class="header-fields">
        <label>
          <span>Supplier bill no</span>
          <input 
            ref="supplierBillNoInputRef" 
            v-model="state.meta.supplierBillNo" 
            type="text" 
            placeholder="INV-000" 
            @keydown.enter.prevent="onSupplierBillNoEnter" 
          />
        </label>
        <label>
          <span>System purchase no</span>
          <input :value="state.meta.billNo || (state.isReturnMode ? 'DN-AUTO' : 'AUTO')" type="text" readonly class="readonly-input" />
        </label>
        <label>
          <span>Bill date</span>
          <input 
            ref="billDateInputRef" 
            v-model="state.meta.billDate" 
            type="date" 
            @keydown.enter.prevent="onDateEnter" 
            @keydown.backspace="onDateBackspace($event)"
          />
        </label>
        <label v-if="state.firmLocations.length >= 1">
          <span>Receiving GSTIN</span>
          <select 
            ref="firmGstinSelectRef"
            :value="state.activeFirmLocation?.gst_number || ''" 
            :disabled="state.isReturnMode" 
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
            :disabled="state.isReturnMode"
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
            :disabled="state.isReturnMode" 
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
        <button class="primary-btn" type="button" :disabled="loading || !canSave" @click="saveInvoice" title="Save Bill (F8)">
          {{ loading ? 'Saving...' : state.isReturnMode ? 'Create Debit Note' : (isEditMode ? 'Update Bill' : 'Receive Stock') }}
          <span>F8</span>
        </button>
      </div>
    </header>

    <main class="workspace">
      <aside class="side-panel">
        <PartyManager
          :state="state"
          title="Supplier (Bill From)"
          empty-subtitle="Supplier record (Press F3 to Select)"
          @open-modal="showPartyModal = true"
          @create-party="showCreatePartyModal = true"
          @edit-party="openEditPartyModal(state.selectedParty)"
          @location-change="onPartyLocationChange"
        />

        <section class="detail-panel">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Details</p>
              <h2>Inward configuration</h2>
            </div>
            <button type="button" @click="showOtherChargesModal = true">Charges F4</button>
          </div>

          <div class="field-grid">
            <label class="wide">
              <span>Dispatch mode / reference</span>
              <input 
                ref="dispatchInputRef" 
                v-model="state.meta.dispatchThrough" 
                type="text" 
                placeholder="Transport, hand delivery, self pickup" 
                @keydown.enter.prevent="onDispatchEnter" 
                @keydown.backspace="onDispatchBackspace($event)" 
              />
            </label>
            <label>
              <span>Reference / PO No</span>
              <input 
                ref="referenceInputRef" 
                v-model="state.meta.referenceNo" 
                type="text" 
                placeholder="Optional GRN or PO reference" 
                @keydown.enter.prevent="onReferenceEnter" 
                @keydown.backspace="onReferenceBackspace($event)" 
              />
            </label>
            <label>
              <span>PO Date (Optional)</span>
              <input 
                ref="referenceDateInputRef" 
                v-model="state.meta.referenceDate" 
                type="date" 
                @keydown.enter.prevent="onReferenceDateEnter" 
                @keydown.backspace="onReferenceDateBackspace($event)" 
              />
            </label>
            <label class="wide">
              <span>Narration</span>
              <textarea 
                ref="narrationInputRef" 
                v-model="state.meta.narration" 
                rows="4" 
                placeholder="Additional notes... (Enter jumps to Stock F2)" 
                @keydown.enter="onNarrationEnter" 
                @keydown.backspace="onNarrationBackspace($event)"
              ></textarea>
            </label>
          </div>
        </section>
      </aside>

      <section class="main-panel">
        <CartManager
          :state="state"
          mode="purchase"
          @add-item="onAddCartItem"
          @remove-item="removeCartItem"
          @replace-item="onReplaceCartItem"
          @backspace-out="onCartBackspaceOut"
          @cart-complete="onCartComplete"
          @qty-change="onCartQtyChange"
        />
        <InvoiceSummary :state="state" :totals="totals" />
      </section>
    </main>

    <StockModal v-model="showStockModal" :stocks="state.stocks" @select="onStockSelect" @create-stock="showCreateStockModal = true" @edit-stock="onEditStock" />
    <CreateStockModal v-model="showCreateStockModal" @saved="fetchData" />
    <EditStockModal v-model="showEditStockModal" :stock="selectedStockToEdit" @saved="fetchData" />
    <PartyModal v-model="showCreatePartyModal" @saved="(p: any) => { fetchData(); onPartySelect(p); }" />
    <PartyModal v-model="showEditPartyModal" :account-id="selectedPartyToEdit?._id" :initial-data="selectedPartyToEdit" default-type="SUNDRY_CREDITORS" @saved="onPartyEditedAndSaved" />
    <OtherChargesModal v-model="showOtherChargesModal" :other-charges="state.otherCharges" />

    <!-- Print & Success Modal with Complete Zero-Mouse Keyboard Support -->
    <UModal v-model:open="showPrintModal" title="Bill Saved Successfully">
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
            <h3 class="text-lg font-black text-gray-900 dark:text-white">Bill #{{ createdBill?.bno }} Saved</h3>
            <p class="text-xs text-gray-500 dark:text-zinc-400 mt-1 font-medium">
              Press <kbd class="px-1.5 py-0.5 bg-slate-100 dark:bg-zinc-800 rounded font-bold font-mono">P</kbd> for PDF, <kbd class="px-1.5 py-0.5 bg-slate-100 dark:bg-zinc-800 rounded font-bold font-mono">E</kbd> for Excel, or <kbd class="px-1.5 py-0.5 bg-slate-100 dark:bg-zinc-800 rounded font-bold font-mono">Enter / ESC</kbd> for Next Bill
            </p>
          </div>
          <div class="flex flex-wrap gap-2.5 mt-2 w-full justify-center">
            <UButton 
              color="primary" 
              icon="i-heroicons-arrow-down-tray" 
              label="Download PDF (P)" 
              class="font-bold print-btn cursor-pointer"
              @click="downloadCreatedPDF" 
            />
            <UButton 
              color="success" 
              icon="i-heroicons-table-cells" 
              label="Export Excel (E)" 
              class="font-bold print-btn cursor-pointer"
              @click="downloadCreatedExcel" 
            />
            <UButton 
              color="neutral" 
              variant="outline" 
              label="Next Bill (ESC / Enter)" 
              class="font-bold print-btn cursor-pointer"
              @click="closePrintModal" 
            />
          </div>
        </div>
      </template>
    </UModal>

    <!-- Keyboard Shortcuts Cheatsheet Modal (F1 / ?) -->
    <UModal v-model:open="showHelpModal" title="Purchase Bill Keyboard Cheatsheet">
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
              <p class="font-bold text-slate-800 dark:text-white mt-1">Supplier Selector</p>
              <p class="text-[10px] text-slate-400">Search & select vendor record</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-indigo-600 text-sm">F4</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Other Charges</p>
              <p class="text-[10px] text-slate-400">Add freight, packing, delivery</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-rose-600 text-sm">F8 / Ctrl+S</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Save Bill</p>
              <p class="text-[10px] text-slate-400">Finalize & receive stock</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-amber-600 text-sm">F9</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Discard (Clear)</p>
              <p class="text-[10px] text-slate-400">Clear and reset voucher</p>
            </div>
            <div class="p-3 bg-slate-50 dark:bg-zinc-800/60 rounded-xl border border-slate-200 dark:border-zinc-700">
              <span class="font-mono font-black text-purple-600 text-sm">Insert / Ctrl+N</span>
              <p class="font-bold text-slate-800 dark:text-white mt-1">Register New</p>
              <p class="text-[10px] text-slate-400">Quick create Party or Stock</p>
            </div>
          </div>
          <div class="pt-2 border-t border-slate-200 dark:border-zinc-700 text-slate-500 text-[11px] flex justify-between items-center gap-2">
            <span><kbd class="font-bold">Enter</kbd> Next • <kbd class="font-bold">Backspace</kbd> Prev • <kbd class="font-bold">Shift+F2</kbd> / <kbd class="font-bold">Alt+⌫</kbd> Replace Item • <kbd class="font-bold">Ctrl+D</kbd> / <kbd class="font-bold">Del</kbd> Remove Row</span>
            <UButton size="xs" color="neutral" variant="outline" label="Got it (ESC)" class="cursor-pointer" @click="showHelpModal = false" />
          </div>
        </div>
      </template>
    </UModal>

    <div v-if="showPartyModal" class="drawer-backdrop" @click.self="showPartyModal = false">
      <div class="party-drawer" role="dialog" aria-modal="true" aria-label="Select supplier" @keydown="handlePartyDrawerKeydown">
        <header class="drawer-head">
          <div>
            <p class="eyebrow">Records</p>
            <h2>Select supplier</h2>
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
            <strong>{{ party.name || party.firm }}</strong>
            <span>{{ party.gstin || 'UNREGISTERED' }} | {{ party.state || '-' }}</span>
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
import CartManager from '@/components/accounting/CartManager.vue';
import InvoiceSummary from '@/components/accounting/InvoiceSummary.vue';
import StockModal from '@/components/accounting/StockModal.vue';
import CreateStockModal from '@/components/accounting/CreateStockModal.vue';
import EditStockModal from '@/components/accounting/EditStockModal.vue';
import PartyModal from '@/components/accounting/PartyModal.vue';
import OtherChargesModal from '@/components/accounting/OtherChargesModal.vue';
import PrintConfigModal from '@/components/accounting/PrintConfigModal.vue';
import { api } from '@/utils/api';
import { useKeyboardNavigation } from '@/composables/useKeyboardNavigation';
import { useConfirm } from '@/composables/useConfirm';
import { evaluateStockWarning } from '@/utils/stock-warning';

const router = useRouter();
const route = useRoute();
const toast = useToast();
const { confirm } = useConfirm();
const { state, totals, fetchData, fetchNextBillNo, determineGstBillType, populateConsigneeFromBillTo, normalizePartyGstInfo } = useBillingState();
const { saveFocus, restoreFocus, trackPageFocus, handleEnterKey, handleBackspaceKey } = useKeyboardNavigation();

const supplierBillNoInputRef = ref<HTMLInputElement | null>(null);
const firstInputRef = computed(() => supplierBillNoInputRef.value);
const billDateInputRef = ref<HTMLInputElement | null>(null);
const firmGstinSelectRef = ref<HTMLSelectElement | null>(null);
const txTypeSelectRef = ref<HTMLSelectElement | null>(null);
const reverseChargeInputRef = ref<HTMLInputElement | null>(null);
const dispatchInputRef = ref<HTMLInputElement | null>(null);
const referenceInputRef = ref<HTMLInputElement | null>(null);
const referenceDateInputRef = ref<HTMLInputElement | null>(null);
const narrationInputRef = ref<HTMLTextAreaElement | null>(null);
const partySearchInputRef = ref<HTMLInputElement | null>(null);
const printModalContainerRef = ref<HTMLElement | null>(null);
const partySelectedIndex = ref(0);

const showStockModal = ref(false);
const replacingRowIndex = ref<number | null>(null);
const showPartyModal = ref(false);
const partySearchQuery = ref('');
const showPrintModal = ref(false);
const showPrintConfigModal = ref(false);
const showHelpModal = ref(false);
const createdBill = ref<any>(null);
const isEditMode = ref(false);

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
      nextTick(() => {
        supplierBillNoInputRef.value?.focus();
        supplierBillNoInputRef.value?.select();
      });
      setTimeout(() => {
        supplierBillNoInputRef.value?.focus();
        supplierBillNoInputRef.value?.select();
      }, 50);
    }
  }
});

function restoreFocusIfUnfocused() {
  setTimeout(() => {
    const active = document.activeElement;
    if (!active || active.tagName === 'BODY' || active.closest('.drawer-backdrop, .fixed, [role="dialog"]')) {
      restoreFocus();
    }
  }, 60);
}

watch(showHelpModal, (isOpen) => {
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

watch(partySearchQuery, () => {
  partySelectedIndex.value = 0;
});

watch(partySelectedIndex, () => {
  nextTick(() => {
    const activeEl = document.querySelector('.party-option.active');
    activeEl?.scrollIntoView({ block: 'nearest' });
  });
});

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

// ─── Header Enter & Backspace Flow ───
function onSupplierBillNoEnter() {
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
  if (!target.value || e.ctrlKey || e.altKey) {
    e.preventDefault();
    supplierBillNoInputRef.value?.focus();
    supplierBillNoInputRef.value?.select();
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
    // 1. If party has multiple branches/GSTIN locations, focus the billing branch select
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
    // 3. Fallback to dispatchInputRef
    dispatchInputRef.value?.focus();
    dispatchInputRef.value?.select();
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

// ─── Inward Configuration Flow ───
function onDispatchEnter() {
  referenceInputRef.value?.focus();
  referenceInputRef.value?.select();
}

function onDispatchBackspace(e: KeyboardEvent) {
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
    // 3. Fallback to header
    if (reverseChargeInputRef.value) {
      reverseChargeInputRef.value.focus();
    } else {
      supplierBillNoInputRef.value?.focus();
      supplierBillNoInputRef.value?.select();
    }
  }
}

function onReferenceEnter() {
  referenceDateInputRef.value?.focus();
}

function onReferenceDateEnter() {
  narrationInputRef.value?.focus();
  narrationInputRef.value?.select();
}

function onReferenceDateBackspace(e: KeyboardEvent) {
  const target = e.target as HTMLInputElement;
  if (target && !target.value) {
    e.preventDefault();
    referenceInputRef.value?.focus();
    referenceInputRef.value?.select();
  }
}

function onReferenceBackspace(e: KeyboardEvent) {
  const target = e.target as HTMLInputElement;
  if (target && (target.value === '' || (target.selectionStart === 0 && target.selectionEnd === 0))) {
    e.preventDefault();
    dispatchInputRef.value?.focus();
    dispatchInputRef.value?.select();
  }
}

function onNarrationEnter(e: KeyboardEvent) {
  if (e.shiftKey) return;
  e.preventDefault();
  if (state.cart.length > 0) {
    const firstRowInput = document.querySelector('tr[data-row="0"] input.qty-input, tr[data-row="0"] input.item-name-input') as HTMLElement;
    if (firstRowInput) {
      firstRowInput.focus();
      if (firstRowInput instanceof HTMLInputElement) firstRowInput.select();
      return;
    }
  }
  if (state.isReturnMode) return;
  saveFocus();
  showStockModal.value = true;
}

function onNarrationBackspace(e: KeyboardEvent) {
  const target = e.target as HTMLTextAreaElement;
  if (target && (target.value === '' || (target.selectionStart === 0 && target.selectionEnd === 0))) {
    e.preventDefault();
    referenceDateInputRef.value?.focus();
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

function handlePrintModalKeydown(e: KeyboardEvent) {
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
    nextTick(() => {
      supplierBillNoInputRef.value?.focus();
      supplierBillNoInputRef.value?.select();
    });
    setTimeout(() => {
      supplierBillNoInputRef.value?.focus();
      supplierBillNoInputRef.value?.select();
    }, 50);
  } else {
    router.push('/accounting/bills');
  }
}

async function resetForm() {
  const confirmed = await confirm({
    title: 'Discard Bill Details',
    message: 'Clear current bill details?',
    variant: 'warning',
    confirmLabel: 'Clear Details',
  });
  if (confirmed) {
    resetFormState();
    nextTick(() => {
      supplierBillNoInputRef.value?.focus();
      supplierBillNoInputRef.value?.select();
    });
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
  state.meta.supplierBillNo = '';
  state.meta.billDate = getTodayIstDate();
  state.meta.billNo = '';
  state.otherCharges = [];
  state.currentBill = null;
  state.isReturnMode = false;
  state.returnFromBillId = null;
  createdBill.value = null;
  fetchNextBillNo(state.meta.btype);
  fetchData();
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
    return name.includes(query) || gstin.includes(query) || stateName.includes(query);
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

watch(showOtherChargesModal, (isOpen) => {
  if (isOpen) {
    saveFocus();
  } else {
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

function onEditStock(stock: any) {
  selectedStockToEdit.value = stock;
  showEditStockModal.value = true;
}

const handleKeydown = (e: KeyboardEvent) => {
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
  } else if (e.key === 'F8' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) {
    e.preventDefault();
    if (!canSave.value) {
      if (!state.meta.supplierBillNo && !state.isReturnMode) {
        supplierBillNoInputRef.value?.focus();
        supplierBillNoInputRef.value?.select();
        return;
      }
      if (!state.selectedParty) {
        saveFocus();
        showPartyModal.value = true;
        return;
      }
      if (state.cart.length === 0 && !state.isReturnMode) {
        saveFocus();
        showStockModal.value = true;
        return;
      }
    }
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
  state.meta.btype = 'PURCHASE';
  await fetchData();

  if (route.params.id) {
    isEditMode.value = true;
    await loadBillForEditing(route.params.id as string);
  } else if (route.query.returnFrom) {
    state.isReturnMode = true;
    state.returnFromBillId = route.query.returnFrom as string;
    await loadExistingBill(state.returnFromBillId);
    await fetchNextBillNo('DEBIT_NOTE');
  } else {
    await fetchNextBillNo('PURCHASE');
  }

  trackPageFocus();

  nextTick(() => {
    supplierBillNoInputRef.value?.focus();
    supplierBillNoInputRef.value?.select();
  });
  setTimeout(() => {
    supplierBillNoInputRef.value?.focus();
    supplierBillNoInputRef.value?.select();
  }, 50);
  setTimeout(() => {
    supplierBillNoInputRef.value?.focus();
    supplierBillNoInputRef.value?.select();
  }, 150);
});

watch(
  () => state.meta.billDate,
  (newDate, oldDate) => {
    if (isEditMode.value || !newDate) return;
    if (!oldDate || getCurrentFinancialYear(newDate) !== getCurrentFinancialYear(oldDate)) {
      fetchNextBillNo(state.isReturnMode ? 'DEBIT_NOTE' : 'PURCHASE');
    }
  }
);

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});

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
      
      state.meta.billNo = bill.bno;
      state.meta.billDate = bill.bdate;
      state.meta.billType = bill.billSubtype?.toLowerCase() === 'inter-state' ? 'inter-state' : 'intra-state';
      state.meta.reverseCharge = bill.reverseCharge;
      state.meta.referenceNo = bill.orderNo || '';
      state.meta.referenceDate = bill.orderDate || '';
      state.meta.dispatchThrough = bill.dispatchThrough || '';
      state.meta.narration = bill.narration || '';
      state.meta.supplierBillNo = bill.supplierBillNo || '';
      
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

const canSave = computed(() => {
  const partyOk = state.selectedParty;
  const supplierBillNoOk = state.isReturnMode || state.meta.supplierBillNo;
  const cartOk = state.cart.length > 0 && state.cart.every(item => {
    const qty = state.isReturnMode ? item.returnQty : item.qty;
    return item.item && (parseFloat(qty) || 0) > 0 && (parseFloat(item.rate) || 0) > 0;
  });
  return partyOk && supplierBillNoOk && cartOk;
});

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

function onCartQtyChange(index: number) {
  const item = state.cart[index];
  if (!item) return;
  const warning = evaluateStockWarning({
    item,
    stocks: state.stocks,
    cart: state.cart,
    mode: 'purchase',
    btype: state.meta.btype,
    isReturnMode: state.isReturnMode
  });
  if (warning?.shouldWarn) {
    toast.add({
      title: warning.title,
      description: warning.description,
      color: 'warning'
    });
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
  if (narrationInputRef.value) {
    narrationInputRef.value.focus();
    const len = narrationInputRef.value.value.length;
    narrationInputRef.value.setSelectionRange?.(len, len);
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
    batch: batchNo,
    qty: 1,
    uom: selectedBatch?.uom || stock.uom || 'PCS',
    rate: selectedBatch?.rate || stock.rate || 0,
    grate: selectedBatch?.grate || stock.grate || 18,
    disc: 0,
    itemType: 'GOODS',
    mrp: selectedBatch?.mrp || stock.mrp || 0,
    pno: stock.pno,
    oem: stock.oem
  };

  let targetIndex = 0;
  if (replaceIdx !== null && state.cart[replaceIdx]) {
    const existingOther = state.cart.find((item, idx) =>
      idx !== replaceIdx && item.stockId === stock._id && (item.batch || '') === batchNo
    );
    if (existingOther) {
      existingOther.qty++;
      state.cart.splice(replaceIdx, 1);
      targetIndex = state.cart.indexOf(existingOther);
    } else {
      state.cart.splice(replaceIdx, 1, newLine);
      targetIndex = replaceIdx;
    }
  } else {
    const existing = state.cart.find(item => item.stockId === stock._id && (item.batch || '') === batchNo);
    if (existing) {
      existing.qty++;
      targetIndex = state.cart.indexOf(existing);
    } else {
      state.cart.push(newLine);
      targetIndex = state.cart.length - 1;
    }
  }

  showStockModal.value = false;
  nextTick(() => {
    const targetRow = document.querySelector(`tr[data-row="${targetIndex}"]`);
    if (targetRow) {
      const targetInput = (targetRow.querySelector('input.qty-input') || targetRow.querySelector('input.item-name-input')) as HTMLElement;
      if (targetInput) {
        targetInput.focus();
        if (targetInput instanceof HTMLInputElement) targetInput.select();
      }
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
            btype: 'PURCHASE',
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
      res = await api.post('/accounting/debit-notes', payload);
    } else if (isEditMode.value) {
      res = await api.put(`/accounting/purchases/${route.params.id}`, payload);
    } else {
      res = await api.post('/accounting/purchases', payload);
    }
    
    if (res.success) {
      createdBill.value = res.data || { _id: route.params.id, bno: state.meta.billNo };
      showPrintModal.value = true;
    }
  } catch (err: any) {
    toast.add({ title: 'Save Failed', description: err.message || 'Failed to save bill', color: 'error' });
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
}
.return-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 24px;
  background: #991b1b;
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
  gap: 10px;
  flex-wrap: wrap;
  align-items: flex-end;
  padding-left: 12px;
}
.header-actions {
  margin-left: auto;
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  align-items: center;
}
label {
  display: grid;
  gap: 5px;
}
label span {
  color: #64748b;
  font-size: 11px;
  font-weight: 850;
}
input,
select,
textarea {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: white;
  padding: 5px 8px;
  color: #0f172a;
  font-size: 12px;
  outline: none;
}
.readonly-input {
  width: 118px;
  background: #f1f5f9;
  color: #64748b;
  font-weight: 800;
  cursor: not-allowed;
}
.inline-toggle {
  display: flex;
  grid-template-columns: none;
  align-items: center;
  gap: 6px;
  min-height: 29px;
  padding-bottom: 1px;
}
.inline-toggle input {
  width: 15px;
  height: 15px;
  padding: 0;
}
.inline-toggle span {
  white-space: nowrap;
}
.gst-status {
  align-self: end;
  border-radius: 4px;
  background: #dcfce7;
  color: #166534;
  padding: 6px 8px;
  font-size: 10px;
  font-weight: 900;
}
.gst-status.off {
  background: #fee2e2;
  color: #991b1b;
}
textarea {
  resize: vertical;
}
input:focus,
select:focus,
textarea:focus {
  border-color: #047857;
  box-shadow: 0 0 0 3px rgba(4, 120, 87, 0.12);
}
.primary-btn,
.ghost-btn {
  border-radius: 4px;
  padding: 7px 12px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.primary-btn {
  border: 1px solid #047857;
  background: #047857;
  color: white;
}
.primary-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.primary-btn span {
  margin-left: 6px;
  opacity: 0.7;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.ghost-btn {
  border: 1px solid #cbd5e1;
  background: white;
  color: #475569;
}
.workspace {
  min-height: 0;
  flex: 1;
  display: flex;
  gap: 0;
  padding: 0;
  overflow: hidden;
}
.side-panel,
.main-panel {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
}
.main-panel {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
}
.side-panel {
  width: 340px;
  flex: 0 0 340px;
  overflow: auto;
  background: #f8fafc;
  border-right: 1px solid #dbe3ee;
}
.detail-panel {
  background: white;
  border: 0;
  border-top: 1px solid #dbe3ee;
  border-radius: 0;
  padding: 12px;
}
.panel-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: flex-start;
  margin-bottom: 14px;
}
.panel-head h2 {
  margin: 0;
  font-size: 13px;
}
.panel-head button {
  border: 1px solid #a7f3d0;
  background: #ecfdf5;
  color: #047857;
  border-radius: 6px;
  padding: 7px 9px;
  font-size: 12px;
  font-weight: 850;
  cursor: pointer;
}
.field-grid {
  display: grid;
  gap: 10px;
}
.wide {
  grid-column: 1 / -1;
}
.party-drawer {
  width: min(420px, 100vw);
  height: 100%;
  overflow: auto;
  padding: 18px;
  background: #f8fafc;
  box-shadow: -16px 0 32px rgba(15, 23, 42, 0.18);
}
.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  justify-content: flex-end;
  background: rgba(15, 23, 42, 0.35);
}
.drawer-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 18px;
}
.party-drawer h2 {
  margin: 0;
  font-size: 22px;
}
.drawer-close {
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  background: white;
  color: #475569;
  padding: 6px 8px;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}
.search-box {
  margin-bottom: 12px;
}
.search-input {
  width: 100%;
}
.party-list {
  display: grid;
  gap: 8px;
}
.party-option {
  width: 100%;
  display: grid;
  gap: 4px;
  text-align: left;
  border: 1px solid #dbe3ee;
  background: white;
  border-radius: 4px;
  padding: 10px;
  cursor: pointer;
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
  color: #64748b;
  font-size: 11px;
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
@media (max-width: 1100px) {
  .invoice-page {
    height: auto;
  }
  .workspace {
    flex-direction: column;
    overflow: visible;
  }
  .side-panel {
    width: 100%;
    flex-basis: auto;
    border-right: 0;
    border-bottom: 1px solid #dbe3ee;
  }
  .header-actions {
    justify-content: flex-start;
  }
}
</style>
