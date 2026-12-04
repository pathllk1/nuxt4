<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="isOpen"
        class="fixed inset-0 z-[100] flex justify-end bg-slate-950/60 backdrop-blur-sm"
        @click.self="closeDrawer"
      >
        <div
          ref="drawerRef"
          tabindex="-1"
          class="w-full max-w-6xl h-full bg-slate-50 dark:bg-zinc-900 border-l border-slate-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden outline-none animate-slide-left"
          role="dialog"
          aria-modal="true"
          aria-label="System Guidelines & Reference"
        >
          <!-- Top Accent Bar -->
          <div class="h-[3px] w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-500 shrink-0"></div>

          <!-- Header -->
          <header class="bg-white dark:bg-zinc-900 px-5 sm:px-8 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-4 shrink-0">
            <div class="flex items-center gap-3.5 min-w-0">
              <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-blue-600/20 shrink-0">
                <UIcon name="i-heroicons-book-open" class="w-5 h-5" />
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <h1 class="text-base sm:text-lg font-black uppercase tracking-tight text-slate-900 dark:text-white truncate">
                    System Guidelines &amp; Reference
                  </h1>
                  <span class="px-2 py-0.5 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-md font-mono text-[10px] font-bold">
                    Ctrl + ,
                  </span>
                </div>
                <p class="text-[11px] font-bold text-slate-400 dark:text-zinc-500 uppercase tracking-widest truncate">
                  Verified workflows, shortcuts &amp; compliance across {{ visibleItemsCount }} modules
                </p>
              </div>
            </div>

            <button
              type="button"
              @click="closeDrawer"
              class="px-3.5 py-2 bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 border border-slate-200/80 dark:border-zinc-700"
            >
              <span>Close</span>
              <kbd class="px-1.5 py-0.5 bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-600 rounded text-[9px] font-mono">ESC</kbd>
            </button>
          </header>

          <!-- Body with Responsive Layout -->
          <div class="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
            <!-- Navigation Menu: Horizontal bar on mobile (< md), Grouped Sidebar on desktop (>= md) -->
            <aside class="w-full md:w-72 bg-white dark:bg-zinc-900 border-b md:border-b-0 md:border-r border-slate-200 dark:border-zinc-800 p-3 md:p-4 shrink-0 overflow-x-auto md:overflow-y-auto custom-scrollbar flex md:flex-col gap-3">
              <!-- Sidebar Module Search (Desktop) -->
              <div class="hidden md:block relative shrink-0">
                <UIcon name="i-heroicons-magnifying-glass" class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  v-model="moduleSearch"
                  type="text"
                  placeholder="Find module guide..."
                  class="w-full pl-8 pr-7 py-2 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-zinc-200 placeholder:text-slate-400 outline-none focus:border-blue-500"
                />
                <button
                  v-if="moduleSearch"
                  type="button"
                  @click="moduleSearch = ''"
                  class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <!-- Grouped Module Buttons -->
              <div class="flex flex-row md:flex-col gap-3 md:gap-4 min-w-max md:min-w-0 flex-1">
                <div v-for="group in filteredMenuGroups" :key="group.title" class="flex flex-row md:flex-col gap-1.5">
                  <div class="hidden md:flex items-center justify-between px-2.5 pt-1">
                    <span class="text-[10px] font-black text-slate-400 dark:text-zinc-500 uppercase tracking-widest">
                      {{ group.title }}
                    </span>
                  </div>

                  <button
                    v-for="item in group.items"
                    :key="item.id"
                    type="button"
                    @click="selectTab(item.id)"
                    class="px-3 py-2 md:px-3 md:py-2.5 rounded-xl text-left transition-all shrink-0 cursor-pointer border"
                    :class="[
                      activeTab === item.id
                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-transparent shadow-md shadow-blue-500/20'
                        : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 bg-slate-50/80 dark:bg-zinc-800/50 md:bg-transparent border-slate-200/70 dark:border-zinc-800 md:border-transparent'
                    ]"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2.5 min-w-0">
                        <span
                          class="w-7 h-7 rounded-lg flex items-center justify-center text-sm shrink-0"
                          :class="activeTab === item.id ? 'bg-white/20' : 'bg-slate-100 dark:bg-zinc-800'"
                        >
                          {{ item.icon }}
                        </span>
                        <div class="min-w-0">
                          <div class="font-extrabold text-xs whitespace-nowrap truncate">{{ item.title }}</div>
                          <div
                            class="hidden md:block text-[10px] truncate mt-0.5"
                            :class="activeTab === item.id ? 'text-blue-100' : 'text-slate-400 dark:text-zinc-500'"
                          >
                            {{ item.subtitle }}
                          </div>
                        </div>
                      </div>
                      <span
                        v-if="item.badge"
                        class="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider hidden sm:inline-block shrink-0"
                        :class="activeTab === item.id ? 'bg-white/20 text-white' : 'bg-slate-200/80 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300'"
                      >
                        {{ item.badge }}
                      </span>
                    </div>
                  </button>
                </div>

                <div v-if="filteredMenuGroups.length === 0" class="hidden md:block py-6 text-center text-xs font-bold text-slate-400">
                  No matching module
                </div>
              </div>

              <!-- Global App Shortcuts Card (Desktop Sidebar Footer) -->
              <div class="hidden md:block rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-800 p-3.5 space-y-2 mt-auto shrink-0">
                <div class="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <UIcon name="i-heroicons-command-line" class="w-3.5 h-3.5 text-blue-600" />
                  <span>Global Shortcuts</span>
                </div>
                <div class="space-y-1.5 text-[11px]">
                  <div class="flex items-center justify-between text-slate-600 dark:text-zinc-300">
                    <span>Guidelines Drawer</span>
                    <kbd class="px-1.5 py-0.5 bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 rounded font-mono text-[9px] font-extrabold">Ctrl + ,</kbd>
                  </div>
                  <div class="flex items-center justify-between text-slate-600 dark:text-zinc-300">
                    <span>System Tools Suite</span>
                    <kbd class="px-1.5 py-0.5 bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 rounded font-mono text-[9px] font-extrabold">Ctrl + .</kbd>
                  </div>
                  <div class="flex items-center justify-between text-slate-600 dark:text-zinc-300">
                    <span>Close Active Modal</span>
                    <kbd class="px-1.5 py-0.5 bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 rounded font-mono text-[9px] font-extrabold">ESC</kbd>
                  </div>
                </div>
              </div>
            </aside>

            <!-- Right Content Area -->
            <main ref="contentScrollRef" class="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 custom-scrollbar bg-slate-50/70 dark:bg-zinc-950/50">
              <SalesGuideline v-if="activeTab === 'sales'" />
              <InventoryGuideline v-else-if="activeTab === 'inventory'" />
              <AccountingComplianceGuideline v-else-if="activeTab === 'accounting'" />
              <WorkTrackerGuideline v-else-if="activeTab === 'work-tracker'" />
              <DocumentsGuideline v-else-if="activeTab === 'documents'" />
              <WagesGuideline v-else-if="activeTab === 'wages'" />
              <LaborSystemGuideline v-else-if="activeTab === 'labor'" />
              <FieldOperationsGuideline v-else-if="activeTab === 'field'" />
              <WorkspaceToolsGuideline v-else-if="activeTab === 'workspace'" />
              <AdminControlGuideline v-else-if="activeTab === 'admin'" />
            </main>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { useAuth } from '@/composables/useAuth';
