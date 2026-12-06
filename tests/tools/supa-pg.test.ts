import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  closeSupaPostgres,
  connectSupaPostgres,
  getSupaPgStatus,
  getSupaSql,
  isSupaPgReady,
} from '../../server/utils/supa-pg.config.ts';

describe('Independent SUPA_POSTGRESS plugin safety & isolation', () => {
  const originalEnv = process.env.SUPA_POSTGRESS;

  afterEach(async () => {
    await closeSupaPostgres();
    if (originalEnv === undefined) {
      delete process.env.SUPA_POSTGRESS;
    } else {
      process.env.SUPA_POSTGRESS = originalEnv;
    }
  });

  it('skips cleanly without throwing when SUPA_POSTGRESS is unset', async () => {
    delete process.env.SUPA_POSTGRESS;

    const client = await connectSupaPostgres();
    assert.equal(client, null);
    assert.equal(getSupaSql(), null);
    assert.equal(isSupaPgReady(), false);

    const status = getSupaPgStatus();
    assert.equal(status.configured, false);
    assert.equal(status.ready, false);
    assert.ok(status.lastError);
  });

  it('rejects malformed SUPA_POSTGRESS URIs safely without crashing', async () => {
    process.env.SUPA_POSTGRESS = 'http://not-postgres.invalid:5432/db';

    const client = await connectSupaPostgres();
    assert.equal(client, null);
    assert.equal(isSupaPgReady(), false);

    const status = getSupaPgStatus();
    assert.equal(status.configured, true);
    assert.equal(status.ready, false);
    assert.match(status.lastError || '', /valid postgres/i);
  });

  it('never crashes on unreachable Supabase host and never leaks credentials in status', async () => {
    process.env.SUPA_POSTGRESS = 'postgresql://supa_user:SuperSecretPass99@127.0.0.1:59999/postgres';

    // Concurrent calls should coalesce cleanly and both resolve to null
    const [a, b] = await Promise.all([connectSupaPostgres(), connectSupaPostgres()]);
    assert.equal(a, null);
    assert.equal(b, null);
    assert.equal(getSupaSql(), null);
    assert.equal(isSupaPgReady(), false);

    const status = getSupaPgStatus();
    assert.equal(status.configured, true);
    assert.equal(status.ready, false);
    assert.ok(status.lastError);
    assert.equal(status.lastError.includes('SuperSecretPass99'), false);
  });
});
