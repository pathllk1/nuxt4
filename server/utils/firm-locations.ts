import { deriveStateFromGstin } from '../../shared/utils/firm-onboarding';

export function processFirmLocations(locations: any[]) {
  let locs = Array.isArray(locations) ? [...locations] : [];
  locs = locs.map((loc) => {
    const { _fetched, ...clean } = loc || {};
    if (clean.gst_number) {
      clean.gst_number = String(clean.gst_number).trim().toUpperCase();
      if (clean.gst_number.length >= 2) {
        const derived = deriveStateFromGstin(clean.gst_number);
        if (derived.stateCode) clean.state_code = derived.stateCode;
        if (!clean.state && derived.stateName) clean.state = derived.stateName;
      }
    }
    if (!clean.registration_type) clean.registration_type = 'PPOB';
    return clean;
  });

  if (locs.length > 0) {
    const defaultIndex = locs.findIndex((l) => l.is_default);
    const activeDefault = defaultIndex >= 0 ? defaultIndex : 0;
    locs.forEach((loc, idx) => {
      loc.is_default = idx === activeDefault;
      if (loc.is_default && !loc.registration_type) {
        loc.registration_type = 'PPOB';
      }
    });
  }

  return locs;
}

export function syncFirmLegacyLocationFields(processedLocations: any[]) {
  const def = processedLocations.find((l) => l.is_default) || processedLocations[0] || {};
  return {
    gst_number: def.gst_number || '',
    address: def.address || '',
    city: def.city || '',
    state: def.state || '',
    pincode: def.pincode || '',
  };
}
