/**
 * Pure Indian GST calculation & compliance helpers.
 * Mirrors PostgreSQL `calculate_storefront_quote` (Section 60) paise-for-paise.
 * Zero tax rates, HSN codes, GSTINs, or state codes are hardcoded here — all data
 * is passed in by callers from DB configuration and unit-test fixtures.
 */

export const GST_SLAB_PRESETS = [
  { ratePct: 0, rateBps: 0, label: '0% Exempt / Zero-rated', active: true },
  { ratePct: 5, rateBps: 500, label: '5% GST (2.5% + 2.5%)', active: true },
  { ratePct: 12, rateBps: 1200, label: '12% GST (Historical — inactive post Sep 2025)', active: false },
  { ratePct: 18, rateBps: 1800, label: '18% GST (9% + 9%)', active: true },
  { ratePct: 28, rateBps: 2800, label: '28% GST (Historical — inactive post Sep 2025)', active: false },
  { ratePct: 40, rateBps: 4000, label: '40% Special Slab (20% + 20%)', active: true },
];

export function validatePan(pan) {
  if (!pan) return null;
  const cleaned = String(pan).trim().toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleaned)) {
    return 'PAN must match 10-character Indian format (e.g. AABCV1234D).';
  }
  return null;
}

export function validateHsnCode(hsn) {
  if (!hsn) return null;
  const cleaned = String(hsn).trim();
  if (!/^[0-9]{4}([0-9]{2})?([0-9]{2})?$/.test(cleaned)) {
    return 'HSN code must be 4, 6, or 8 digits (e.g. 33030010).';
  }
  return null;
}

export function toPaise(amount) {
  return Math.round(Number(amount || 0) * 100);
}

export function fromPaise(paise) {
  return Number((Number(paise || 0) / 100).toFixed(2));
}

function splitTaxPaise(taxPaise, supplyType) {
  if (supplyType === 'intra_state') {
    const cgst = Math.round(taxPaise / 2);
    return { cgst, sgst: taxPaise - cgst, utgst: 0, igst: 0 };
  }
  if (supplyType === 'intra_ut') {
    const cgst = Math.round(taxPaise / 2);
    return { cgst, sgst: 0, utgst: taxPaise - cgst, igst: 0 };
  }
  return { cgst: 0, sgst: 0, utgst: 0, igst: taxPaise };
}

/**
 * Computes exact §9.2 GST quote math in integer paise from caller-supplied config and line data.
 */