import { useKeyboardNavigation } from '@/composables/useKeyboardNavigation';
import SalesGuideline from './SalesGuideline.vue';
import InventoryGuideline from './InventoryGuideline.vue';
import AccountingComplianceGuideline from './AccountingComplianceGuideline.vue';
import WorkTrackerGuideline from './WorkTrackerGuideline.vue';
import DocumentsGuideline from './DocumentsGuideline.vue';
import WagesGuideline from './WagesGuideline.vue';
import LaborSystemGuideline from './LaborSystemGuideline.vue';
import FieldOperationsGuideline from './FieldOperationsGuideline.vue';
import WorkspaceToolsGuideline from './WorkspaceToolsGuideline.vue';
import AdminControlGuideline from './AdminControlGuideline.vue';

type GuidelineTab =
  | 'sales'
  | 'inventory'
  | 'accounting'
  | 'work-tracker'
  | 'documents'
  | 'wages'
  | 'labor'
  | 'field'
  | 'workspace'
  | 'admin';

interface MenuItem {
  id: GuidelineTab;
  title: string;
  subtitle: string;
  icon: string;
  badge: string;
  keywords: string;
}

interface MenuGroup {
  title: string;
  items: MenuItem[];
}

const route = useRoute();
const { user, isAuthenticated, isSupervisor, isSubcontractor } = useAuth();

