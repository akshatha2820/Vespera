const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateRequired(value, label) {
  if (value === null || value === undefined || String(value).trim() === '') {
    return `${label} is required.`;
  }
  return null;
}

export function validatePricePair(mrpValue, sellingPriceValue) {
  const mrp = Number(mrpValue);
  const selling = Number(sellingPriceValue);
  if (!Number.isFinite(mrp) || mrp < 0) {
    return 'MRP must be a valid non-negative number.';
  }
  if (!Number.isFinite(selling) || selling < 0) {
    return 'Selling price must be a valid non-negative number.';
  }
  if (selling > mrp) {
    return 'Selling price cannot exceed MRP.';
  }
  return null;
}

export function validateStockValue(value, label = 'Stock quantity') {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) {
    return `${label} must be a non-negative whole number.`;
  }
  return null;
}

export function validateGstin(gstin) {
  if (!gstin) return null;
  const normalized = String(gstin).trim().toUpperCase();
  const pattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  return pattern.test(normalized) ? null : 'Enter a valid 15-character Indian GSTIN.';
}

export function validatePincode(pincode) {
  if (!pincode) return 'PIN code is required.';
  return /^[0-9]{6}$/.test(String(pincode).trim())
    ? null
    : 'Enter a valid 6-digit Indian PIN code.';
}

export function validateImageFile(file) {
  if (!file) return 'Select an image file.';
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Unsupported file type. Allowed formats: JPEG, PNG, WebP, AVIF.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'Image file exceeds the 5 MB upload limit.';
  }
  return null;
}
