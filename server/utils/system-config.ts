import SystemConfig from '../models/SystemConfig';
import { connectDB } from '../plugins/mongodb';

export interface SystemSettingsState {
  maintenanceMode: boolean;
  allowNewSignups: boolean;
  rateLimitStrictness: string;
  systemAlertMessage: string;
}

const DEFAULT_SETTINGS: SystemSettingsState = {
  maintenanceMode: false,
  allowNewSignups: true,
  rateLimitStrictness: 'normal',
  systemAlertMessage: '',
};

let cachedSettings: SystemSettingsState | null = null;
let cacheExpiresAt = 0;
const CACHE_TTL_MS = 5000;

export function invalidateSystemSettingsCache(): void {
  cachedSettings = null;
  cacheExpiresAt = 0;
}

export async function getSystemSettings(options: { bypassCache?: boolean } = {}): Promise<SystemSettingsState> {
  const now = Date.now();
  if (!options.bypassCache && cachedSettings && now < cacheExpiresAt) {
    return cachedSettings;
  }

  try {
    await connectDB();
    const docs = await SystemConfig.find({
      key: { $in: ['maintenanceMode', 'allowNewSignups', 'rateLimitStrictness', 'systemAlertMessage'] },
    }).lean();

    const merged: SystemSettingsState = { ...DEFAULT_SETTINGS };
    for (const doc of docs as any[]) {
      if (doc.key === 'maintenanceMode') merged.maintenanceMode = Boolean(doc.value);
      if (doc.key === 'allowNewSignups') merged.allowNewSignups = doc.value !== false;
      if (doc.key === 'rateLimitStrictness' && typeof doc.value === 'string') {
        merged.rateLimitStrictness = doc.value;
      }
      if (doc.key === 'systemAlertMessage' && typeof doc.value === 'string') {
        merged.systemAlertMessage = doc.value;
      }
    }

    cachedSettings = merged;
    cacheExpiresAt = now + CACHE_TTL_MS;
    return merged;
  } catch (err) {
    // Fail safe to defaults if config lookup has a transient error
    return { ...DEFAULT_SETTINGS };
  }
}