export function computeGstQuote({
  items = [],
  discountAmount = 0,
  shippingAmount = 0,
  codFee = 0,
  sellerState = null,
  deliveryState = null,
  invoiceSettings = {},
}) {
  const isGstConfirmed = Boolean(invoiceSettings?.is_gst_confirmed);
  const gstMode = invoiceSettings?.gst_registration_mode || 'unregistered';
  const shippingTaxMode = invoiceSettings?.shipping_tax_mode || 'apportion_goods_rate';
  const shippingFixedRate = Number(invoiceSettings?.shipping_fixed_tax_rate || 0);
  const shippingTaxInclusive = invoiceSettings?.shipping_tax_inclusive !== false;
  const enableRoundOff = Boolean(invoiceSettings?.enable_round_off);

  let placeSupported = true;
  let supplyType = 'none';

  if (deliveryState === null && sellerState && invoiceSettings?.deliveryStateProvided) {
    placeSupported = false;
    supplyType = 'unsupported';
  } else if (deliveryState && sellerState) {
    if (String(deliveryState.code).toUpperCase() === String(sellerState.code).toUpperCase()) {
      supplyType = deliveryState.is_ut_without_legislature ? 'intra_ut' : 'intra_state';
    } else {
      supplyType = 'inter_state';
    }
  }

  const gstBillable =
    isGstConfirmed &&
    gstMode === 'regular' &&
    placeSupported &&
    ['intra_state', 'intra_ut', 'inter_state'].includes(supplyType);

  let subtotalPaise = 0;
  let eligibleGrossPaise = 0;
  const parsedLines = items.map((item, index) => {
    const qty = Math.max(1, Number(item.quantity || 1));
    const unitPrice = Number(item.unitPrice ?? item.unit_price ?? 0);
    const grossPaise = toPaise(Number((unitPrice * qty).toFixed(2)));
    subtotalPaise += grossPaise;
    const discountEligible = item.discountEligible !== false && grossPaise > 0;
    if (discountEligible) eligibleGrossPaise += grossPaise;
    return {
      ...item,
      index,
      quantity: qty,
      unitPrice,
      grossPaise,
      discountEligible,
      rateBps: Number(item.rateBps ?? Math.round(Number(item.ratePct || 0) * 100)),
      isTaxInclusive: item.isTaxInclusive !== false,
      isComplimentary: grossPaise === 0 || Boolean(item.isComplimentary),
    };
  });

  const discountPaise = Math.min(subtotalPaise, Math.max(0, toPaise(discountAmount)));
  const lastEligibleIdx = parsedLines.reduce(
    (last, line) => (line.discountEligible ? line.index : last),
    -1,
  );

  let allocatedDiscountAcc = 0;
  let taxableTotalPaise = 0;
  let cgstTotalPaise = 0;
  let sgstTotalPaise = 0;
  let utgstTotalPaise = 0;
  let igstTotalPaise = 0;
  let exclusiveTaxPaise = 0;
  const buckets = new Map();

  const addToBucket = (rateBps, taxable, split) => {
    const key = String(rateBps);
    const existing = buckets.get(key) || {
      rate_bps: rateBps,
      rate_pct: Number((rateBps / 100).toFixed(2)),
      taxable_paise: 0,
      cgst_paise: 0,
      sgst_paise: 0,
      utgst_paise: 0,
      igst_paise: 0,
    };
    existing.taxable_paise += taxable;
    existing.cgst_paise += split.cgst;
    existing.sgst_paise += split.sgst;
    existing.utgst_paise += split.utgst;
    existing.igst_paise += split.igst;
    buckets.set(key, existing);
  };

  const lines = parsedLines.map((line) => {
    let lineDiscountPaise = 0;
    if (discountPaise > 0 && eligibleGrossPaise > 0 && line.discountEligible) {
      if (line.index === lastEligibleIdx) {
        lineDiscountPaise = Math.max(0, discountPaise - allocatedDiscountAcc);
      } else {
        lineDiscountPaise = Math.min(
          line.grossPaise,
          Math.floor((discountPaise * line.grossPaise) / eligibleGrossPaise),
        );
        allocatedDiscountAcc += lineDiscountPaise;
      }
    }

    const netPaise = Math.max(0, line.grossPaise - lineDiscountPaise);
    const effectiveRateBps = gstBillable ? line.rateBps : 0;

    let taxablePaise = netPaise;
    let taxPaise = 0;
    let finalLinePaise = netPaise;
    let split = { cgst: 0, sgst: 0, utgst: 0, igst: 0 };

    if (gstBillable && netPaise > 0 && effectiveRateBps > 0) {
      if (line.isTaxInclusive) {
        taxablePaise = Math.round((netPaise * 10000) / (10000 + effectiveRateBps));
        taxPaise = netPaise - taxablePaise;
        finalLinePaise = netPaise;
      } else {
        taxablePaise = netPaise;
        taxPaise = Math.round((taxablePaise * effectiveRateBps) / 10000);
        finalLinePaise = taxablePaise + taxPaise;
        exclusiveTaxPaise += taxPaise;
      }
      split = splitTaxPaise(taxPaise, supplyType);
      addToBucket(effectiveRateBps, taxablePaise, split);
    }

    taxableTotalPaise += taxablePaise;
    cgstTotalPaise += split.cgst;
    sgstTotalPaise += split.sgst;
    utgstTotalPaise += split.utgst;
    igstTotalPaise += split.igst;

    return {
      ...line,
      netPaise,
      discount_allocated: fromPaise(lineDiscountPaise),
      taxable_value: fromPaise(taxablePaise),
      tax_amount: fromPaise(taxPaise),
      cgst_amount: fromPaise(split.cgst),
      sgst_amount: fromPaise(split.sgst),
      utgst_amount: fromPaise(split.utgst),
      igst_amount: fromPaise(split.igst),
      line_payable_total: fromPaise(finalLinePaise),
    };
  });

  const shippingPaise = Math.max(0, toPaise(shippingAmount));
  const codFeePaise = Math.max(0, toPaise(codFee));
  const ancillaryPaise = shippingPaise + codFeePaise;
  let shippingTaxablePaise = 0;
  let shippingTaxPaise = 0;

  if (gstBillable && ancillaryPaise > 0 && shippingTaxMode !== 'exempt') {
    if (shippingTaxMode === 'fixed_rate') {
      const fixedBps = Math.round(shippingFixedRate * 100);
      if (fixedBps > 0) {
        const ancTaxable = shippingTaxInclusive
          ? Math.round((ancillaryPaise * 10000) / (10000 + fixedBps))
          : ancillaryPaise;
        const ancTax = shippingTaxInclusive
          ? ancillaryPaise - ancTaxable
          : Math.round((ancTaxable * fixedBps) / 10000);
        if (!shippingTaxInclusive) exclusiveTaxPaise += ancTax;
        const split = splitTaxPaise(ancTax, supplyType);
        shippingTaxablePaise += ancTaxable;
        shippingTaxPaise += ancTax;
        taxableTotalPaise += ancTaxable;
        cgstTotalPaise += split.cgst;
        sgstTotalPaise += split.sgst;
        utgstTotalPaise += split.utgst;
        igstTotalPaise += split.igst;
        addToBucket(fixedBps, ancTaxable, split);
      }
    } else {
      const ancTotalNet = lines.reduce((sum, l) => sum + (l.netPaise > 0 ? l.netPaise : 0), 0);
      const lastAncIdx = lines.reduce((last, l) => (l.netPaise > 0 ? l.index : last), -1);
      let ancAcc = 0;

      for (const line of lines) {
        if (line.netPaise <= 0) continue;
        const slice =
          line.index === lastAncIdx
            ? Math.max(0, ancillaryPaise - ancAcc)
            : Math.floor((ancillaryPaise * line.netPaise) / ancTotalNet);
        if (line.index !== lastAncIdx) ancAcc += slice;
        if (slice > 0 && line.rateBps > 0) {
          const ancTaxable = shippingTaxInclusive
            ? Math.round((slice * 10000) / (10000 + line.rateBps))
            : slice;
          const ancTax = shippingTaxInclusive
            ? slice - ancTaxable
            : Math.round((ancTaxable * line.rateBps) / 10000);
          if (!shippingTaxInclusive) exclusiveTaxPaise += ancTax;
          const split = splitTaxPaise(ancTax, supplyType);
          shippingTaxablePaise += ancTaxable;
          shippingTaxPaise += ancTax;
          taxableTotalPaise += ancTaxable;
          cgstTotalPaise += split.cgst;
          sgstTotalPaise += split.sgst;
          utgstTotalPaise += split.utgst;
          igstTotalPaise += split.igst;
          addToBucket(line.rateBps, ancTaxable, split);
        }
      }
    }
  }

  const rawPayablePaise = Math.max(
    0,
    subtotalPaise - discountPaise + ancillaryPaise + exclusiveTaxPaise,
  );
  const grandTotalPaise = enableRoundOff
    ? Math.round(rawPayablePaise / 100) * 100
    : rawPayablePaise;
  const roundOffPaise = grandTotalPaise - rawPayablePaise;

  const taxSummary = Array.from(buckets.values())
    .sort((a, b) => a.rate_bps - b.rate_bps)
    .map((b) => ({
      rate_bps: b.rate_bps,
      rate_pct: b.rate_pct,
      taxable_value: fromPaise(b.taxable_paise),
      cgst_amount: fromPaise(b.cgst_paise),
      sgst_amount: fromPaise(b.sgst_paise),
      utgst_amount: fromPaise(b.utgst_paise),
      igst_amount: fromPaise(b.igst_paise),
      tax_amount: fromPaise(b.cgst_paise + b.sgst_paise + b.utgst_paise + b.igst_paise),
    }));

  return {
    lines,
    subtotal: fromPaise(subtotalPaise),
    discount_amount: fromPaise(discountPaise),
    shipping_amount: fromPaise(shippingPaise),
    cod_fee: fromPaise(codFeePaise),
    tax_configured: isGstConfirmed,
    gst_registration_mode: gstMode,
    place_of_supply_supported: placeSupported,
    supply_type: supplyType,
    taxable_value: fromPaise(taxableTotalPaise),
    cgst_amount: fromPaise(cgstTotalPaise),
    sgst_amount: fromPaise(sgstTotalPaise),
    utgst_amount: fromPaise(utgstTotalPaise),
    igst_amount: fromPaise(igstTotalPaise),
    tax_amount: fromPaise(cgstTotalPaise + sgstTotalPaise + utgstTotalPaise + igstTotalPaise),
    shipping_taxable_amount: fromPaise(shippingTaxablePaise),
    shipping_tax_amount: fromPaise(shippingTaxPaise),
    round_off_amount: fromPaise(roundOffPaise),
    tax_summary: taxSummary,
    grand_total: fromPaise(grandTotalPaise),
  };
}
