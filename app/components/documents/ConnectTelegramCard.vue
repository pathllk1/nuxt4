<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useAuth } from '../../composables/useAuth';

interface TelegramStatusResponse {
  success: boolean;
  configured: boolean;
  botUsername: string | null;
  connected: boolean;
  notificationsEnabled: boolean;
  linkedAt: string | null;
  firmNames: string[];
  lastCronRun?: {
    runDate: string;
    status: string;
    documentsScanned: number;
    usersNotified: number;
    usersFailed: number;
    errorMessage: string | null;
    ranAt: string;
  } | null;
}

const { apiFetch } = useAuth();

const status = ref<TelegramStatusResponse | null>(null);
const loadingStatus = ref(true);
const actionLoading = ref(false);
const waiting = ref(false);
const confirmingDisconnect = ref(false);
const errorMessage = ref('');
const fallbackUrl = ref('');

let pollTimer: ReturnType<typeof setInterval> | null = null;

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  waiting.value = false;
}

async function refreshStatus() {
  try {
    const res = await apiFetch<TelegramStatusResponse>('/api/telegram/status');
    status.value = res;
  } catch (err: any) {
    errorMessage.value = err?.data?.statusMessage || err?.message || 'Unable to load Telegram status.';
  } finally {
    loadingStatus.value = false;
  }
}

function startPolling() {
  stopPolling();
  const previousLinkedAt = status.value?.linkedAt ?? null;
  const stopAt = Date.now() + 10 * 60 * 1000;
  waiting.value = true;

  pollTimer = setInterval(async () => {
    await refreshStatus();
    const nextLinkedAt = status.value?.linkedAt ?? null;
    if (nextLinkedAt !== previousLinkedAt || Date.now() > stopAt) {
      stopPolling();
      if (nextLinkedAt !== previousLinkedAt) {
        fallbackUrl.value = '';
      }
    }
  }, 3000);
}

async function connectTelegram() {
  actionLoading.value = true;
  errorMessage.value = '';
  fallbackUrl.value = '';
  confirmingDisconnect.value = false;

  // Open blank tab synchronously inside user click so popup blockers allow it
  const popup = typeof window !== 'undefined' ? window.open('', '_blank') : null;

  try {
    const res = await apiFetch<{ success: boolean; url: string }>('/api/telegram/link', {
      method: 'POST',
    });

    fallbackUrl.value = res.url;
    if (popup) {
      popup.opener = null;
      popup.location.href = res.url;
    }
    startPolling();
  } catch (err: any) {
    popup?.close();
    errorMessage.value = err?.data?.statusMessage || err?.message || 'Failed to generate Telegram link.';
  } finally {
    actionLoading.value = false;
  }
}

async function setEnabled(enabled: boolean) {
  actionLoading.value = true;
  errorMessage.value = '';
  try {
    await apiFetch('/api/telegram/preferences', {
      method: 'POST',
      body: { enabled },
    });
    await refreshStatus();
  } catch (err: any) {
    errorMessage.value = err?.data?.statusMessage || err?.message || 'Could not update alert preferences.';
  } finally {
    actionLoading.value = false;
  }
}

async function disconnectTelegram() {
  actionLoading.value = true;
  errorMessage.value = '';
  try {
    await apiFetch('/api/telegram/unlink', { method: 'POST' });
    confirmingDisconnect.value = false;
    stopPolling();
    fallbackUrl.value = '';
    await refreshStatus();
  } catch (err: any) {
    errorMessage.value = err?.data?.statusMessage || err?.message || 'Could not disconnect Telegram.';
  } finally {
    actionLoading.value = false;
  }
}

