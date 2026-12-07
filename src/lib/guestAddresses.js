export const GUEST_SAVED_ADDRESSES_KEY = 'vespera_guest_saved_addresses_v1';
const MAX_GUEST_ADDRESSES = 5;

function readStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(GUEST_SAVED_ADDRESSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === 'object') : [];
  } catch {
    return [];
  }
}

function writeStorage(list) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(GUEST_SAVED_ADDRESSES_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Load saved delivery addresses stored locally for guest shoppers.
 */
export function loadGuestSavedAddresses() {
  return readStorage().sort((a, b) => Number(Boolean(b.is_default)) - Number(Boolean(a.is_default)));
}

/**
 * Save or update a guest delivery address in localStorage (deduplicated by street + PIN).
 */
export function upsertGuestSavedAddress(address) {
  const existing = readStorage();
  const normLine = String(address.address_line1 || '').trim().toLowerCase();
  const normPin = String(address.pincode || '').trim();
  const matched = existing.find(
    (item) =>
      String(item.address_line1 || '').trim().toLowerCase() === normLine &&
      String(item.pincode || '').trim() === normPin,
  );

  const id =
    matched?.id ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `guest_${crypto.randomUUID()}`
      : `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  const wantsDefault = Boolean(address.is_default) || existing.length === 0;
  const saved = {
    id,
    label: String(address.label || '').trim() || 'Home',
    recipient_name: String(address.recipient_name || '').trim(),
    phone: String(address.phone || '').trim(),
    address_line1: String(address.address_line1 || '').trim(),
    address_line2: String(address.address_line2 || '').trim() || null,
    city: String(address.city || '').trim(),
    state: String(address.state || '').trim(),
    pincode: normPin,
    country: 'India',
    is_default: wantsDefault,
    source: 'browser',
    created_at: matched?.created_at || new Date().toISOString(),
  };

  const filtered = existing
    .filter((item) => item.id !== id)
    .map((item) => (wantsDefault ? { ...item, is_default: false } : item));

  const next = [saved, ...filtered].slice(0, MAX_GUEST_ADDRESSES);
  if (!next.some((item) => item.is_default) && next[0]) {
    next[0] = { ...next[0], is_default: true };
  }
  writeStorage(next);
  return { saved, list: loadGuestSavedAddresses() };
}

/**
 * Remove a saved guest delivery address from localStorage.
 */
export function removeGuestSavedAddress(addressId) {
  const next = readStorage().filter((item) => item.id !== addressId);
  if (next.length > 0 && !next.some((item) => item.is_default)) {
    next[0] = { ...next[0], is_default: true };
  }
  writeStorage(next);
  return loadGuestSavedAddresses();
}
