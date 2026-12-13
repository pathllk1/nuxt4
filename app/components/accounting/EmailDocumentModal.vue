<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      v-show="!showAccountModal"
      class="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-xs"
      @click.self="closeModal"
    >
      <div
        class="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        role="dialog"
        aria-modal="true"
      >
        <!-- Header -->
        <header class="px-5 py-4 bg-gradient-to-r from-slate-50 via-indigo-50/75 to-sky-50/80 border-b border-indigo-100 flex items-center justify-between gap-3 shrink-0">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 border border-indigo-200/80 flex items-center justify-center shrink-0">
              <UIcon name="i-heroicons-envelope" class="w-5 h-5" />
            </div>
            <div class="min-w-0">
              <h3 class="text-sm font-black uppercase tracking-wider text-slate-900 truncate">{{ title }}</h3>
              <p v-if="subtitle" class="text-[11px] font-semibold text-slate-600 truncate mt-0.5">{{ subtitle }}</p>
            </div>
          </div>
          <button
            type="button"
            @click="closeModal"
            class="w-8 h-8 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <UIcon name="i-heroicons-x-mark" class="w-4 h-4" />
          </button>
        </header>

        <!-- Body -->
        <div class="p-5 overflow-y-auto space-y-4 text-xs">
          <!-- Loading accounts -->
          <div v-if="initializing" class="py-8 flex flex-col items-center justify-center gap-2 text-slate-500">
            <UIcon name="i-heroicons-arrow-path" class="w-6 h-6 animate-spin text-indigo-600" />
            <span class="font-bold uppercase tracking-wider text-[10px]">Checking connected mail account...</span>
          </div>

          <template v-else>
            <!-- No Mail Account Configured -->
            <div
              v-if="accounts.length === 0"
              class="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2.5"
            >
              <div class="flex items-start gap-2.5">
                <UIcon name="i-heroicons-exclamation-triangle" class="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p class="font-black text-amber-900 dark:text-amber-200">No Email Account Connected</p>
                  <p class="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                    Connect your business Gmail, Zoho, Outlook, or custom SMTP account once to email PDFs directly from here.
                  </p>
                </div>
              </div>
              <div class="flex justify-end">
                <UButton
                  size="xs"
                  color="warning"
                  icon="i-heroicons-plus-circle"
                  label="Connect Email Account"
                  class="font-bold cursor-pointer"
                  @click="showAccountModal = true"
                />
              </div>
            </div>

            <!-- Vault Locked / Needs Custom PIN -->
            <div
              v-else-if="!credentialsReady"
              class="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <UIcon name="i-heroicons-lock-closed" class="w-4 h-4 text-indigo-600 shrink-0" />
                  <span class="font-black text-indigo-950 dark:text-indigo-200">Unlock Mail Vault to Send</span>
                </div>
                <span class="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">Default PIN: 1234</span>
              </div>
              <div class="flex items-center gap-2">
                <input
                  v-model="vaultPinInput"
                  type="password"
                  maxlength="12"
                  placeholder="Enter Vault PIN"
                  class="flex-1 px-3 py-1.5 bg-white dark:bg-zinc-800 border border-indigo-200 dark:border-indigo-700 rounded-lg font-mono font-bold text-xs outline-none focus:border-indigo-500"
                  @keydown.enter.prevent="unlockWithPin"
                />
                <UButton
                  size="xs"
                  color="primary"
                  label="Unlock"
                  :loading="unlockingVault"
                  class="font-bold cursor-pointer"
                  @click="unlockWithPin"
                />
              </div>
              <p v-if="!selectedAccount?.encryptedVaultBlob" class="text-[10px] text-rose-600 dark:text-rose-400 font-bold">
                Stored vault cipher missing on this browser. Please reconnect your mailbox.
              </p>
            </div>

            <!-- Sender Account Selector -->
            <div v-if="accounts.length > 0" class="space-y-1">
              <div class="flex items-center justify-between">
                <label class="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400">From</label>
                <button
                  type="button"
                  @click="showAccountModal = true"
                  class="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Manage Accounts
                </button>
              </div>
              <select
                v-model="selectedAccountId"
                @change="refreshCredentialState"
                class="w-full px-3 py-2 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl font-bold text-xs text-slate-800 dark:text-zinc-200 outline-none focus:border-indigo-500"
              >
                <option v-for="acc in accounts" :key="acc.id" :value="acc.id">
                  {{ acc.displayName ? `${acc.displayName} (${acc.emailAddress})` : acc.emailAddress }}
                </option>
              </select>
            </div>

            <!-- Recipient To -->
            <div class="space-y-1">
              <div class="flex items-center justify-between">
                <label class="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400">To *</label>
                <button
                  type="button"
                  @click="showCc = !showCc"
                  class="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  {{ showCc ? 'Hide CC' : '+ Add CC' }}
                </button>
              </div>
              <input
                v-model="toInput"
                type="text"
                :readonly="lockRecipient"
                placeholder="recipient@company.com (comma-separated for multiple)"
                class="w-full px-3 py-2 border border-slate-200 dark:border-zinc-700 rounded-xl font-bold text-xs outline-none focus:border-indigo-500"
                :class="lockRecipient ? 'bg-slate-100 dark:bg-zinc-800/70 text-slate-700 dark:text-zinc-300' : 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white'"
              />
              <!-- Optional Contact Quick-Picks (for CA / GST / Financial Reports) -->
              <div v-if="allowContactSuggestions && contactSuggestions.length > 0" class="flex flex-wrap gap-1 pt-1">
                <span class="text-[10px] font-bold text-slate-400 mr-1 self-center">Saved contacts:</span>
                <button
                  v-for="contact in contactSuggestions.slice(0, 6)"
                  :key="contact.email || contact.id"
                  type="button"
                  @click="appendRecipientEmail(contact.email || contact.address)"
                  class="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-zinc-300 text-[10px] font-bold border border-slate-200 dark:border-zinc-700 cursor-pointer"
                >
                  + {{ contact.name || contact.email }}
                </button>
              </div>
            </div>

            <!-- Optional CC -->
            <div v-if="showCc" class="space-y-1">
              <label class="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400">CC</label>
              <input
                v-model="ccInput"
                type="text"
                placeholder="accounts@company.com, manager@company.com"
                class="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl font-bold text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-500"
              />
            </div>

            <!-- Subject -->
            <div class="space-y-1">
              <label class="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400">Subject *</label>
              <input
                v-model="subject"
                type="text"
                placeholder="Document Subject"
                class="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl font-bold text-xs text-slate-900 dark:text-white outline-none focus:border-indigo-500"
              />
            </div>

            <!-- Message Body -->
            <div class="space-y-1">
              <label class="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400">Message</label>
              <textarea
                v-model="message"
                rows="4"
                placeholder="Enter a brief note for the recipient..."
                class="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl text-xs text-slate-800 dark:text-zinc-200 outline-none focus:border-indigo-500 resize-y"
              ></textarea>
            </div>

            <!-- Attachment Preview Badge -->
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <div class="w-7 h-7 rounded-lg bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <UIcon name="i-heroicons-document-text" class="w-4 h-4" />
                </div>
                <div class="min-w-0">
                  <p class="font-bold text-slate-800 dark:text-zinc-200 truncate">{{ attachmentName }}</p>
                  <p class="text-[10px] text-slate-500 dark:text-zinc-400">PDF will be generated and attached automatically</p>
                </div>
              </div>
              <UBadge size="xs" color="info" variant="subtle" class="font-bold shrink-0">PDF</UBadge>
            </div>

            <div
              v-if="errorMsg"
              class="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold text-[11px]"
            >
              {{ errorMsg }}
            </div>
          </template>
        </div>

        <!-- Footer -->
        <footer class="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            @click="closeModal"
            :disabled="sending"
            class="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            @click="submitSend"
            :disabled="sending || initializing || accounts.length === 0 || !credentialsReady || parsedToEmails.length === 0 || !subject.trim()"
            class="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <UIcon v-if="sending" name="i-heroicons-arrow-path" class="w-4 h-4 animate-spin" />
            <UIcon v-else name="i-heroicons-paper-airplane" class="w-4 h-4" />
            <span>{{ sending ? 'Sending...' : 'Send Email' }}</span>
          </button>
        </footer>
      </div>
    </div>
  </Teleport>

  <MailAccountModal
    v-if="showAccountModal"
    :open="showAccountModal"
    @update:open="showAccountModal = $event"
    @success="onAccountConfigured"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useMail } from '@/composables/useMail';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '#imports';