const isOpen = ref(false);
const activeTab = ref<GuidelineTab>('sales');
const moduleSearch = ref('');
const drawerRef = ref<HTMLElement | null>(null);
const contentScrollRef = ref<HTMLElement | null>(null);
const { saveFocus, restoreFocus } = useKeyboardNavigation();

const isFieldRole = computed(() => {
  return isAuthenticated.value && (isSupervisor.value || isSubcontractor.value);
});

const allMenuGroups = computed<MenuGroup[]>(() => {
  if (isFieldRole.value) {
    return [
      {
        title: 'Site & Portal Guides',
        items: [
          {
            id: 'field',
            title: 'Field & Subcontractors',
            subtitle: 'Wallet, Slips & Approvals',
            icon: '⚖️',
            badge: 'Field',
            keywords: 'field supervisor subcontractor wallet expense slip claim imprest float'
          },
          {
            id: 'workspace',
            title: 'Chat, AI & Tools',
            subtitle: 'Comms & Ctrl+. Utilities',
            icon: '💬',
            badge: 'Suite',
            keywords: 'chat ai assistant tools calculator weather notepad'
          }
        ]
      }
    ];
  }

  const groups: MenuGroup[] = [
    {
      title: 'Billing & Inventory',
      items: [
        {
          id: 'sales',
          title: 'Sales & Billing',
          subtitle: 'Invoices, Cart & Shortcuts',
          icon: '🧾',
          badge: 'Core',
          keywords: 'sales invoice proforma delivery note credit return purchase cart shortcuts f2 f3 f4 f8'
        },
        {
          id: 'inventory',
          title: 'Stock & Batches',
          subtitle: 'Browser, Master & WAC',
          icon: '📦',
          badge: 'Items',
          keywords: 'inventory stock batch wac valuation adjustment gstr1 daybook'
        }
      ]
    },
    {
      title: 'Finance & Compliance',
      items: [
        {
          id: 'accounting',
          title: 'Ledger, GST & TDS',
          subtitle: 'Day Book, Banking & 26Q',
          icon: '💵',
          badge: 'Books',
          keywords: 'ledger daybook trial balance coa banking gst gstr1 gstr2a gstr3b tds 194c 26q'
        },
        {
          id: 'work-tracker',
          title: 'Work vs Payment',
          subtitle: 'Orders, Vaults & Budgets',
          icon: '📋',
          badge: 'Ops',
          keywords: 'work tracker contracts orders receipts payments retainers budgets vaults'
        },
        {
          id: 'documents',
          title: 'Documents Vault',
          subtitle: 'Expiries & Telegram Alerts',
          icon: '📄',
          badge: 'Vault',
          keywords: 'documents vault expiry portfolio telegram contracts'
        }
      ]
    },
    {
      title: 'Workforce & Field Ops',
      items: [
        {
          id: 'wages',
          title: 'Wages & Master Roll',
          subtitle: 'Payroll, PT, EPF & Audit',
          icon: '💰',
          badge: 'HR',
          keywords: 'wages payroll epf esic pt professional tax advances master roll audit icard'
        },
        {
          id: 'labor',
          title: 'Labor System',
          subtitle: 'Leader Batches & Periods',
          icon: '👷',
          badge: 'Site',
          keywords: 'labor leader period batch attendance matrix settle'
        },
        {
          id: 'field',
          title: 'Field & Subcontractors',
          subtitle: 'Imprest, Slips & TDS 194C',
          icon: '⚖️',
          badge: 'Field',
          keywords: 'field supervisor imprest approvals maker checker subcontractor float'
        }
      ]
    },
    {
      title: 'Workspace & System',
      items: [
        {
          id: 'workspace',
          title: 'Mail, Chat, AI & Tools',
          subtitle: 'Comms & Ctrl+. Launcher',
          icon: '✨',
          badge: 'Suite',
          keywords: 'mail outlook vault chat ai assistant global tools calculator notepad forex'
        }
      ]
    }
  ];

  if (user.value?.role === 'superadmin') {
    groups[groups.length - 1]!.items.push({
      id: 'admin',
      title: 'SuperAdmin Control',
      subtitle: 'Firms, RBAC & DB Consoles',
      icon: '👑',
      badge: 'Admin',
      keywords: 'superadmin firms users roles rbac logs metrics postgres mongodb'
    });
  }

  return groups;
});