onMounted(refreshStatus);
onBeforeUnmount(stopPolling);
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-start justify-between gap-3">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 border border-sky-100 dark:border-sky-900/50">
          <UIcon name="i-lucide-send" class="w-5 h-5" />
        </div>
        <div>
          <h3 class="text-sm font-bold text-gray-900 dark:text-gray-100">Telegram Document Expiry Alerts</h3>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            Receive daily alerts for all expired documents and documents expiring within 30 days, scoped to your authorized firms.
          </p>
        </div>
      </div>

      <UBadge
        v-if="!loadingStatus && status"
        :color="status.connected ? (status.notificationsEnabled ? 'success' : 'warning') : 'neutral'"
        variant="subtle"
        size="xs"
        class="font-bold uppercase shrink-0"
      >
        {{ status.connected ? (status.notificationsEnabled ? 'Active' : 'Paused') : 'Not Linked' }}
      </UBadge>
    </div>

    <div v-if="loadingStatus" class="p-4 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 text-xs text-gray-500">
      Loading Telegram connection status...
    </div>

    <template v-else-if="status">
      <div
        v-if="!status.configured"
        class="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 space-y-1"
      >
        <p class="font-bold">Bot credentials not configured yet</p>
        <p>
          Set <code>TELEGRAM_BOT_TOKEN</code> and <code>TELEGRAM_BOT_USERNAME</code> in <code>.env</code> (see
          <code>docs/TELEGRAM_NOTIFICATIONS_SETUP_GUIDE.md</code>) and restart the server.
        </p>
      </div>

      <!-- Connected state -->
      <div
        v-if="status.connected"
        class="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-3"
      >
        <div class="space-y-1 text-xs">
          <p class="font-semibold text-emerald-700 dark:text-emerald-300">
            Connected to Telegram{{ status.botUsername ? ` (@${status.botUsername})` : '' }}.
          </p>
          <p class="text-gray-600 dark:text-gray-300">
            Alerts enabled for:
            <span class="font-semibold text-gray-900 dark:text-gray-100">
              {{ status.firmNames.length > 0 ? status.firmNames.join(', ') : 'Assigned Firms' }}
            </span>
          </p>
          <p class="text-[11px]" :class="status.notificationsEnabled ? 'text-gray-500 dark:text-gray-400' : 'text-amber-600 dark:text-amber-400 font-semibold'">
            {{ status.notificationsEnabled ? 'Daily digest reminders are ON.' : 'Notifications are currently PAUSED.' }}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <UButton
            v-if="status.notificationsEnabled"
            size="xs"
            color="warning"
            variant="soft"
            icon="i-lucide-bell-off"
            :loading="actionLoading"
            class="cursor-pointer font-bold"
            @click="setEnabled(false)"
          >
            Pause Alerts
          </UButton>
          <UButton
            v-else
            size="xs"
            color="success"
            variant="soft"
            icon="i-lucide-bell-ring"
            :loading="actionLoading"
            class="cursor-pointer font-bold"
            @click="setEnabled(true)"
          >
            Resume Alerts
          </UButton>

          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-refresh-cw"
            :disabled="!status.configured"
            :loading="actionLoading"
            class="cursor-pointer font-bold"
            @click="connectTelegram"
          >
            Reconnect
          </UButton>

          <UButton
            v-if="!confirmingDisconnect"
            size="xs"
            color="error"
            variant="ghost"
            icon="i-lucide-unlink"
            :disabled="actionLoading"
            class="cursor-pointer font-bold"
            @click="confirmingDisconnect = true"
          >
            Disconnect
          </UButton>
        </div>

        <!-- Inline disconnect confirmation (avoids native window.confirm) -->
        <div
          v-if="confirmingDisconnect"
          class="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-gray-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
        >
          <span class="text-red-700 dark:text-red-300 font-semibold">
            Disconnect Telegram and stop receiving document alerts?
          </span>
          <div class="flex items-center gap-2 shrink-0">
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              class="cursor-pointer"
              @click="confirmingDisconnect = false"
            >
              Cancel
            </UButton>
            <UButton
              size="xs"
              color="error"
              variant="solid"
              :loading="actionLoading"
              class="cursor-pointer font-bold"
              @click="disconnectTelegram"
            >
              Confirm Disconnect
            </UButton>
          </div>
        </div>
      </div>

      <!-- Disconnected state -->
      <div
        v-else
        class="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/50 space-y-3"
      >
        <p class="text-xs text-gray-600 dark:text-gray-300">
          Link your private Telegram account with a one-time 10-minute security token. You will only receive alerts for firms where you hold a back-office role.
        </p>
        <UButton
          size="sm"
          color="primary"
          variant="solid"
          icon="i-lucide-send"
          :disabled="!status.configured"
          :loading="actionLoading"
          class="cursor-pointer font-bold"
          @click="connectTelegram"
        >
          {{ actionLoading ? 'Generating Secure Link...' : 'Connect Telegram' }}
        </UButton>
      </div>

      <div
        v-if="waiting"
        class="p-3 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/30 text-xs text-sky-800 dark:text-sky-200 space-y-1"
      >
        <p class="font-semibold">Waiting for you to tap <b>Start</b> in Telegram...</p>
        <p v-if="fallbackUrl">
          Popup blocked?
          <a
            :href="fallbackUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="underline font-bold text-sky-700 dark:text-sky-300"
          >
            Open Telegram manually
          </a>
        </p>
      </div>
    </template>

    <p v-if="errorMessage" class="text-xs text-red-600 dark:text-red-400 font-semibold">
      {{ errorMessage }}
    </p>

    <div
      v-if="status?.lastCronRun"
      class="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/40 text-[11px] text-gray-600 dark:text-gray-400 flex flex-wrap items-center justify-between gap-2"
    >
      <span>
        Last Cron Run:
        <span class="font-semibold text-gray-900 dark:text-gray-200">
          {{ new Date(status.lastCronRun.ranAt).toLocaleString() }}
        </span>
      </span>
      <span class="font-mono">
        status={{ status.lastCronRun.status }} · scanned={{ status.lastCronRun.documentsScanned }} · notified={{ status.lastCronRun.usersNotified }}
      </span>
    </div>
  </div>
</template>
