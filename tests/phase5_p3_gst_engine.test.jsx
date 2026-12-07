import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { computeGstQuote, validateHsnCode, validatePan } from '@/utils/gst';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    can: () => true,
    user: { id: 'admin-1', email: 'owner@vespera.in' },
  }),
}));

vi.mock('@/hooks/useToast', () => ({
  useToast: () => ({ pushToast: vi.fn() }),
}));

vi.mock('@/services/operationsService', () => ({
  listIndianStates: vi.fn(async () => [
    { code: 'KA', name: 'Karnataka', gst_state_code: '29', is_ut_without_legislature: false },
    { code: 'CH', name: 'Chandigarh', gst_state_code: '04', is_ut_without_legislature: true },
  ]),
  listTaxCategories: vi.fn(async () => []),
  saveTaxCategory: vi.fn(),
  saveTaxRate: vi.fn(),
  toggleTaxRateActive: vi.fn(),
}));

vi.mock('@/services/commerceService', () => ({
  getStoreAndInvoiceSettings: vi.fn(async () => ({
    storeSettings: { id: 'ss-1', store_name: 'Vespera', currency: 'INR', time_zone: 'Asia/Kolkata' },
    invoiceSettings: {
      id: 'inv-1',
      gst_registration_mode: 'unregistered',
      is_gst_confirmed: false,
      shipping_tax_mode: 'apportion_goods_rate',
    },
    paymentSettings: {
      id: 'pay-1',
      gateway_mode: 'test',
      razorpay_key_id: 'rzp_test_demo',
      online_payments_enabled: false,
      enabled_methods: { upi: true, card: true, netbanking: true, wallet: true },
      capture_mode: 'automatic',
      reservation_window_minutes: 30,
      late_payment_policy: 'manual_review',
    },
    emailSettings: {
      id: 'em-1',
      provider: 'mock',
      from_name: 'Vespera',
      from_address: 'concierge@example.com',
      enabled_events: { order_confirmed: true },
    },
    phase5SettingsReady: true,
  })),
  saveStoreSettings: vi.fn(),
  saveInvoiceSettings: vi.fn(),
  savePaymentSettings: vi.fn(),
  saveEmailSettings: vi.fn(),
}));

import { TaxesPage } from '@/pages/admin/TaxesPage';
import { StoreSettingsPage } from '@/pages/admin/StoreSettingsPage';

const KA_SELLER = { code: 'KA', name: 'Karnataka', is_ut_without_legislature: false };
const KA_BUYER = { code: 'KA', name: 'Karnataka', is_ut_without_legislature: false };
const MH_BUYER = { code: 'MH', name: 'Maharashtra', is_ut_without_legislature: false };
const CH_UT_NO_LEG = { code: 'CH', name: 'Chandigarh', is_ut_without_legislature: true };
const DL_UT_WITH_LEG = { code: 'DL', name: 'Delhi', is_ut_without_legislature: false };

const REGULAR_SETTINGS = {
  is_gst_confirmed: true,
  gst_registration_mode: 'regular',
  shipping_tax_mode: 'apportion_goods_rate',
  shipping_tax_inclusive: true,
  enable_round_off: false,
};

