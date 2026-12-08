<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useAuth } from '../../composables/useAuth'
import { downloadSuperAdminExport } from '../../utils/admin-export'
import { useConfirm } from '../../composables/useConfirm'

const emit = defineEmits<{
  (e: 'open-user-modal', user?: any): void
  (e: 'update-stats', counts: { total: number; pending: number; locked: number }): void
}>()

const { user: currentUser, apiFetch } = useAuth()
const toast = useToast()
const { confirm } = useConfirm()

const users = ref<any[]>([])
const usersLoading = ref(false)
const userSearch = ref('')
const userRoleFilter = ref('all')
const userStatusFilter = ref('all')

// Sessions modal
const isSessionsModalOpen = ref(false)
const sessionsLoading = ref(false)
const sessionsUser = ref<any>(null)
const activeSessions = ref<any[]>([])

const fetchUsers = async () => {
  usersLoading.value = true
  try {
    const res: any = await apiFetch('/api/admin/users')
    if (res.success) {
      users.value = res.data || []
      emit('update-stats', {
        total: users.value.length,
        pending: users.value.filter((u) => u.status === 'pending').length,
        locked: users.value.filter((u) => u.isAccountLocked).length,
      })
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    usersLoading.value = false
  }
}

const approveUser = async (usr: any) => {
  try {
    const res: any = await apiFetch(`/api/admin/users/${usr._id || usr.id}`, {
      method: 'PUT',
      body: { status: 'active' },
    })
    if (res.success) {
      toast.add({ title: 'Approved', description: `${usr.email} is now active`, color: 'success' })
      fetchUsers()
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

const unlockUser = async (usr: any) => {
  try {
    const res: any = await apiFetch(`/api/admin/users/${usr._id || usr.id}/unlock`, { method: 'POST' })
    if (res.success) {
      toast.add({ title: 'Unlocked', description: res.message, color: 'success' })
      fetchUsers()
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

const openSessionsModal = async (usr: any) => {
  sessionsUser.value = usr
  activeSessions.value = []
  isSessionsModalOpen.value = true
  sessionsLoading.value = true
  try {
    const res: any = await apiFetch(`/api/admin/users/${usr._id || usr.id}/sessions`)
    if (res.success) {
      activeSessions.value = res.sessions || []
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    sessionsLoading.value = false
  }
}

const forceRevokeSessions = async (usr: any) => {
  const ok = await confirm({
    title: 'Force Logout All Sessions',
    message: `Revoke all active JWT sessions for ${usr.email}? They will be forced to log in again.`,
    variant: 'danger',
    confirmLabel: 'Revoke Sessions',
  })
  if (!ok) return

  try {
    const res: any = await apiFetch(`/api/admin/users/${usr._id || usr.id}/revoke-sessions`, { method: 'POST' })
    if (res.success) {
      toast.add({ title: 'Sessions Revoked', description: res.message, color: 'success' })
      activeSessions.value = []
      fetchUsers()
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

const deleteUser = async (userId: string) => {
  const confirmed = await confirm({
    title: 'Delete User',
    message: 'Are you sure you want to permanently delete this user?',
    variant: 'danger',
    confirmLabel: 'Delete User',
  })
  if (!confirmed) return
  try {
    const res: any = await apiFetch(`/api/admin/users/${userId}`, { method: 'DELETE' })
    if (res.success) {
      toast.add({ title: 'Success', description: 'User deleted', color: 'success' })
      fetchUsers()
    }
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

const filteredUsers = computed(() => {
  return users.value.filter((u: any) => {
    const q = userSearch.value.toLowerCase()
    const matchesSearch =
      !q || u.name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q)
    const matchesRole = userRoleFilter.value === 'all' || u.role === userRoleFilter.value
    const matchesStatus =
      userStatusFilter.value === 'all' ||
      (userStatusFilter.value === 'locked' ? u.isAccountLocked : u.status === userStatusFilter.value)
    return matchesSearch && matchesRole && matchesStatus
  })
})

const userColumns = [
  { accessorKey: 'name', header: 'Name & Email' },
  { accessorKey: 'role', header: 'Role' },
  { accessorKey: 'status', header: 'Status & Lock' },
  { accessorKey: 'sessions', header: 'Sessions / Last Login' },
  { accessorKey: 'firms', header: 'Firm Assignments' },
  { id: 'actions', header: 'Actions' },
]

const formatDate = (d: string | null) => {
  if (!d) return 'Never'
  try { return new Date(d).toLocaleString('en-IN') } catch { return d }
}

onMounted(() => {
  fetchUsers()
})

const exportingUsers = ref(false)
const exportUsers = async (format: 'excel' | 'csv') => {
  exportingUsers.value = true
  try {
    await downloadSuperAdminExport({
      apiFetch,
      toast,
      url: '/api/admin/export/users',
      query: {
        format,
        role: userRoleFilter.value,
        status: userStatusFilter.value,
        search: userSearch.value,
      },
      filename: `superadmin_users_${new Date().toISOString().slice(0, 10)}.${format === 'excel' ? 'xlsx' : 'csv'}`,
    })
  } finally {
    exportingUsers.value = false
  }
}

defineExpose({ fetchUsers })
</script>

<template>
  <div class="space-y-4">
    <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
      <template #header>
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2.5 flex-1">
            <UInput v-model="userSearch" placeholder="Search name or email..." icon="i-heroicons-magnifying-glass" size="xs" class="w-56" />
            <USelect v-model="userRoleFilter" :items="[{ label: 'All Roles', value: 'all' }, { label: 'Superadmin', value: 'superadmin' }, { label: 'Standard', value: 'standard' }]" size="xs" class="w-32" />
            <USelect v-model="userStatusFilter" :items="[{ label: 'All Statuses', value: 'all' }, { label: 'Active', value: 'active' }, { label: 'Pending', value: 'pending' }, { label: 'Suspended', value: 'suspended' }, { label: 'Locked Only', value: 'locked' }]" size="xs" class="w-36" />
          </div>
          <div class="flex items-center gap-2">
            <UButton icon="i-heroicons-table-cells" label="Export Excel" color="success" variant="soft" size="xs" :loading="exportingUsers" @click="exportUsers('excel')" />
            <UButton icon="i-heroicons-arrow-down-tray" label="CSV" color="neutral" variant="outline" size="xs" :loading="exportingUsers" @click="exportUsers('csv')" />
            <UButton icon="i-heroicons-user-plus" label="Create User" color="primary" size="xs" class="font-bold" @click="emit('open-user-modal')" />
          </div>
        </div>
      </template>

      <UTable :data="filteredUsers" :columns="userColumns" :loading="usersLoading">
        <template #name-cell="{ row }">
          <div>
            <p class="font-bold text-xs text-slate-800 dark:text-slate-100">{{ row.original.name }}</p>
            <p class="text-[11px] font-mono text-slate-500">{{ row.original.email }}</p>
          </div>
        </template>
        <template #role-cell="{ row }">
          <UBadge :color="row.original.role === 'superadmin' ? 'primary' : 'neutral'" variant="subtle" size="xs" class="uppercase font-black">
            {{ row.original.role }}
          </UBadge>
        </template>
        <template #status-cell="{ row }">
          <div class="flex items-center gap-1 flex-wrap">
            <UBadge :color="row.original.status === 'active' ? 'success' : row.original.status === 'pending' ? 'warning' : 'error'" variant="subtle" size="xs" class="uppercase font-bold">
              {{ row.original.status }}
            </UBadge>
            <UBadge v-if="row.original.isAccountLocked" color="error" variant="solid" size="xs" class="uppercase font-bold">
              Locked ({{ row.original.failedLoginAttempts }})
            </UBadge>
          </div>
        </template>
        <template #sessions-cell="{ row }">
          <div class="text-[11px]">
            <button
              @click="openSessionsModal(row.original)"
              class="font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              {{ row.original.activeSessionsCount || 0 }} active session{{ row.original.activeSessionsCount === 1 ? '' : 's' }}
            </button>
            <div class="text-[10px] text-slate-400">Last: {{ formatDate(row.original.lastLogin) }}</div>
          </div>
        </template>
        <template #firms-cell="{ row }">
          <div class="flex flex-wrap gap-1">
            <UBadge v-for="(f, idx) in row.original.firms" :key="idx" variant="outline" color="neutral" size="xs">
              {{ f.firmName }}: <strong class="text-indigo-600">{{ f.grade }}</strong>
            </UBadge>
          </div>
        </template>
        <template #actions-cell="{ row }">
          <div class="flex items-center gap-1">
            <UButton
              v-if="row.original.status === 'pending'"
              size="xs"
              variant="soft"
              color="success"
              icon="i-heroicons-check"
              title="Approve Pending User"
              @click="approveUser(row.original)"
            />
            <UButton
              v-if="row.original.isAccountLocked"
              size="xs"
              variant="soft"
              color="warning"
              icon="i-heroicons-lock-open"
              title="Unlock Account"
              @click="unlockUser(row.original)"
            />
            <UButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-computer-desktop" title="Inspect Active Sessions" @click="openSessionsModal(row.original)" />
            <UButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-pencil-square" title="Edit User" @click="emit('open-user-modal', row.original)" />
            <UButton v-if="row.original._id !== currentUser?.id" size="xs" variant="ghost" color="error" icon="i-heroicons-trash" title="Delete User" @click="deleteUser(row.original._id || row.original.id)" />
          </div>
        </template>
      </UTable>
    </UCard>

    <!-- User Active Sessions Modal -->
    <UModal v-model:open="isSessionsModalOpen" :ui="{ content: 'sm:max-w-2xl bg-white dark:bg-slate-900 rounded-xl' }">
      <template #content>
        <div class="p-5 space-y-4">
          <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 class="text-sm font-black text-slate-900 dark:text-slate-100">Active Sessions: {{ sessionsUser?.name }}</h3>
              <p class="text-[11px] font-mono text-slate-400">{{ sessionsUser?.email }}</p>
            </div>
            <div class="flex items-center gap-2">
              <UButton
                v-if="activeSessions.length > 0"
                size="xs"
                color="error"
                variant="soft"
                icon="i-heroicons-shield-exclamation"
                label="Force Logout All"
                @click="forceRevokeSessions(sessionsUser)"
              />
              <UButton size="xs" color="neutral" variant="ghost" icon="i-heroicons-x-mark" @click="isSessionsModalOpen = false" />
            </div>
          </div>

          <div v-if="sessionsLoading" class="py-8 text-center text-xs text-slate-400">Loading active sessions...</div>
          <div v-else-if="activeSessions.length === 0" class="py-8 text-center text-xs text-slate-400">No active sessions found for this user.</div>
          <div v-else class="space-y-2 max-h-80 overflow-y-auto">
            <div
              v-for="s in activeSessions"
              :key="s.id"
              class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700 text-xs flex items-center justify-between gap-3"
            >
              <div class="min-w-0">
                <div class="font-bold text-slate-800 dark:text-slate-100">
                  {{ s.deviceInfo?.browser || 'Browser' }} on {{ s.deviceInfo?.os || 'OS' }} ({{ s.deviceInfo?.device || 'desktop' }})
                </div>
                <div class="text-[11px] font-mono text-slate-500">
                  IP: {{ s.ipAddress }}
                  <span v-if="s.location?.city && s.location.city !== 'Unknown'"> • {{ s.location.city }}, {{ s.location.country }}</span>
                </div>
              </div>
              <div class="text-right text-[10px] text-slate-400 shrink-0">
                <div>Last active: {{ formatDate(s.lastActivity) }}</div>
                <div>Expires: {{ formatDate(s.expiresAt) }}</div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