import { isValidEmail, normalizeEmail, parseValidEmailList } from '~~/shared/utils/email-validation';
import MailAccountModal from '@/components/mail/MailAccountModal.vue';

export interface EmailDocumentSendContext {
  smtp: {
    accountId: string;
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    username: string;
    password: string;
    displayName: string;
    from: string;
  };
  to: string[];
  cc: string[];
  subject: string;
  message: string;
}

const props = withDefaults(defineProps<{
  modelValue: boolean;
  title: string;
  subtitle?: string;
  attachmentName: string;
  defaultTo?: string;
  lockRecipient?: boolean;
  defaultSubject: string;
  defaultMessage: string;
  allowContactSuggestions?: boolean;
  sendHandler: (ctx: EmailDocumentSendContext) => Promise<any>;
}>(), {
  subtitle: '',
  defaultTo: '',
  lockRecipient: false,
  allowContactSuggestions: false,
});

const emit = defineEmits<{
  (e: 'update:modelValue', val: boolean): void;
  (e: 'sent', res: any): void;
}>();

const toast = useToast();
const { apiFetch } = useAuth();
const {
  accounts,
  activeAccount,
  fetchAccounts,
  getEphemeralSmtpPayload,
  unlockVault,
} = useMail();

const initializing = ref(false);
const sending = ref(false);
const unlockingVault = ref(false);
const showAccountModal = ref(false);
const showCc = ref(false);
const errorMsg = ref('');