describe('Phase 5 Milestone P3 — GST Worked Examples (§9.2)', () => {
  it('computes tax-inclusive intra-state CGST + SGST identically to paise', () => {
    const q = computeGstQuote({
      items: [{ unitPrice: 1180, quantity: 1, ratePct: 18, isTaxInclusive: true }],
      sellerState: KA_SELLER,
      deliveryState: KA_BUYER,
      invoiceSettings: REGULAR_SETTINGS,
    });

    expect(q.supply_type).toBe('intra_state');
    expect(q.taxable_value).toBe(1000);
    expect(q.cgst_amount).toBe(90);
    expect(q.sgst_amount).toBe(90);
    expect(q.utgst_amount).toBe(0);
    expect(q.igst_amount).toBe(0);
    expect(q.tax_amount).toBe(180);
    expect(q.grand_total).toBe(1180);
    expect(q.lines[0].taxable_value + q.lines[0].tax_amount).toBe(q.lines[0].line_payable_total);
  });

  it('computes tax-exclusive intra-state GST added on top of selling price', () => {
    const q = computeGstQuote({
      items: [{ unitPrice: 2000, quantity: 1, ratePct: 18, isTaxInclusive: false }],
      sellerState: KA_SELLER,
      deliveryState: KA_BUYER,
      invoiceSettings: REGULAR_SETTINGS,
    });

    expect(q.taxable_value).toBe(2000);
    expect(q.cgst_amount).toBe(180);
    expect(q.sgst_amount).toBe(180);
    expect(q.grand_total).toBe(2360);
  });

  it('computes inter-state IGST when delivery state differs from business state', () => {
    const q = computeGstQuote({
      items: [{ unitPrice: 1180, quantity: 1, ratePct: 18, isTaxInclusive: true }],
      sellerState: KA_SELLER,
      deliveryState: MH_BUYER,
      invoiceSettings: REGULAR_SETTINGS,
    });

    expect(q.supply_type).toBe('inter_state');
    expect(q.taxable_value).toBe(1000);
    expect(q.igst_amount).toBe(180);
    expect(q.cgst_amount).toBe(0);
    expect(q.sgst_amount).toBe(0);
    expect(q.grand_total).toBe(1180);
  });

  it('distinguishes UTs without legislature (CGST+UTGST) vs legislature UTs (CGST+SGST)', () => {
    const chQuote = computeGstQuote({
      items: [{ unitPrice: 1180, quantity: 1, ratePct: 18, isTaxInclusive: true }],
      sellerState: CH_UT_NO_LEG,
      deliveryState: CH_UT_NO_LEG,
      invoiceSettings: REGULAR_SETTINGS,
    });
    expect(chQuote.supply_type).toBe('intra_ut');
    expect(chQuote.cgst_amount).toBe(90);
    expect(chQuote.utgst_amount).toBe(90);
    expect(chQuote.sgst_amount).toBe(0);

    const dlQuote = computeGstQuote({
      items: [{ unitPrice: 1180, quantity: 1, ratePct: 18, isTaxInclusive: true }],
      sellerState: DL_UT_WITH_LEG,
      deliveryState: DL_UT_WITH_LEG,
      invoiceSettings: REGULAR_SETTINGS,
    });
    expect(dlQuote.supply_type).toBe('intra_state');
    expect(dlQuote.cgst_amount).toBe(90);
    expect(dlQuote.sgst_amount).toBe(90);
    expect(dlQuote.utgst_amount).toBe(0);
  });

  it('aggregates multiple GST slabs cleanly in one order', () => {
    const q = computeGstQuote({
      items: [
        { unitPrice: 1050, quantity: 1, ratePct: 5, isTaxInclusive: true },
        { unitPrice: 2360, quantity: 1, ratePct: 18, isTaxInclusive: true },
      ],
      sellerState: KA_SELLER,
      deliveryState: KA_BUYER,
      invoiceSettings: REGULAR_SETTINGS,
    });

    expect(q.tax_summary).toHaveLength(2);
    expect(q.tax_summary[0]).toMatchObject({ rate_pct: 5, taxable_value: 1000, tax_amount: 50 });
    expect(q.tax_summary[1]).toMatchObject({ rate_pct: 18, taxable_value: 2000, tax_amount: 360 });
    expect(q.tax_amount).toBe(410);
    expect(q.grand_total).toBe(3410);
  });

  it('allocates pre-tax discounts proportionally with deterministic remainder paise', () => {
    const q = computeGstQuote({
      items: [
        { unitPrice: 333.33, quantity: 1, ratePct: 18, isTaxInclusive: true },
        { unitPrice: 333.33, quantity: 1, ratePct: 18, isTaxInclusive: true },
        { unitPrice: 333.34, quantity: 1, ratePct: 18, isTaxInclusive: true },
      ],
      discountAmount: 100,
      sellerState: KA_SELLER,
      deliveryState: MH_BUYER,
      invoiceSettings: REGULAR_SETTINGS,
    });

    const totalDiscountAllocated = Number(
      q.lines.reduce((s, l) => s + l.discount_allocated, 0).toFixed(2),
    );
    expect(totalDiscountAllocated).toBe(100);
    expect(q.grand_total).toBe(900);
  });

  it('retains ₹0 complimentary samples and handles 100% discounts without negative tax', () => {
    const q = computeGstQuote({
      items: [
        { unitPrice: 1000, quantity: 1, ratePct: 18, isTaxInclusive: true },
        { unitPrice: 0, quantity: 1, ratePct: 18, isTaxInclusive: true },
      ],
      discountAmount: 1000,
      sellerState: KA_SELLER,
      deliveryState: KA_BUYER,
      invoiceSettings: REGULAR_SETTINGS,
    });

    expect(q.lines).toHaveLength(2);
    expect(q.lines[1].isComplimentary).toBe(true);
    expect(q.tax_amount).toBe(0);
    expect(q.grand_total).toBe(0);
  });

  it('supports apportion, fixed_rate, and exempt shipping tax modes cleanly', () => {
    const baseInput = {
      items: [{ unitPrice: 1180, quantity: 1, ratePct: 18, isTaxInclusive: true }],
      shippingAmount: 118,
      sellerState: KA_SELLER,
      deliveryState: MH_BUYER,
    };

    const apportioned = computeGstQuote({
      ...baseInput,
      invoiceSettings: { ...REGULAR_SETTINGS, shipping_tax_mode: 'apportion_goods_rate' },
    });
    expect(apportioned.shipping_taxable_amount).toBe(100);
    expect(apportioned.shipping_tax_amount).toBe(18);
    expect(apportioned.igst_amount).toBe(198);

    const fixed = computeGstQuote({
      ...baseInput,
      invoiceSettings: {
        ...REGULAR_SETTINGS,
        shipping_tax_mode: 'fixed_rate',
        shipping_fixed_tax_rate: 5,
        shipping_tax_inclusive: false,
      },
    });
    expect(fixed.shipping_taxable_amount).toBe(118);
    expect(fixed.shipping_tax_amount).toBe(5.9);
    expect(fixed.grand_total).toBe(1303.9);

    const exempt = computeGstQuote({
      ...baseInput,
      invoiceSettings: { ...REGULAR_SETTINGS, shipping_tax_mode: 'exempt' },
    });
    expect(exempt.shipping_tax_amount).toBe(0);
    expect(exempt.igst_amount).toBe(180);
  });

  it('applies optional grand-total rupee round-off cleanly', () => {
    const q = computeGstQuote({
      items: [{ unitPrice: 1000.4, quantity: 1, ratePct: 18, isTaxInclusive: true }],
      sellerState: KA_SELLER,
      deliveryState: KA_BUYER,
      invoiceSettings: { ...REGULAR_SETTINGS, enable_round_off: true },
    });

    expect(q.round_off_amount).toBe(-0.4);
    expect(q.grand_total).toBe(1000);
  });

  it('charges zero GST for unregistered or composition mode and blocks overseas supply', () => {
    const unregistered = computeGstQuote({
      items: [{ unitPrice: 1000, quantity: 1, ratePct: 18, isTaxInclusive: true }],
      sellerState: KA_SELLER,
      deliveryState: KA_BUYER,
      invoiceSettings: { ...REGULAR_SETTINGS, gst_registration_mode: 'unregistered' },
    });
    expect(unregistered.tax_amount).toBe(0);

    const composition = computeGstQuote({
      items: [{ unitPrice: 1000, quantity: 1, ratePct: 18, isTaxInclusive: true }],
      sellerState: KA_SELLER,
      deliveryState: KA_BUYER,
      invoiceSettings: { ...REGULAR_SETTINGS, gst_registration_mode: 'composition' },
    });
    expect(composition.tax_amount).toBe(0);

    const overseas = computeGstQuote({
      items: [{ unitPrice: 1000, quantity: 1, ratePct: 18, isTaxInclusive: true }],
      sellerState: KA_SELLER,
      deliveryState: null,
      invoiceSettings: { ...REGULAR_SETTINGS, deliveryStateProvided: true },
    });
    expect(overseas.place_of_supply_supported).toBe(false);
    expect(overseas.supply_type).toBe('unsupported');
  });

  it('validates Indian PAN and 4/6/8-digit HSN formats', () => {
    expect(validatePan('AABCV1234D')).toBeNull();
    expect(validatePan('BADPAN')).toMatch(/10-character/);
    expect(validateHsnCode('33030010')).toBeNull();
    expect(validateHsnCode('123')).toMatch(/4, 6, or 8 digits/);
  });
});

describe('Phase 5 Milestone P3 — Admin GST & Non-Secret Settings UI', () => {
  it('renders TaxesPage with GST registration modes and honest Not Configured badge', async () => {
    render(
      <MemoryRouter>
        <TaxesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Not Configured — Zero GST Billed/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/GST Registration Status/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Shipping & COD Tax Treatment/i)).toBeInTheDocument();
  });

  it('renders StoreSettingsPage without any secret key input fields', async () => {
    const { container } = render(
      <MemoryRouter>
        <StoreSettingsPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Secrets Stay Outside the Database & Admin UI/i),
    ).toBeInTheDocument();
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(0);
    expect(screen.getByLabelText(/Razorpay Key ID \(Public Identifier Only\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Delivery Adapter/i)).toBeInTheDocument();
  });
});
