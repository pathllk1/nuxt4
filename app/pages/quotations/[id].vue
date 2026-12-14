<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import QuotationWorkspaceForm from '@/components/quotations/QuotationWorkspaceForm.vue';

const route = useRoute();
const quotationId = computed(() => String(route.params.id || ''));
</script>

<template>
  <QuotationWorkspaceForm :key="quotationId" :quotation-id="quotationId" />
</template>