const filteredMenuGroups = computed(() => {
  const q = moduleSearch.value.trim().toLowerCase();
  if (!q) return allMenuGroups.value;
  return allMenuGroups.value
    .map((group) => ({
      title: group.title,
      items: group.items.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.keywords.toLowerCase().includes(q)
      )
    }))
    .filter((group) => group.items.length > 0);
});

const visibleItemsCount = computed(() => {
  return allMenuGroups.value.reduce((sum, g) => sum + g.items.length, 0);
});

function resolveContextualTab(path: string): GuidelineTab {
  if (isFieldRole.value) {
    if (path.startsWith('/chat') || path.startsWith('/ai-chat')) return 'workspace';
    return 'field';
  }
  if (path.startsWith('/inventory')) return 'inventory';
  if (path.startsWith('/wages') || path.startsWith('/master-roll')) return 'wages';
  if (path.startsWith('/labor')) return 'labor';
  if (path.startsWith('/accounting/work-tracker')) return 'work-tracker';
  if (
    path.startsWith('/accounting/imprest-approvals') ||
    path.startsWith('/accounting/subcontractor-monitoring') ||
    path.startsWith('/field') ||
    path.startsWith('/subcontractor')
  ) {
    return 'field';
  }
  if (
    path.startsWith('/accounting/sales') ||
    path.startsWith('/accounting/purchases') ||
    path.startsWith('/accounting/bills')
  ) {
    return 'sales';
  }
  if (path.startsWith('/accounting')) return 'accounting';
  if (path.startsWith('/documents')) return 'documents';
  if (path.startsWith('/mail') || path.startsWith('/chat') || path.startsWith('/ai-chat')) return 'workspace';
  if (path.startsWith('/superadmin') && user.value?.role === 'superadmin') return 'admin';
  return 'sales';
}

function selectTab(tabId: GuidelineTab) {
  activeTab.value = tabId;
  nextTick(() => {
    if (contentScrollRef.value) {
      contentScrollRef.value.scrollTop = 0;
    }
  });
}

function toggleDrawer() {
  if (isOpen.value) {
    closeDrawer();
  } else {
    openDrawer();
  }
}

function openDrawer() {
  saveFocus();
  moduleSearch.value = '';
  activeTab.value = resolveContextualTab(route.path);
  isOpen.value = true;
  nextTick(() => {
    drawerRef.value?.focus();
    if (contentScrollRef.value) {
      contentScrollRef.value.scrollTop = 0;
    }
  });
}

function closeDrawer() {
  if (!isOpen.value) return;
  isOpen.value = false;
  restoreFocus();
}

function handleGlobalShortcut(e: KeyboardEvent) {
  // Shortcut: Ctrl + , (Control + Comma)
  if ((e.ctrlKey || e.metaKey) && e.key === ',') {
    e.preventDefault();
    e.stopPropagation();
    toggleDrawer();
    return;
  }

  // Close drawer cleanly on ESC regardless of where focus currently rests
  if (isOpen.value && e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeDrawer();
  }
}

onMounted(() => {
  if (import.meta.client) {
    window.addEventListener('keydown', handleGlobalShortcut, true);
  }
});

onUnmounted(() => {
  if (import.meta.client) {
    window.removeEventListener('keydown', handleGlobalShortcut, true);
  }
});
</script>

<style scoped>
.animate-slide-left {
  animation: slideLeft 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
@keyframes slideLeft {
  from { transform: translateX(100%); }
  to { transform: translateX(0); }
}
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: #cbd5e1;
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: #94a3b8;
}
</style>
