import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Lock, MapPin, ShieldCheck, Tag, Truck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useCart } from '@/hooks/useCart';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useToast } from '@/hooks/useToast';
import { AddressSchema, EmailSchema, OptionalGstinSchema } from '@/lib/schemas';
import { getAvailablePaymentMethods } from '@/lib/paymentAdapter';
import { INDIAN_STATES } from '@/utils/indianStates';
import { formatPrice } from '@/utils/price';
import {
  calculateStorefrontQuote,
  fetchCustomerAddresses,
  placeCodOrder,
} from '@/services/storefrontService';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `vsp_${crypto.randomUUID()}`;
  }
  return `vsp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Single-page Guest & Signed-in Indian COD Checkout (/checkout).
 */
export function CheckoutPage() {
  const navigate = useNavigate();
  const { user, customerProfile } = useAuth();
  const { items, couponCode, setCouponCode, clearCart } = useCart();
  const { indianStates, store } = useStoreConfig();
  const { pushToast } = useToast();

  const stateOptions = indianStates.length
    ? indianStates.map((s) => s.name)
    : INDIAN_STATES.map((s) => s.name);

  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('custom');

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');

  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Maharashtra');
  const [pincode, setPincode] = useState('');

  const [sameBilling, setSameBilling] = useState(true);
  const [billingName, setBillingName] = useState('');
  const [billingLine1, setBillingLine1] = useState('');
  const [billingCity, setBillingCity] = useState('');
  const [billingState, setBillingState] = useState('Maharashtra');
  const [billingPincode, setBillingPincode] = useState('');

  const [orderNotes, setOrderNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [promoInput, setPromoInput] = useState(couponCode || '');
  const [promoOpen, setPromoOpen] = useState(Boolean(couponCode));

  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [placing, setPlacing] = useState(false);
  const [idempotencyKey] = useState(() => makeIdempotencyKey());

  // Pre-fill signed-in patron profile and saved addresses
  useEffect(() => {
    if (user?.email) setEmail((prev) => prev || user.email);
    if (customerProfile?.full_name) setFullName((prev) => prev || customerProfile.full_name);
    if (customerProfile?.phone) setPhone((prev) => prev || customerProfile.phone);
    if (customerProfile?.gstin) setGstin((prev) => prev || customerProfile.gstin);
  }, [user, customerProfile]);

  useEffect(() => {
    if (!user) return;
    fetchCustomerAddresses()
      .then((list) => {
        setSavedAddresses(list);
        const def = list.find((a) => a.is_default) || list[0];
        if (def) {
          setSelectedAddressId(def.id);
          setFullName((prev) => prev || def.recipient_name || '');
          setPhone((prev) => prev || def.phone || '');
          setAddressLine1(def.address_line1 || '');
          setAddressLine2(def.address_line2 || '');
          setCity(def.city || '');
          setStateName(def.state || 'Maharashtra');
          setPincode(def.pincode || '');
        }
      })
      .catch(() => {});
  }, [user]);

  function applySavedAddress(addr) {
    setSelectedAddressId(addr.id);
    setFullName(addr.recipient_name || fullName);
    setPhone(addr.phone || phone);
    setAddressLine1(addr.address_line1 || '');
    setAddressLine2(addr.address_line2 || '');
    setCity(addr.city || '');
    setStateName(addr.state || 'Maharashtra');
    setPincode(addr.pincode || '');
  }

  // Refresh server quote on cart/coupon/state/pincode/payment changes
  useEffect(() => {
    if (items.length === 0) {
      setQuote(null);
      return;
    }
    let active = true;
    setQuoteLoading(true);
    setQuoteError(null);
    calculateStorefrontQuote({
      items: items.map((x) => ({ variant_id: x.variant_id, quantity: x.quantity })),
      couponCode: couponCode || null,
      shippingState: stateName || null,
      pincode: pincode || null,
      paymentMethod,
    })
      .then((res) => {
        if (active) setQuote(res);
      })
      .catch((err) => {
        if (active) {
          setQuote(null);
          const msg = String(err?.message || '');
          if (msg.includes('digest(') || msg.includes('gen_random_bytes')) {
            setQuoteError(
              'Checkout requires updating Sections 39–40 of database/database_setup.sql in Supabase SQL Editor (fixes Postgres pgcrypto digest lookup).',
            );
          } else if (msg.includes('v_coupon')) {
            setQuoteError(
              'Live server quote requires running the updated Section 39 calculate_storefront_quote SQL in Supabase SQL Editor (fixes empty coupon error).',
            );
          } else {
            setQuoteError(msg || 'Unable to compute server order quote right now.');
          }
        }
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });
    return () => {
      active = false;
    };
  }, [items, couponCode, stateName, pincode, paymentMethod]);

  const fallbackSubtotal = useMemo(
    () =>
      items.reduce(
        (sum, item) => sum + Number(item.unit_price || 0) * Number(item.quantity || 0),
        0,
      ),
    [items],
  );

  function failCheckout(message) {
    setFormError(message);
    pushToast(message, 'error');
  }

  async function handlePlaceOrder(e) {
    e.preventDefault();
    if (items.length === 0) return;
    setFormError(null);

    const parsedEmail = EmailSchema.safeParse(email);
    if (!parsedEmail.success) {
      failCheckout(parsedEmail.error.issues[0]?.message || 'Enter a valid email.');
      return;
    }

    const parsedShipping = AddressSchema.safeParse({
      recipient_name: fullName,
      phone,
      address_line1: addressLine1,
      address_line2: addressLine2,
      city,
      state: stateName,
      pincode,
    });
    if (!parsedShipping.success) {
      failCheckout(parsedShipping.error.issues[0]?.message || 'Check delivery address fields.');
      return;
    }

    const parsedGstin = OptionalGstinSchema.safeParse(gstin);
    if (!parsedGstin.success) {
      failCheckout(parsedGstin.error.issues[0]?.message || 'Invalid GSTIN format.');
      return;
    }

    let billingPayload = { ...parsedShipping.data };
    if (!sameBilling) {
      const parsedBilling = AddressSchema.safeParse({
        recipient_name: billingName || fullName,
        phone,
        address_line1: billingLine1,
        city: billingCity,
        state: billingState,
        pincode: billingPincode,
      });
      if (!parsedBilling.success) {
        failCheckout(parsedBilling.error.issues[0]?.message || 'Check billing address fields.');
        return;
      }
      billingPayload = parsedBilling.data;
    }

    if (paymentMethod !== 'cod') {
      failCheckout('Please select Cash on Delivery. Online payment is not yet active.');
      return;
    }

    if (!codAllowed) {
      failCheckout('Cash on Delivery is currently disabled in Store Shipping Settings.');
      return;
    }

    setPlacing(true);
    try {
      const res = await placeCodOrder({
        idempotencyKey,
        quoteHash: quote?.quote_hash || null,
        customer: {
          email: parsedEmail.data,
          full_name: parsedShipping.data.recipient_name,
          phone: parsedShipping.data.phone,
          gstin: parsedGstin.data || null,
        },
        shippingAddress: parsedShipping.data,
        billingAddress: billingPayload,
        items: items.map((x) => ({ variant_id: x.variant_id, quantity: x.quantity })),
        couponCode: couponCode || null,
        notes: orderNotes.trim() || null,
      });

      const receipt = {
        order_number: res.order_number,
        order_id: res.order_id,
        total_amount: res.total_amount,
        guest_access_token: res.guest_access_token || null,
        payment_method: 'cod',
        email: parsedEmail.data,
        placed_at: new Date().toISOString(),
      };
      try {
        window.sessionStorage.setItem(
          `vespera_last_order_${res.order_number}`,
          JSON.stringify(receipt),
        );
      } catch {
        // Ignore storage errors
      }

      clearCart();
      navigate(`/order-confirmed/${encodeURIComponent(res.order_number)}`, { state: receipt });
    } catch (err) {
      failCheckout(err.message || 'Unable to place order. Please review your summary.');
      // Refresh quote cleanly in case stock/prices changed
      try {
        const latest = await calculateStorefrontQuote({
          items: items.map((x) => ({ variant_id: x.variant_id, quantity: x.quantity })),
          couponCode: couponCode || null,
          shippingState: stateName || null,
          pincode: pincode || null,
          paymentMethod,
        });
        setQuote(latest);
      } catch {
        // Ignore refresh error
      }
    } finally {
      setPlacing(false);
    }
  }

  if (items.length === 0) {
    return (
      <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-16 text-center space-y-4">
        <RouteMeta title="Checkout" noindex />
        <h1 className="font-serif text-4xl text-sf-ink-900">Your shopping bag is empty</h1>
        <p className="text-sm text-sf-ink-600">Add a Vespera fragrance before proceeding to checkout.</p>
        <StoreButton to="/shop">Explore Collection</StoreButton>
      </section>
    );
  }

  const paymentMethods = getAvailablePaymentMethods();
  const codAllowed = quote ? Boolean(quote.cod_available) : true;

  return (
    <section className="mx-auto max-w-[1280px] px-5 md:px-8 xl:px-16 py-10 md:py-14 space-y-8">
      <RouteMeta title="Checkout" description="Complete your Vespera fragrance order." noindex />

      <div className="border-b border-cream-300 pb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sf-gold-700">
            Secure India D2C Checkout
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-medium text-sf-ink-900">Checkout</h1>
        </div>
        {!user && (
          <Link to="/sign-in" state={{ from: '/checkout' }} className="text-xs font-medium text-forest-800 hover:underline">
            Have an account? Sign in for saved addresses →
          </Link>
        )}
      </div>

      {quoteError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-sm border border-semantic-warning/50 bg-cream-50 p-4 text-xs text-semantic-warning"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{quoteError}</span>
        </div>
      )}

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start" noValidate>
        {/* Left: Form Sections */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. Contact */}
          <div className="rounded-md border border-cream-300 bg-cream-50 p-6 space-y-4">
            <h2 className="font-serif text-2xl font-medium text-sf-ink-900">1. Contact Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="co-email" className="text-xs font-medium text-sf-ink-900">
                  Email Address * (for order confirmation &amp; tracking)
                </label>
                <input
                  id="co-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="co-name" className="text-xs font-medium text-sf-ink-900">
                  Recipient Full Name *
                </label>
                <input
                  id="co-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="co-phone" className="text-xs font-medium text-sf-ink-900">
                  Mobile Number (+91) *
                </label>
                <input
                  id="co-phone"
                  type="tel"
                  required
                  placeholder="+91 9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 2. Delivery Address */}
          <div className="rounded-md border border-cream-300 bg-cream-50 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-2xl font-medium text-sf-ink-900">
                2. Delivery Address (India)
              </h2>
              <MapPin className="h-4 w-4 text-sf-gold-700" aria-hidden="true" />
            </div>

            {savedAddresses.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-sf-ink-600">Saved Addresses</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {savedAddresses.map((addr) => (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => applySavedAddress(addr)}
                      className={`text-left rounded-sm border p-3 text-xs transition-colors ${
                        selectedAddressId === addr.id
                          ? 'border-forest-800 bg-white ring-1 ring-forest-800'
                          : 'border-cream-300 bg-white hover:border-forest-600'
                      }`}
                    >
                      <p className="font-semibold text-sf-ink-900">
                        {addr.label || 'Saved'} — {addr.recipient_name}
                      </p>
                      <p className="text-sf-ink-600 truncate">
                        {addr.address_line1}, {addr.city} ({addr.pincode})
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="co-line1" className="text-xs font-medium text-sf-ink-900">
                House / Flat / Building &amp; Street *
              </label>
              <input
                id="co-line1"
                type="text"
                required
                value={addressLine1}
                onChange={(e) => {
                  setSelectedAddressId('custom');
                  setAddressLine1(e.target.value);
                }}
                className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="co-line2" className="text-xs font-medium text-sf-ink-900">
                Area / Landmark (Optional)
              </label>
              <input
                id="co-line2"
                type="text"
                value={addressLine2}
                onChange={(e) => setAddressLine2(e.target.value)}
                className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label htmlFor="co-city" className="text-xs font-medium text-sf-ink-900">
                  City *
                </label>
                <input
                  id="co-city"
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="co-state" className="text-xs font-medium text-sf-ink-900">
                  State / UT *
                </label>
                <select
                  id="co-state"
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                >
                  {stateOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="co-pincode" className="text-xs font-medium text-sf-ink-900">
                  6-Digit PIN Code *
                </label>
                <input
                  id="co-pincode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder="400001"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900 tabular-nums focus:border-forest-800 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-cream-300">
              <label className="inline-flex items-center gap-2 text-xs text-sf-ink-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sameBilling}
                  onChange={(e) => setSameBilling(e.target.checked)}
                  className="accent-forest-800"
                />
                <span>Billing address matches delivery address</span>
              </label>

              <div className="space-y-1">
                <label htmlFor="co-gstin" className="text-xs font-medium text-sf-ink-900">
                  Business GSTIN (Optional)
                </label>
                <input
                  id="co-gstin"
                  type="text"
                  placeholder="29ABCDE1234F1Z5"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  className="h-10 w-full rounded-sm border border-cream-300 bg-white px-3 text-xs text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                />
              </div>
            </div>

            {!sameBilling && (
              <div className="rounded-sm border border-cream-300 bg-white p-4 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-sf-gold-700">
                  Separate Billing Address
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="Billing recipient / company name *"
                    value={billingName}
                    onChange={(e) => setBillingName(e.target.value)}
                    className="h-10 rounded-sm border border-cream-300 px-3 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Billing PIN code *"
                    maxLength={6}
                    value={billingPincode}
                    onChange={(e) => setBillingPincode(e.target.value)}
                    className="h-10 rounded-sm border border-cream-300 px-3 text-sm tabular-nums"
                  />
                  <input
                    type="text"
                    placeholder="Billing street address *"
                    value={billingLine1}
                    onChange={(e) => setBillingLine1(e.target.value)}
                    className="h-10 sm:col-span-2 rounded-sm border border-cream-300 px-3 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Billing city *"
                    value={billingCity}
                    onChange={(e) => setBillingCity(e.target.value)}
                    className="h-10 rounded-sm border border-cream-300 px-3 text-sm"
                  />
                  <select
                    value={billingState}
                    onChange={(e) => setBillingState(e.target.value)}
                    className="h-10 rounded-sm border border-cream-300 bg-white px-3 text-sm"
                  >
                    {stateOptions.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="co-notes" className="text-xs font-medium text-sf-ink-900">
                Delivery Note or Gift Message (Optional)
              </label>
              <textarea
                id="co-notes"
                rows={2}
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Complimentary handwritten card text or gate instructions..."
                className="w-full rounded-sm border border-cream-300 bg-white px-3 py-2 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none"
              />
            </div>
          </div>

          {/* 3. Payment Method */}
          <div className="rounded-md border border-cream-300 bg-cream-50 p-6 space-y-4">
            <h2 className="font-serif text-2xl font-medium text-sf-ink-900">3. Payment Method</h2>

            <div className="space-y-3">
              {paymentMethods.map((pm) => {
                const disabled = pm.id === 'razorpay' ? !pm.isConfigured : !codAllowed;
                return (
                  <label
                    key={pm.id}
                    className={`flex items-start gap-3 rounded-sm border p-4 cursor-pointer transition-colors ${
                      paymentMethod === pm.id && !disabled
                        ? 'border-forest-800 bg-white ring-1 ring-forest-800'
                        : 'border-cream-300 bg-white'
                    } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      value={pm.id}
                      checked={paymentMethod === pm.id}
                      disabled={disabled}
                      onChange={() => setPaymentMethod(pm.id)}
                      className="mt-1 accent-forest-800"
                    />
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-sf-ink-900">{pm.label}</p>
                      <p className="text-xs text-sf-ink-600">{pm.description}</p>
                      {pm.id === 'cod' && !codAllowed && (
                        <p className="text-xs font-medium text-semantic-error">
                          Cash on Delivery is currently disabled in active shipping rules.
                        </p>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Order Review Summary */}
        <aside className="lg:col-span-5 space-y-5 rounded-md border border-cream-300 bg-cream-50 p-6 lg:sticky lg:top-24">
          <h2 className="font-serif text-2xl font-medium text-sf-ink-900">Order Review</h2>

          <ul className="divide-y divide-cream-200 max-h-64 overflow-y-auto pr-1">
            {items.map((item) => {
              const line = quote?.lines?.find((l) => l.variant_id === item.variant_id);
              const unitPrice = line ? Number(line.unit_price) : Number(item.unit_price);
              return (
                <li key={item.variant_id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-sf-ink-900 truncate">{item.product_name}</p>
                    <p className="text-xs text-sf-ink-600">
                      {item.variant_name} × {item.quantity}
                    </p>
                  </div>
                  <p className="font-semibold text-sf-ink-900 tabular-nums shrink-0">
                    {formatPrice(unitPrice * item.quantity)}
                  </p>
                </li>
              );
            })}
          </ul>

          {/* Optional Inline Coupon Code */}
          <div className="border-t border-cream-300 pt-4 space-y-2.5">
            {!promoOpen && !couponCode ? (
              <button
                type="button"
                onClick={() => setPromoOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-forest-800 hover:underline"
              >
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Have a promo code? (Optional)</span>
              </button>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Promo code"
                  placeholder="Promo code (optional)"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  className="h-10 flex-1 rounded-pill border border-cream-300 bg-white px-4 text-xs uppercase tracking-wider"
                />
                <button
                  type="button"
                  onClick={() => setCouponCode(promoInput.trim().toUpperCase())}
                  className="h-10 rounded-pill border border-forest-800 px-4 text-xs font-semibold text-forest-800 hover:bg-forest-800 hover:text-cream-50"
                >
                  Apply
                </button>
                {(couponCode || promoInput) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPromoInput('');
                      setCouponCode('');
                      setPromoOpen(false);
                    }}
                    className="h-10 rounded-pill px-2.5 text-xs text-sf-ink-600 hover:text-semantic-error"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}

            {quote?.coupon_message && (
              <p
                role="status"
                className={`flex items-center gap-1.5 text-xs ${
                  quote.coupon_valid ? 'text-semantic-success' : 'text-semantic-error'
                }`}
              >
                {quote.coupon_valid ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{quote.coupon_message}</span>
              </p>
            )}
          </div>

          {/* Totals */}
          <dl className="space-y-2 border-t border-cream-300 pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-sf-ink-600">Subtotal {quoteLoading ? '(refreshing…)' : ''}</dt>
              <dd className="tabular-nums font-medium">
                {formatPrice(quote ? quote.subtotal : fallbackSubtotal)}
              </dd>
            </div>
            {quote && Number(quote.discount_amount) > 0 && (
              <div className="flex justify-between text-semantic-success">
                <dt>Promo Discount</dt>
                <dd className="tabular-nums">−{formatPrice(quote.discount_amount)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-sf-ink-600">Shipping ({stateName})</dt>
              <dd className="tabular-nums font-medium">
                {quote
                  ? Number(quote.shipping_amount) === 0
                    ? 'Complimentary'
                    : formatPrice(quote.shipping_amount)
                  : 'Calculated live'}
              </dd>
            </div>
            {quote && Number(quote.cod_fee) > 0 && (
              <div className="flex justify-between">
                <dt className="text-sf-ink-600">COD Handling Fee</dt>
                <dd className="tabular-nums">{formatPrice(quote.cod_fee)}</dd>
              </div>
            )}
            {quote?.tax_configured ? (
              quote?.gst_registration_mode && quote.gst_registration_mode !== 'regular' ? (
                <div className="flex justify-between text-xs text-sf-ink-600">
                  <dt>Tax Treatment</dt>
                  <dd>Bill of Supply (No GST charged)</dd>
                </div>
              ) : (
                <>
                  {Number(quote?.taxable_value || 0) > 0 && (
                    <div className="flex justify-between text-xs text-sf-ink-600">
                      <dt>Taxable Value</dt>
                      <dd className="tabular-nums">{formatPrice(quote.taxable_value)}</dd>
                    </div>
                  )}
                  {Number(quote.igst_amount) > 0 ? (
                    <div className="flex justify-between text-xs text-sf-ink-600">
                      <dt>IGST (Inter-state)</dt>
                      <dd className="tabular-nums">{formatPrice(quote.igst_amount)}</dd>
                    </div>
                  ) : Number(quote.utgst_amount) > 0 ? (
                    <>
                      <div className="flex justify-between text-xs text-sf-ink-600">
                        <dt>CGST (Union Territory)</dt>
                        <dd className="tabular-nums">{formatPrice(quote.cgst_amount)}</dd>
                      </div>
                      <div className="flex justify-between text-xs text-sf-ink-600">
                        <dt>UTGST (Union Territory)</dt>
                        <dd className="tabular-nums">{formatPrice(quote.utgst_amount)}</dd>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between text-xs text-sf-ink-600">
                        <dt>CGST (Intra-state)</dt>
                        <dd className="tabular-nums">{formatPrice(quote.cgst_amount || 0)}</dd>
                      </div>
                      <div className="flex justify-between text-xs text-sf-ink-600">
                        <dt>SGST (Intra-state)</dt>
                        <dd className="tabular-nums">{formatPrice(quote.sgst_amount || 0)}</dd>
                      </div>
                    </>
                  )}
                  {Array.isArray(quote?.tax_summary) && quote.tax_summary.length > 1 && (
                    <div className="rounded bg-cream-200/70 p-2 text-[11px] text-sf-ink-600 space-y-0.5">
                      {quote.tax_summary.map((slab) => (
                        <div key={slab.rate_bps} className="flex justify-between">
                          <span>GST Slab {slab.rate_pct}%</span>
                          <span className="tabular-nums">{formatPrice(slab.tax_amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )
            ) : (
              <div className="flex justify-between text-xs text-sf-ink-400">
                <dt>GST Breakdown</dt>
                <dd>Pending tax confirmation</dd>
              </div>
            )}
            {quote && Number(quote.round_off_amount || 0) !== 0 && (
              <div className="flex justify-between text-xs text-sf-ink-600">
                <dt>Round-off</dt>
                <dd className="tabular-nums">
                  {Number(quote.round_off_amount) > 0 ? '+' : ''}
                  {formatPrice(quote.round_off_amount)}
                </dd>
              </div>
            )}
            <div className="flex justify-between border-t border-cream-300 pt-3 text-base font-semibold text-sf-ink-900">
              <dt>Grand Total (INR)</dt>
              <dd className="tabular-nums">
                {formatPrice(quote ? quote.grand_total : fallbackSubtotal)}
              </dd>
            </div>
          </dl>

          {store?.dispatch_time_text && (
            <p className="flex items-center gap-1.5 text-xs text-sf-ink-600">
              <Truck className="h-4 w-4 text-forest-800 shrink-0" aria-hidden="true" />
              <span>{store.dispatch_time_text}</span>
            </p>
          )}

          {quote?.place_of_supply_supported === false && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-sm border border-semantic-error/30 bg-semantic-error/10 p-3 text-xs text-semantic-error"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Delivery is currently supported only within Indian states and Union Territories.
              </span>
            </p>
          )}

          {!codAllowed && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-sm border border-semantic-error/30 bg-semantic-error/10 p-3 text-xs text-semantic-error"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Cash on Delivery is currently disabled in Store Shipping Settings. Enable COD in
                Admin → Shipping to accept orders.
              </span>
            </p>
          )}

          {quoteError && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-sm border border-semantic-error/30 bg-semantic-error/10 p-3 text-xs text-semantic-error"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{quoteError}</span>
            </p>
          )}

          {formError && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-sm border border-semantic-error/30 bg-semantic-error/10 p-3 text-xs text-semantic-error"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </p>
          )}

          <StoreButton
            type="submit"
            fullWidth
            size="lg"
            loading={placing}
            disabled={
              !codAllowed ||
              quote?.place_of_supply_supported === false ||
              Boolean(quote?.has_stock_issue) ||
              Boolean(quote?.maintenance_mode) ||
              Boolean(quoteError)
            }
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>Place Cash on Delivery Order</span>
          </StoreButton>

          <p className="flex items-center justify-center gap-1.5 text-xs text-sf-ink-400">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Protected by single-use server quote verification</span>
          </p>
        </aside>
      </form>
    </section>
  );
}