const selectedAccountId = ref('');
const credentialsReady = ref(false);
const vaultPinInput = ref('');
const toInput = ref('');
const ccInput = ref('');
const subject = ref('');
const message = ref('');
const contactSuggestions = ref<Array<{ id?: string; name?: string; email?: string; address?: string }>>([]);

const selectedAccount = computed(() => {
  return accounts.value.find(a => a.id === selectedAccountId.value) || activeAccount.value || accounts.value[0] || null;
});

const parsedToEmails = computed(() => parseValidEmailList(toInput.value));

async function refreshCredentialState() {
  errorMsg.value = '';
  if (!selectedAccount.value) {
    credentialsReady.value = false;
    return;
  }
  const smtp = await getEphemeralSmtpPayload(selectedAccount.value);
  credentialsReady.value = Boolean(smtp);
}

async function initModal() {
  initializing.value = true;
  errorMsg.value = '';
  toInput.value = props.defaultTo || '';
  ccInput.value = '';
  showCc.value = false;
  subject.value = props.defaultSubject || '';
  message.value = props.defaultMessage || '';
  vaultPinInput.value = '';

  try {
    await fetchAccounts();
    selectedAccountId.value = activeAccount.value?.id || accounts.value[0]?.id || '';
    await refreshCredentialState();

    if (props.allowContactSuggestions && contactSuggestions.value.length === 0) {
      const res: any = await apiFetch('/api/mail/contacts').catch(() => null);
      if (res?.success && Array.isArray(res.data)) {
        contactSuggestions.value = res.data.filter((c: any) => isValidEmail(c?.email || c?.address));
      }
    }
  } finally {
    initializing.value = false;
  }
}

watch(() => props.modelValue, (open) => {
  if (open) {
    initModal();
  }
});

async function unlockWithPin() {
  if (!vaultPinInput.value) return;
  unlockingVault.value = true;
  errorMsg.value = '';
  try {
    const ok = await unlockVault(vaultPinInput.value, undefined, selectedAccount.value?.encryptedVaultBlob);
    if (!ok) {
      errorMsg.value = 'Incorrect Mail Vault PIN. Default PIN is 1234.';
      return;
    }
    vaultPinInput.value = '';
    await refreshCredentialState();
  } finally {
    unlockingVault.value = false;
  }
}

async function onAccountConfigured() {
  showAccountModal.value = false;
  await fetchAccounts();
  selectedAccountId.value = activeAccount.value?.id || accounts.value[0]?.id || '';
  await refreshCredentialState();
}

function appendRecipientEmail(rawEmail?: string) {
  const normalized = normalizeEmail(rawEmail);
  if (!normalized || !isValidEmail(normalized)) return;
  const existing = parseValidEmailList(toInput.value);
  if (!existing.includes(normalized)) {
    toInput.value = [...existing, normalized].join(', ');
  }
}

function closeModal() {
  if (sending.value) return;
  emit('update:modelValue', false);
}

async function submitSend() {
  errorMsg.value = '';
  const to = parseValidEmailList(toInput.value);
  if (to.length === 0) {
    errorMsg.value = 'Please enter at least one valid recipient email address.';
    return;
  }

  const rawCcTokens = ccInput.value
    .split(/[;,]/)
    .map(s => s.trim())
    .filter(Boolean);
  for (const token of rawCcTokens) {
    if (!isValidEmail(token)) {
      errorMsg.value = `Invalid CC email address: ${token}`;
      return;
    }
  }
  const cc = parseValidEmailList(ccInput.value);

  const smtp = await getEphemeralSmtpPayload(selectedAccount.value);
  if (!smtp) {
    credentialsReady.value = false;
    errorMsg.value = 'Mail vault is locked. Please unlock with your Vault PIN.';
    return;
  }

  sending.value = true;
  try {
    const res = await props.sendHandler({
      smtp,
      to,
      cc,
      subject: subject.value.trim(),
      message: message.value.trim(),
    });
    toast.add({
      title: 'Email Sent',
      description: `Delivered ${props.attachmentName} to ${to.join(', ')}`,
      color: 'success',
    });
    emit('sent', res);
    emit('update:modelValue', false);
  } catch (err: any) {
    errorMsg.value = err?.data?.statusMessage || err?.statusMessage || err?.message || 'Failed to send email.';
  } finally {
    sending.value = false;
  }
}
</script>
