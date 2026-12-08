import { sanitizeExportFilename } from '~~/shared/utils/export-safety';

export interface AdminExportOptions {
  apiFetch: <T = any>(url: string, options?: any) => Promise<T>;
  url: string;
  method?: 'GET' | 'POST';
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: Record<string, any>;
  filename: string;
  toast?: { add: (opts: { title: string; description?: string; color?: any }) => any };
  successTitle?: string;
}

/**
 * Triggers a browser download for a SuperAdmin export endpoint using apiFetch
 * so HttpOnly auth cookies and silent token refresh are preserved.
 */
export async function downloadSuperAdminExport(options: AdminExportOptions): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const {
    apiFetch,
    url,
    method = 'GET',
    query,
    body,
    filename,
    toast,
    successTitle = 'Export Downloaded',
  } = options;

  try {
    const cleanQuery: Record<string, string> = {};
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          cleanQuery[k] = String(v);
        }
      }
    }

    const blob = await apiFetch<Blob>(url, {
      method,
      ...(method === 'GET' ? { query: cleanQuery } : { body: body || {} }),
      responseType: 'blob',
    });

    const safeName = sanitizeExportFilename(filename);
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = safeName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(objectUrl);

    if (toast) {
      toast.add({
        title: successTitle,
        description: safeName,
        color: 'success',
      });
    }
    return true;
  } catch (err: any) {
    let description = err?.data?.statusMessage || err?.statusMessage || err?.message || 'Export request failed';
    if (typeof Blob !== 'undefined' && err?.data instanceof Blob) {
      try {
        const text = await err.data.text();
        const parsed = JSON.parse(text);
        if (parsed?.statusMessage || parsed?.message) {
          description = parsed.statusMessage || parsed.message;
        }
      } catch {
        // keep default description
      }
    }
    if (toast) {
      toast.add({
        title: 'Export Failed',
        description,
        color: 'error',
      });
    }
    return false;
  }
}
