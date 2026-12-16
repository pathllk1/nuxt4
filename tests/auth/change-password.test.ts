import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { changePasswordSchema, validateBody } from '../../server/utils/validation.ts';
import { hashPassword, verifyPassword } from '../../server/utils/crypto-hash.ts';
import { generateAccessToken, verifyAccessToken } from '../../server/utils/jwt.ts';

describe('Authenticated Password Change Security', () => {
  it('validates changePasswordSchema inputs and defaults logoutAllDevices to false', () => {
    const parsed = validateBody(changePasswordSchema, {
      currentPassword: 'OldPassword123',
      newPassword: 'New!Passphrase#2026'
    });
    assert.equal(parsed.currentPassword, 'OldPassword123');
    assert.equal(parsed.newPassword, 'New!Passphrase#2026');
    assert.equal(parsed.logoutAllDevices, false);

    const parsedLogoutAll = validateBody(changePasswordSchema, {
      currentPassword: 'OldPassword123',
      newPassword: 'correct horse battery staple',
      logoutAllDevices: true
    });
    assert.equal(parsedLogoutAll.logoutAllDevices, true);

    assert.throws(
      () => validateBody(changePasswordSchema, { currentPassword: '', newPassword: 'ValidPassword123' }),
      (err: any) => err?.statusCode === 400
    );

    assert.throws(
      () => validateBody(changePasswordSchema, { currentPassword: 'OldPassword123', newPassword: 'short' }),
      (err: any) => err?.statusCode === 400
    );

    assert.throws(
      () => validateBody(changePasswordSchema, { currentPassword: 'OldPassword123', newPassword: 'a'.repeat(129) }),
      (err: any) => err?.statusCode === 400
    );
  });

  it('hashes and verifies new Argon2id passwords including special characters', async () => {
    const newSecret = 'C0mpl3x<Pass>&Word#2026!';
    const hash = await hashPassword(newSecret);
    assert.equal(hash.startsWith('$argon2id$'), true);
    assert.equal(await verifyPassword(newSecret, hash), true);
    assert.equal(await verifyPassword('WrongPassword', hash), false);
  });

  it('embeds tokenVersion in access tokens so password changes invalidate prior tokens', () => {
    process.env.ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || crypto.randomBytes(64).toString('hex');
    process.env.REFRESH_TOKEN_SECRET = process.env.REFRESH_TOKEN_SECRET || crypto.randomBytes(64).toString('hex');

    const mockUser = {
      _id: { toString: () => '67a1234567890abcdef12345' },
      email: 'user@example.com',
      role: 'standard',
      tokenVersion: 2,
      firms: [{ firm: { _id: { toString: () => '67a1234567890abcdef54321' } }, grade: 'Manager' }]
    };

    const token = generateAccessToken(mockUser, 'fp-123');
    const decoded = verifyAccessToken(token);
    assert.equal(decoded.tokenVersion, 2);
    assert.notEqual(decoded.tokenVersion, 3);
  });
});
