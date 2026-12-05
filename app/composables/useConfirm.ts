import { readonly, reactive } from 'vue';

export type ConfirmVariant = 'danger' | 'warning' | 'info' | 'primary';

export interface ConfirmDetailItem {
  label: string;
  value: string;
  highlight?: boolean;
}

export interface ConfirmInputOptions {
  label: string;
  placeholder?: string;
  initialValue?: string;
  required?: boolean;
  rows?: number;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  variant?: ConfirmVariant;
  confirmLabel?: string;
  cancelLabel?: string;
  icon?: string;
  details?: ConfirmDetailItem[];
  previewText?: string;
  warningText?: string;
  requireText?: string;
  input?: ConfirmInputOptions;
  onConfirm?: (inputValue?: string) => Promise<void> | void;
}

export interface ConfirmResult {
  confirmed: boolean;
  inputValue?: string;
}

interface QueuedRequest {
  options: Required<Pick<ConfirmOptions, 'title' | 'message' | 'variant' | 'confirmLabel' | 'cancelLabel'>> & ConfirmOptions;
  resolve: (result: ConfirmResult) => void;
}

const DEFAULT_TITLES: Record<ConfirmVariant, string> = {
  danger: 'Confirm Action',
  warning: 'Please Confirm',
  info: 'Confirm Operation',
  primary: 'Confirm Action',
};

const DEFAULT_CONFIRM_LABELS: Record<ConfirmVariant, string> = {
  danger: 'Confirm',
  warning: 'Proceed',
  info: 'Continue',
  primary: 'Confirm',
};

const state = reactive<{
  open: boolean;
  loading: boolean;
  error: string | null;
  inputValue: string;
  typedConfirm: string;
  options: QueuedRequest['options'] | null;
}>({
  open: false,
  loading: false,
  error: null,
  inputValue: '',
  typedConfirm: '',
  options: null,
});

const queue: QueuedRequest[] = [];
let activeResolve: ((result: ConfirmResult) => void) | null = null;

function normalizeOptions(raw: ConfirmOptions | string): QueuedRequest['options'] {
  const opts: ConfirmOptions = typeof raw === 'string' ? { message: raw } : raw;
  const variant: ConfirmVariant = opts.variant || 'danger';

  return {
    ...opts,
    title: opts.title || DEFAULT_TITLES[variant],
    message: opts.message,
    variant,
    confirmLabel: opts.confirmLabel || DEFAULT_CONFIRM_LABELS[variant],
    cancelLabel: opts.cancelLabel || 'Cancel',
  };
}

function openNext() {
  if (state.open || queue.length === 0) return;

  const next = queue.shift()!;
  activeResolve = next.resolve;
  state.options = next.options;
  state.inputValue = next.options.input?.initialValue || '';
  state.typedConfirm = '';
  state.error = null;
  state.loading = false;
  state.open = true;
}

function finishActive(result: ConfirmResult) {
  const resolver = activeResolve;
  activeResolve = null;
  state.open = false;
  state.loading = false;
  state.error = null;
  state.options = null;
  state.inputValue = '';
  state.typedConfirm = '';

  if (resolver) {
    resolver(result);
  }

  if (queue.length > 0) {
    setTimeout(openNext, 30);
  }
}

export function canSubmitConfirm(): boolean {
  if (state.loading || !state.options) return false;
  if (state.options.requireText) {
    if (state.typedConfirm.trim().toUpperCase() !== state.options.requireText.trim().toUpperCase()) {
      return false;
    }
  }
  if (state.options.input?.required && !state.inputValue.trim()) {
    return false;
  }
  return true;
}

export async function handleConfirmAccept() {
  if (!canSubmitConfirm() || !state.options) return;

  const value = state.options.input ? state.inputValue : undefined;

  if (state.options.onConfirm) {
    state.loading = true;
    state.error = null;
    try {
      await state.options.onConfirm(value);
      finishActive({ confirmed: true, inputValue: value });
    } catch (err: any) {
      state.loading = false;
      state.error =
        err?.data?.statusMessage ||
        err?.statusMessage ||
        err?.message ||
        'Operation failed. Please try again.';
    }
    return;
  }

  finishActive({ confirmed: true, inputValue: value });
}

export function handleConfirmCancel() {
  if (state.loading) return;
  finishActive({ confirmed: false });
}

export function resetConfirmStateForTest() {
  queue.length = 0;
  activeResolve = null;
  state.open = false;
  state.loading = false;
  state.error = null;
  state.inputValue = '';
  state.typedConfirm = '';
  state.options = null;
}

export const useConfirm = () => {
  const confirmWithInput = (raw: ConfirmOptions | string): Promise<ConfirmResult> => {
    if (typeof window === 'undefined') {
      return Promise.resolve({ confirmed: false });
    }

    const options = normalizeOptions(raw);
    return new Promise<ConfirmResult>((resolve) => {
      queue.push({ options, resolve });
      openNext();
    });
  };

  const confirm = async (raw: ConfirmOptions | string): Promise<boolean> => {
    const res = await confirmWithInput(raw);
    return res.confirmed;
  };

  return {
    state: readonly(state),
    mutableState: state,
    confirm,
    confirmWithInput,
  };
};
