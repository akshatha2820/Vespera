import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { formatINR, slugify } from '@/utils/format';
import {
  validateGstin,
  validateImageFile,
  validatePincode,
  validatePricePair,
  validateStockValue,
} from '@/utils/validation';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('Validation, Formatting & Secret Hygiene', () => {
  it('formats INR amounts with Indian digit grouping', () => {
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINR(3499.5)).toBe('₹3,499.50');
    expect(formatINR(null)).toBe('—');
  });

  it('validates MRP vs Selling Price and integer stock', () => {
    expect(validatePricePair(4999, 4499)).toBeNull();
    expect(validatePricePair(4000, 4500)).toMatch(/cannot exceed MRP/i);
    expect(validatePricePair(-10, 0)).toMatch(/non-negative/i);

    expect(validateStockValue(25)).toBeNull();
    expect(validateStockValue(-1)).toMatch(/non-negative whole number/i);
    expect(validateStockValue(2.5)).toMatch(/non-negative whole number/i);
  });

  it('validates Indian GSTIN, 6-digit PIN codes, slugs, and image upload rules', () => {
    expect(validateGstin('')).toBeNull();
    expect(validateGstin('29ABCDE1234F1Z5')).toBeNull();
    expect(validateGstin('INVALID')).toMatch(/15-character/i);

    expect(validatePincode('560001')).toBeNull();
    expect(validatePincode('1234')).toMatch(/6-digit/i);

    expect(slugify('Vespera Amber Oud 50ml!')).toBe('vespera-amber-oud-50ml');

    expect(validateImageFile({ type: 'image/webp', size: 500_000 })).toBeNull();
    expect(validateImageFile({ type: 'application/pdf', size: 1000 })).toMatch(/Unsupported/i);
    expect(validateImageFile({ type: 'image/png', size: 6 * 1024 * 1024 })).toMatch(/5 MB/i);
  });

  it('contains zero service_role secrets or hardcoded hex literals in UI/pages', () => {
    const srcFiles = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true });
    for (const rel of srcFiles) {
      const full = path.join(ROOT, 'src', rel);
      if (!fs.statSync(full).isFile()) continue;
      const content = fs.readFileSync(full, 'utf8');
      expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      if ((full.endsWith('.jsx') || full.endsWith('.js')) && !full.endsWith('tokens.js')) {
        expect(content.match(/#[0-9A-Fa-f]{3,8}\b/)).toBeNull();
      }
    }
  });
});
