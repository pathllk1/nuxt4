import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  useConfirm,
  canSubmitConfirm,
  handleConfirmAccept,
  handleConfirmCancel,
  resetConfirmStateForTest,
} from '../../app/composables/useConfirm.ts';

const originalWindow = globalThis.window;

beforeEach(() => {
  resetConfirmStateForTest();
  (globalThis as any).window = {};
});

afterEach(() => {
  resetConfirmStateForTest();
  (globalThis as any).window = originalWindow;
});

describe('useConfirm universal confirmation state machine', () => {
  it('returns false immediately on SSR when window is undefined', async () => {
    delete (globalThis as any).window;
    const { confirm, confirmWithInput, state } = useConfirm();
    assert.equal(await confirm('Delete?'), false);
    assert.deepEqual(await confirmWithInput({ message: 'Reason?' }), { confirmed: false });
    assert.equal(state.open, false);
  });

  it('resolves true on accept and false on cancel', async () => {
    const { confirm, state } = useConfirm();

    const p1 = confirm({ title: 'Delete User', message: 'Proceed?' });
    assert.equal(state.open, true);
    assert.equal(state.options?.title, 'Delete User');
    await handleConfirmAccept();
    assert.equal(await p1, true);
    assert.equal(state.open, false);

    const p2 = confirm('Cancel me');
    assert.equal(state.open, true);
    handleConfirmCancel();
    assert.equal(await p2, false);
    assert.equal(state.open, false);
  });

  it('enforces requireText and required input validation before allowing submit', async () => {
    const { confirmWithInput, mutableState } = useConfirm();

    const promise = confirmWithInput({
      title: 'Reject Claim',
      message: 'Provide reason',
      requireText: 'CONFIRM',
      input: { label: 'Reason', required: true },
    });

    assert.equal(canSubmitConfirm(), false);

    mutableState.typedConfirm = 'confirm';
    assert.equal(canSubmitConfirm(), false);

    mutableState.inputValue = 'Duplicate bill';
    assert.equal(canSubmitConfirm(), true);

    await handleConfirmAccept();
    const res = await promise;
    assert.deepEqual(res, { confirmed: true, inputValue: 'Duplicate bill' });
  });

  it('keeps modal open with error when async onConfirm throws, and succeeds on retry', async () => {
    const { confirm, state } = useConfirm();
    let attempt = 0;

    const promise = confirm({
      title: 'Delete Voucher',
      message: 'Delete V-001?',
      onConfirm: async () => {
        attempt++;
        if (attempt === 1) {
          throw new Error('Ledger lock error');
        }
      },
    });

    await handleConfirmAccept();
    assert.equal(state.open, true);
    assert.equal(state.loading, false);
    assert.equal(state.error, 'Ledger lock error');

    await handleConfirmAccept();
    assert.equal(await promise, true);
    assert.equal(state.open, false);
  });

  it('queues concurrent confirmation requests in FIFO order without dropping promises', async () => {
    const { confirm, state } = useConfirm();

    const p1 = confirm({ title: 'First', message: 'One' });
    const p2 = confirm({ title: 'Second', message: 'Two' });

    assert.equal(state.options?.title, 'First');
    await handleConfirmAccept();
    assert.equal(await p1, true);

    await new Promise(r => setTimeout(r, 50));
    assert.equal(state.open, true);
    assert.equal(state.options?.title, 'Second');
    handleConfirmCancel();
    assert.equal(await p2, false);
  });
});
