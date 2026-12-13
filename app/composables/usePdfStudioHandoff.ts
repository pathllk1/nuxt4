import { ref } from 'vue';

interface PdfStudioHandoffPayload {
  files: File[];
  sourceLabel?: string;
}

const pendingPayload = ref<PdfStudioHandoffPayload | null>(null);

/**
 * Ephemeral in-memory bridge to pass generated invoice/document PDFs or
 * mail attachments directly into PDF Studio without touching Web Storage or network.
 */
export function usePdfStudioHandoff() {
  function stageFiles(files: File[], sourceLabel?: string) {
    pendingPayload.value = { files: [...files], sourceLabel };
  }

  function consumeStagedFiles(): PdfStudioHandoffPayload | null {
    const current = pendingPayload.value;
    pendingPayload.value = null;
    return current;
  }

  return {
    stageFiles,
    consumeStagedFiles,
  };
}
