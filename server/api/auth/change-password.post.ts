import {
  defineEventHandler,
  readBody,
  createError,
  getCookie,
  getHeader,
  setCookie,
  setHeader
} from 'h3';
import User from '../../models/User';
import Session from '../../models/Session';
import { connectDB } from '../../plugins/mongodb';
import {
  generateAccessToken,
  getTokenExpiration
} from '../../utils/jwt';
import {
  blacklistToken,
  generateDeviceFingerprint,
  hashToken,
  logSecurityEvent,
  revokeAllSessions
} from '../../utils/security';
import { changePasswordSchema, validateBody } from '../../utils/validation';

// TODO(security): Add explicit double-submit/synchronizer CSRF token validation if SameSite=Strict is ever relaxed.
// TODO(security): Consider optional leaked-password (HIBP k-anonymity) check on new passwords.

export default defineEventHandler(async (event) => {
  await connectDB();
  setHeader(event, 'Cache-Control', 'no-store');

  const userContext = event.context.user;
  const userId = userContext?.id || userContext?._id;
  if (!userId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized: Authentication required'
    });
  }

  const body = await readBody(event).catch(() => ({}));
  const { currentPassword, newPassword, logoutAllDevices } = validateBody(changePasswordSchema, body);

  const user = await User.findById(userId);
  if (!user) {
    throw createError({
      statusCode: 404,
      statusMessage: 'User account not found'
    });
  }

  if (user.role !== 'superadmin') {
    if (user.status === 'pending') {
      throw createError({
        statusCode: 403,
        statusMessage: 'Your account is pending administrator approval.'
      });
    }
    if (user.status === 'suspended') {
      throw createError({
        statusCode: 403,
        statusMessage: 'Your account has been suspended by an administrator.'
      });
    }
  }

  const isLocked = await user.checkAndUnlockAccount();
  if (isLocked) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Account temporarily locked due to too many failed attempts. Please try again later.'
    });
  }

  const isCurrentValid = await user.comparePassword(currentPassword);
  if (!isCurrentValid) {
    await user.incrementFailedLogins();

    await logSecurityEvent({
      userId: user._id.toString(),
      email: user.email,
      action: 'password_change',
      event,
      metadata: {
        success: false,
        reason: 'Invalid current password',
        failedAttempts: user.securitySettings?.failedLoginAttempts || 0
      },
      severity: (user.securitySettings?.failedLoginAttempts || 0) >= 3 ? 'high' : 'medium'
    });

    if (user.isAccountLocked) {
      await revokeAllSessions(user._id.toString(), 'Account locked after repeated failed password change attempts');
      const isProduction = process.env.NODE_ENV === 'production';
      setCookie(event, 'access_token', '', { httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/', maxAge: 0 });
      setCookie(event, 'refresh_token', '', { httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/', maxAge: 0 });
      throw createError({
        statusCode: 403,
        statusMessage: 'Too many incorrect password attempts. Account locked for 30 minutes.'
      });
    }

    throw createError({
      statusCode: 400,
      statusMessage: 'Current password is incorrect'
    });
  }

  if (newPassword === currentPassword) {
    throw createError({
      statusCode: 400,
      statusMessage: 'New password must be different from your current password'
    });
  }

  if ((user.securitySettings?.failedLoginAttempts || 0) > 0) {
    await user.resetFailedLogins();
  }

  // Assign plaintext so UserSchema.pre('save') hashes with Argon2id and updates passwordChangedAt
  user.password = newPassword;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  const isProduction = process.env.NODE_ENV === 'production';
  const currentRefreshToken = getCookie(event, 'refresh_token');
  const authHeader = getHeader(event, 'authorization');
  const currentAccessToken = (authHeader && authHeader.startsWith('Bearer '))
    ? authHeader.split(' ')[1]
    : getCookie(event, 'access_token');

  if (currentAccessToken) {
    const accessExp = getTokenExpiration(currentAccessToken) || new Date(Date.now() + 15 * 60 * 1000);
    await blacklistToken(currentAccessToken, 'access', user._id.toString(), 'Password changed by user', accessExp);
  }

  let currentSession: any = null;
  if (!logoutAllDevices && currentRefreshToken) {
    const hashedRefresh = hashToken(currentRefreshToken);
    currentSession = await Session.findOne({
      userId: user._id,
      isActive: true,
      $or: [
        { refreshToken: hashedRefresh },
        { previousRefreshToken: hashedRefresh },
        { refreshToken: currentRefreshToken },
        { previousRefreshToken: currentRefreshToken }
      ]
    }).select('_id').lean();
  }

  const effectiveLogoutAll = Boolean(logoutAllDevices || !currentSession);

  if (effectiveLogoutAll) {
    await revokeAllSessions(user._id.toString(), 'Password changed by user (all devices logged out)');

    if (currentRefreshToken) {
      const refreshExp = getTokenExpiration(currentRefreshToken) || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await blacklistToken(currentRefreshToken, 'refresh', user._id.toString(), 'Password changed (all devices logged out)', refreshExp);
    }

    setCookie(event, 'access_token', '', {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'strict',
      path: '/',
      maxAge: 0
    });
    setCookie(event, 'refresh_token', '', {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'strict',
      path: '/',
      maxAge: 0
    });
  } else {
    await Session.updateMany(
      {
        userId: user._id,
        _id: { $ne: currentSession._id },
        isActive: true
      },
      {
        isActive: false,
        revokedAt: new Date(),
        revokedReason: 'Password changed on another device'
      }
    );

    const reqFirmId = getHeader(event, 'x-firm-id') || getHeader(event, 'X-Firm-ID') || userContext?.firmId;
    const userFirmIds = (user.firms || []).map((f: any) =>
      ((f.firm as any)?._id?.toString() || f.firm?.toString())
    );
    const targetFirmId = (reqFirmId && userFirmIds.includes(String(reqFirmId)))
      ? String(reqFirmId)
      : (userFirmIds.length > 0 ? userFirmIds[0] : undefined);

    const targetMembership = (user.firms || []).find((f: any) =>
      ((f.firm as any)?._id?.toString() || f.firm?.toString()) === targetFirmId
    );
    const targetGrade = targetMembership?.grade;

    const deviceFingerprint = generateDeviceFingerprint(event);
    const freshAccessToken = generateAccessToken(user, deviceFingerprint, targetFirmId, targetGrade);

    setCookie(event, 'access_token', freshAccessToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'strict',
      path: '/',
      maxAge: 15 * 60
    });
  }

  await logSecurityEvent({
    userId: user._id.toString(),
    email: user.email,
    action: 'password_change',
    event,
    metadata: {
      success: true,
      logoutAllDevices: effectiveLogoutAll
    },
    severity: 'medium'
  });

  return {
    success: true,
    loggedOutAllDevices: effectiveLogoutAll,
    message: effectiveLogoutAll
      ? 'Password updated. All devices have been logged out — please sign in again.'
      : 'Password updated. All other devices have been logged out.'
  };
});
