<script setup lang="ts">
import { ref } from 'vue';
import { useChat } from '../../composables/useChat';
import { useConfirm } from '../../composables/useConfirm';
import ContactList from '../../components/chat/ContactList.vue';
import ChatWindow from '../../components/chat/ChatWindow.vue';
import ForwardModal from '../../components/chat/ForwardModal.vue';
import type { ChatMessage, ChatContact } from '../../types/chat';

useHead({
  title: 'Enterprise 1-on-1 Chat',
  meta: [
    { name: 'description', content: 'Real-time multi-firm 1-on-1 chat and team collaboration' }
  ]
});

const {
  contacts,
  activeContact,
  messages,
  loadingContacts,
  sending,
  loadingHistory,
  hasMoreHistory,
  replyingTo,
  forwardingMessage,
  currentUserId,
  selectContact,
  sendMessage,
  uploadAttachment,
  deleteMessage,
  toggleReaction,
  forwardMessage,
  loadOlderMessages
} = useChat();

const isForwardModalOpen = ref(false);
const forwardLoading = ref(false);
const toast = useToast();
const { confirm } = useConfirm();

const handleSelectContact = (contact: ChatContact) => {
  selectContact(contact);
};

const handleBackToContacts = () => {
  activeContact.value = null;
};

const handleReply = (message: ChatMessage) => {
  replyingTo.value = message;
};

const handleCancelReply = () => {
  replyingTo.value = null;
};

const handleOpenForward = (message: ChatMessage) => {
  forwardingMessage.value = message;
  isForwardModalOpen.value = true;
};

const handleOpenDelete = async (message: ChatMessage) => {
  await confirm({
    title: 'Delete Message',
    message: 'Are you sure you want to delete this message? This action will delete it for everyone.',
    previewText: message.content,
    variant: 'danger',
    confirmLabel: 'Delete for Everyone',
    icon: 'i-lucide-trash-2',
    onConfirm: async () => {
      const success = await deleteMessage(message);
      if (success) {
        toast.add({
          title: 'Message Deleted',
          description: 'The message has been deleted for everyone',
          color: 'success'
        });
      }
    },
  });
};

const handleConfirmForward = async (targetUserIds: string[]) => {
  forwardLoading.value = true;
  try {
    const success = await forwardMessage(targetUserIds);
    if (success) {
      toast.add({
        title: 'Message Forwarded',
        description: `Successfully forwarded to ${targetUserIds.length} contact${targetUserIds.length > 1 ? 's' : ''}`,
        color: 'success'
      });
      isForwardModalOpen.value = false;
    }
  } catch (err: any) {
    toast.add({
      title: 'Forward Failed',
      description: err.message || 'Could not forward message',
      color: 'error'
    });
  } finally {
    forwardLoading.value = false;
  }
};
</script>

<template>
  <div class="chat-page-container -mb-8 w-full flex overflow-hidden bg-white dark:bg-gray-900">
    <!-- Left Contacts Sidebar (Full height, full width on mobile, w-80/w-96 on desktop) -->
    <div 
      class="h-full w-full md:w-80 lg:w-96 shrink-0 transition-all flex flex-col min-h-0"
      :class="activeContact ? 'hidden md:flex' : 'flex'"
    >
      <ContactList
        :contacts="contacts"
        :active-contact-id="activeContact?.id"
        :loading="loadingContacts"
        @select="handleSelectContact"
      />
    </div>

    <!-- Right Conversation Pane (Full remaining width & height) -->
    <div 
      class="h-full flex-1 min-w-0 min-h-0 transition-all flex flex-col"
      :class="!activeContact ? 'hidden md:flex' : 'flex'"
    >
      <ChatWindow
        :active-contact="activeContact"
        :messages="messages"
        :current-user-id="currentUserId || ''"
        :loading-history="loadingHistory"
        :has-more-history="hasMoreHistory"
        :sending="sending"
        :replying-to="replyingTo"
        :upload-attachment="uploadAttachment"
        @send="(content, attachments) => sendMessage(content, attachments)"
        @reply="handleReply"
        @cancel-reply="handleCancelReply"
        @forward="handleOpenForward"
        @delete="handleOpenDelete"
        @react="(msg, emoji) => toggleReaction(msg, emoji)"
        @load-older="loadOlderMessages"
        @back="handleBackToContacts"
      />
    </div>

    <!-- Forward Dialog Modal -->
    <ForwardModal
      v-model:open="isForwardModalOpen"
      :message="forwardingMessage"
      :contacts="contacts"
      :loading="forwardLoading"
      @confirm="handleConfirmForward"
    />
  </div>
</template>

<style scoped>
/*
 * Mobile 100vh fix: On real mobile devices, 100vh includes the area behind
 * the browser's address bar and bottom toolbar, making containers taller than
 * the visible viewport. Using CSS progressive enhancement: the browser picks
 * the last 'height' declaration it understands.
 *   - 100vh: fallback for older browsers
 *   - 100svh: "small viewport height" = viewport with all browser chrome visible (safest)
 *   - 100dvh: "dynamic viewport height" = adjusts as browser chrome shows/hides
 */
.chat-page-container {
  height: calc(100vh - 3rem);
  height: calc(100svh - 3rem);
  height: calc(100dvh - 3rem);
}
</style>
