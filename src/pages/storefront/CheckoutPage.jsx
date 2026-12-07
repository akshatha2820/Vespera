import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  CreditCard,
  Lock,
  MapPin,
  Plus,
  ShieldCheck,
  Tag,
  Trash2,
  Truck,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useCart } from '@/hooks/useCart';
import { useOnlinePaymentFlow } from '@/hooks/useOnlinePaymentFlow';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useToast } from '@/hooks/useToast';
import { AddressSchema, EmailSchema, OptionalGstinSchema } from '@/lib/schemas';
import {
  loadGuestSavedAddresses,
  removeGuestSavedAddress,
  upsertGuestSavedAddress,
} from '@/lib/guestAddresses';
import {
  createOnlineOrderReservation,
  getAvailablePaymentMethods,
  isOnlinePaymentEnabled,
} from '@/lib/paymentAdapter';
import { INDIAN_STATES } from '@/utils/indianStates';
import { formatPrice } from '@/utils/price';
import {
  calculateStorefrontQuote,
  cancelPendingOnlineOrder,
  ensureCustomerProfile,
  fetchCustomerAddresses,
  fetchCustomerOrderDetail,
  placeCodOrder,
  saveCustomerAddress,
  trackOrderPublic,
} from '@/services/storefrontService';
import { OnlinePaymentStatusPanel } from '@/components/storefront/OnlinePaymentStatusPanel';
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
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, customerProfile, refreshCustomerProfile } = useAuth();
  const { items, couponCode, setCouponCode, clearCart } = useCart();
  const { indianStates, store, paymentOptions, brand } = useStoreConfig();
  const { pushToast } = useToast();

  const storeConfigSlice = useMemo(() => ({ payment_options: paymentOptions }), [paymentOptions]);
  const onlineEnabled = isOnlinePaymentEnabled(storeConfigSlice);
  const allPaymentMethods = useMemo(
    () => getAvailablePaymentMethods(storeConfigSlice),
    [storeConfigSlice],
  );
  const paymentMethods = useMemo(
    () => allPaymentMethods.filter((pm) => pm.id === 'cod' || pm.isConfigured),
    [allPaymentMethods],
  );

  const stateOptions = indianStates.length
    ? indianStates.map((s) => s.name)
    : INDIAN_STATES.map((s) => s.name);

  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('custom');
  const [saveAddressForFuture, setSaveAddressForFuture] = useState(true);
  const [addressLabel, setAddressLabel] = useState('Home');
  const [saveAsDefaultAddress, setSaveAsDefaultAddress] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressSaveError, setAddressSaveError] = useState(null);
  const [invalidAddressField, setInvalidAddressField] = useState(null);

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
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey());
  const [pendingOnlineOrder, setPendingOnlineOrder] = useState(() => {
    try {
      const raw = window.sessionStorage.getItem('vespera_active_online_order');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const handleFetchOrderStatus = useCallback(
    async (ctx) => {
      const ordNum = ctx?.orderNumber || pendingOnlineOrder?.order_number;
      const gTok = ctx?.guestToken ?? pendingOnlineOrder?.guest_access_token;
      if (!ordNum) return null;
      if (gTok) {
        return trackOrderPublic({ orderNumber: ordNum, token: gTok });
      }
      if (user) {
        return fetchCustomerOrderDetail(ordNum);
      }
      return null;
    },
    [pendingOnlineOrder, user],
  );

  const handleOnlineConfirmed = useCallback(
    (_confirmRes, ctx) => {
      const baseReceipt = pendingOnlineOrder || {};
      const ordNum = ctx?.orderNumber || baseReceipt.order_number;
      if (!ordNum) return;
      const finalReceipt = {
        ...baseReceipt,
        order_id: ctx?.orderId || baseReceipt.order_id,
        order_number: ordNum,
        guest_access_token: ctx?.guestToken ?? baseReceipt.guest_access_token ?? null,
        payment_method: 'razorpay',
        payment_status: 'paid',
      };
      try {
        window.sessionStorage.setItem(
          `vespera_last_order_${ordNum}`,
          JSON.stringify(finalReceipt),
        );
        window.sessionStorage.removeItem('vespera_active_online_order');
      } catch {
        // Ignore storage errors
      }
      setPendingOnlineOrder(null);
      clearCart();
      navigate(`/order-confirmed/${encodeURIComponent(ordNum)}`, { state: finalReceipt });
    },
    [clearCart, navigate, pendingOnlineOrder],
  );

  const paymentFlow = useOnlinePaymentFlow({
    reservationExpiresAt: pendingOnlineOrder?.reservation_expires_at || null,
    onFetchOrderStatus: handleFetchOrderStatus,
    onConfirmed: handleOnlineConfirmed,
    enabledMethods: paymentOptions?.enabled_methods || null,
    brandName: brand?.brand_name || 'Vespera',
  });

  // Keep payment method aligned with enabled methods
  useEffect(() => {
    const codAllowedNow = quote ? Boolean(quote.cod_available) : true;
    if (paymentMethod === 'razorpay' && !onlineEnabled) {
      setPaymentMethod('cod');
    } else if (paymentMethod === 'cod' && !codAllowedNow && onlineEnabled) {
      setPaymentMethod('razorpay');
    }
  }, [onlineEnabled, paymentMethod, quote]);

  // Verify redirect callback return (?verify_order=...&razorpay_payment_id=...)
  useEffect(() => {
    const verifyOrderId = searchParams.get('verify_order');
    const rzpPaymentId = searchParams.get('razorpay_payment_id');
    const rzpOrderId = searchParams.get('razorpay_order_id');
    const rzpSignature = searchParams.get('razorpay_signature');
    if (!verifyOrderId) return;

    const guestTok =
      pendingOnlineOrder?.order_id === verifyOrderId
        ? pendingOnlineOrder.guest_access_token
        : null;

    setSearchParams({}, { replace: true });
    if (rzpPaymentId && rzpOrderId && rzpSignature) {
      void paymentFlow.verifyPayment({
        orderId: verifyOrderId,
        orderNumber: pendingOnlineOrder?.order_number,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        razorpaySignature: rzpSignature,
        guestToken: guestTok,
      });
    } else if (pendingOnlineOrder?.order_id === verifyOrderId) {
      paymentFlow.setPhase('pending');
      paymentFlow.startPolling({
        orderId: verifyOrderId,
        orderNumber: pendingOnlineOrder.order_number,
        guestToken: guestTok,
      });
    }
  }, [paymentFlow, pendingOnlineOrder, searchParams, setSearchParams]);

  // Pre-fill signed-in patron profile and saved addresses
  useEffect(() => {
    if (user?.email) setEmail((prev) => prev || user.email);
    if (customerProfile?.full_name) setFullName((prev) => prev || customerProfile.full_name);
    if (customerProfile?.phone) setPhone((prev) => prev || customerProfile.phone);
    if (customerProfile?.gstin) setGstin((prev) => prev || customerProfile.gstin);
  }, [user, customerProfile]);

  useEffect(() => {
    if (!user) {
      const guestList = loadGuestSavedAddresses();
      setSavedAddresses(guestList);
      if (guestList.length > 0) {
        const def = guestList.find((a) => a.is_default) || guestList[0];
        setSelectedAddressId(def.id);
        setFullName((prev) => prev || def.recipient_name || '');
        setPhone((prev) => prev || def.phone || '');
        setAddressLine1(def.address_line1 || '');
        setAddressLine2(def.address_line2 || '');
        setCity(def.city || '');
        setStateName(def.state || 'Maharashtra');
        setPincode(def.pincode || '');
        setSaveAddressForFuture(false);
      } else {
        setSaveAddressForFuture(true);
        setSaveAsDefaultAddress(true);
      }
      return;
    }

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
          setSaveAddressForFuture(false);
        } else {
          setSaveAddressForFuture(true);
          setSaveAsDefaultAddress(true);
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
    setSaveAddressForFuture(false);
  }

  function clearAddressValidation() {
    if (addressSaveError) setAddressSaveError(null);
    if (invalidAddressField) setInvalidAddressField(null);
  }

  function markCustomAddress() {
    clearAddressValidation();
    if (selectedAddressId !== 'custom') {
      setSelectedAddressId('custom');
      setSaveAddressForFuture(true);
    }
  }

  function getShippingFormSnapshot() {
    const readDom = (id, stateVal) => {
      if (stateVal && String(stateVal).trim()) return stateVal;
      if (typeof document !== 'undefined') {
        const el = document.getElementById(id);
        if (el && typeof el.value === 'string' && el.value.trim()) {
          return el.value;
        }
      }
      return stateVal;
    };
    const nextName = readDom('co-name', fullName);
    const nextPhone = readDom('co-phone', phone);
    const nextLine1 = readDom('co-line1', addressLine1);
    const nextLine2 = readDom('co-line2', addressLine2);
    const nextCity = readDom('co-city', city);
    const nextState = readDom('co-state', stateName);
    const nextPincode = readDom('co-pincode', pincode);
    if (nextName !== fullName) setFullName(nextName);
    if (nextPhone !== phone) setPhone(nextPhone);
    if (nextLine1 !== addressLine1) setAddressLine1(nextLine1);
    if (nextLine2 !== addressLine2) setAddressLine2(nextLine2);
    if (nextCity !== city) setCity(nextCity);
    if (nextState !== stateName) setStateName(nextState);
    if (nextPincode !== pincode) setPincode(nextPincode);
    return {
      recipient_name: nextName,
      phone: nextPhone,
      address_line1: nextLine1,
      address_line2: nextLine2,
      city: nextCity,
      state: nextState,
      pincode: nextPincode,
    };
  }

  function focusInvalidAddressField(issuePath) {
    const fieldMap = {
      recipient_name: 'co-name',
      phone: 'co-phone',
      address_line1: 'co-line1',
      city: 'co-city',
      state: 'co-state',
      pincode: 'co-pincode',
    };
    const fieldKey = issuePath?.[0];
    setInvalidAddressField(fieldKey || null);
    const targetId = fieldMap[fieldKey];
    if (targetId && typeof document !== 'undefined') {
      const el = document.getElementById(targetId);
      el?.focus?.();
    }
  }

  function startNewAddressEntry() {
    clearAddressValidation();
    setSelectedAddressId('custom');
    setAddressLine1('');
    setAddressLine2('');
    setCity('');
    setPincode('');
    setAddressLabel('Home');
    setSaveAddressForFuture(true);
    setSaveAsDefaultAddress(savedAddresses.length === 0);
  }

  async function persistCurrentDeliveryAddress({ silent = false, showSuccessToast = true } = {}) {
    clearAddressValidation();
    const snapshot = getShippingFormSnapshot();
    const parsed = AddressSchema.safeParse({
      label: addressLabel?.trim() || 'Home',
      ...snapshot,
      is_default: saveAsDefaultAddress || savedAddresses.length === 0,
    });
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const msg = firstIssue?.message || 'Complete delivery address fields before saving.';
      if (!silent) {
        setAddressSaveError(msg);
        focusInvalidAddressField(firstIssue?.path);
        pushToast(msg, 'error');
      }
      return null;
    }

    const wantsDefault = Boolean(saveAsDefaultAddress || savedAddresses.length === 0);

    if (!user) {
      const { saved, list } = upsertGuestSavedAddress({
        ...parsed.data,
        label: addressLabel?.trim() || 'Home',
        is_default: wantsDefault,
      });
      setSavedAddresses(list);
      setSelectedAddressId(saved.id);
      setSaveAddressForFuture(false);
      if (showSuccessToast) {
        pushToast('Address saved on this browser for faster checkout.', 'success');
      }
      return saved;
    }

    let customerId = customerProfile?.id || null;
    if (!customerId) {
      const synced =
        (typeof refreshCustomerProfile === 'function' ? await refreshCustomerProfile() : null) ||
        (await ensureCustomerProfile({
          full_name: parsed.data.recipient_name,
          phone: parsed.data.phone,
        }));
      customerId = synced?.id || null;
    }

    if (!customerId) {
      if (!silent) {
        pushToast('Unable to save address right now. You can still place your order.', 'error');
      }
      return null;
    }

    const saved = await saveCustomerAddress({
      customer_id: customerId,
      ...parsed.data,
      label: addressLabel?.trim() || 'Home',
      is_default: wantsDefault,
    });
    const nextList = await fetchCustomerAddresses().catch(() => null);
    if (Array.isArray(nextList)) {
      setSavedAddresses(nextList);
    } else if (saved) {
      setSavedAddresses((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
    }
    if (saved?.id) {
      setSelectedAddressId(saved.id);
    }
    setSaveAddressForFuture(false);
    if (showSuccessToast) {
      pushToast('Address saved to your account.', 'success');
    }
    return saved;
  }

  async function handleSaveAddressNow() {
    setSavingAddress(true);
    try {
      await persistCurrentDeliveryAddress({ silent: false, showSuccessToast: true });
    } catch (err) {
      pushToast(err?.message || 'Unable to save address.', 'error');
    } finally {
      setSavingAddress(false);
    }
  }

  function handleRemoveGuestAddress(addressId) {
    const next = removeGuestSavedAddress(addressId);
    setSavedAddresses(next);
    if (selectedAddressId === addressId) {
      if (next[0]) {
        applySavedAddress(next[0]);
      } else {
        startNewAddressEntry();
      }
    }
    pushToast('Saved browser address removed.', 'info');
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

  async function refreshQuoteSafe(methodOverride = paymentMethod) {
    try {
      const latest = await calculateStorefrontQuote({
        items: items.map((x) => ({ variant_id: x.variant_id, quantity: x.quantity })),
        couponCode: couponCode || null,
        shippingState: stateName || null,
        pincode: pincode || null,
        paymentMethod: methodOverride,
      });
      setQuote(latest);
    } catch {
      // Ignore refresh error
    }
  }

  async function handleRetryOnlinePayment() {
    if (!pendingOnlineOrder) return;
    setFormError(null);
    setPlacing(true);
    try {
      await paymentFlow.launchCheckout({
        orderId: pendingOnlineOrder.order_id,
        orderNumber: pendingOnlineOrder.order_number,
        guestToken: pendingOnlineOrder.guest_access_token || null,
        reservationExpiresAt: pendingOnlineOrder.reservation_expires_at || null,
      });
    } catch (err) {
      failCheckout(err.message || 'Unable to launch Razorpay checkout.');
    } finally {
      setPlacing(false);
    }
  }

  async function handleCancelPendingOnline(nextMethod = null) {
    if (!pendingOnlineOrder) return;
    setPlacing(true);
    try {
      const res = await cancelPendingOnlineOrder({
        orderNumber: pendingOnlineOrder.order_number,
        token: pendingOnlineOrder.guest_access_token || null,
        reason:
          nextMethod === 'cod'
            ? 'Customer switched from unpaid Razorpay order to Cash on Delivery.'
            : 'Customer cancelled unpaid online checkout.',
      });
      if (res?.status === 'already_paid') {
        handleOnlineConfirmed(res, {
          orderId: pendingOnlineOrder.order_id,
          orderNumber: pendingOnlineOrder.order_number,
          guestToken: pendingOnlineOrder.guest_access_token || null,
        });
        return;
      }
      try {
        window.sessionStorage.removeItem('vespera_active_online_order');
      } catch {
        // Ignore storage error
      }
      setPendingOnlineOrder(null);
      paymentFlow.setPhase('idle');
      paymentFlow.setFailureReason(null);
      paymentFlow.setStatusMessage(null);
      setIdempotencyKey(makeIdempotencyKey());
      if (nextMethod === 'cod') {
        setPaymentMethod('cod');
        pushToast('Previous online hold released. You can now complete your Cash on Delivery order.', 'info');
        await refreshQuoteSafe('cod');
      } else {
        pushToast('Pending online order cancelled and stock hold released.', 'info');
        await refreshQuoteSafe();
      }
    } catch (err) {
      failCheckout(err.message || 'Unable to cancel pending online order.');
    } finally {
      setPlacing(false);
    }
  }

  function handleReplaceExpiredOrder() {
    try {
      window.sessionStorage.removeItem('vespera_active_online_order');
    } catch {
      // Ignore storage error
    }
    setPendingOnlineOrder(null);
    paymentFlow.setPhase('idle');
    paymentFlow.setFailureReason(null);
    paymentFlow.setStatusMessage(null);
    setIdempotencyKey(makeIdempotencyKey());
    void refreshQuoteSafe();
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

    clearAddressValidation();
    const shippingSnapshot = getShippingFormSnapshot();
    const parsedShipping = AddressSchema.safeParse(shippingSnapshot);
    if (!parsedShipping.success) {
      const firstIssue = parsedShipping.error.issues[0];
      const msg = firstIssue?.message || 'Check delivery address fields.';
      setAddressSaveError(msg);
      focusInvalidAddressField(firstIssue?.path);
      failCheckout(msg);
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

    if (paymentMethod === 'razorpay') {
      if (!onlineEnabled) {
        failCheckout('Online payment is not enabled yet. Please select Cash on Delivery.');
        return;
      }
      if (quote && Number(quote.grand_total || 0) <= 0) {
        failCheckout('Zero-value orders cannot be sent to Razorpay.');
        return;
      }

      if (pendingOnlineOrder && paymentFlow.phase !== 'expired') {
        await handleRetryOnlinePayment();
        return;
      }

      setPlacing(true);
      try {
        const res = await createOnlineOrderReservation({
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
          reservation_expires_at: res.reservation_expires_at || null,
          payment_method: 'razorpay',
          payment_status: 'pending',
          email: parsedEmail.data,
          placed_at: new Date().toISOString(),
        };
        setPendingOnlineOrder(receipt);
        try {
          window.sessionStorage.setItem(
            `vespera_last_order_${res.order_number}`,
            JSON.stringify(receipt),
          );
          window.sessionStorage.setItem('vespera_active_online_order', JSON.stringify(receipt));
        } catch {
          // Ignore storage errors
        }

        if (saveAddressForFuture && selectedAddressId === 'custom') {
          await persistCurrentDeliveryAddress({ silent: true, showSuccessToast: false }).catch(
            () => {},
          );
        }

        await paymentFlow.launchCheckout({
          orderId: res.order_id,
          orderNumber: res.order_number,
          guestToken: res.guest_access_token || null,
          reservationExpiresAt: res.reservation_expires_at || null,
        });
      } catch (err) {
        failCheckout(err.message || 'Unable to start online payment. Please review your summary.');
        await refreshQuoteSafe('razorpay');
      } finally {
        setPlacing(false);
      }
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
        window.sessionStorage.removeItem('vespera_active_online_order');
      } catch {
        // Ignore storage errors
      }

      if (saveAddressForFuture && selectedAddressId === 'custom') {
        await persistCurrentDeliveryAddress({ silent: true, showSuccessToast: false }).catch(
          () => {},
        );
      }

      clearCart();
      navigate(`/order-confirmed/${encodeURIComponent(res.order_number)}`, { state: receipt });
    } catch (err) {
      failCheckout(err.message || 'Unable to place order. Please review your summary.');
      await refreshQuoteSafe('cod');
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

  const codAllowed = quote ? Boolean(quote.cod_available) : true;
  const zeroValueOnlineBlocked =
    paymentMethod === 'razorpay' && quote && Number(quote.grand_total || 0) <= 0;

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
                  autoComplete="name"
                  placeholder="Aarav Mehta"
                  required
                  value={fullName}
                  onChange={(e) => {
                    clearAddressValidation();
                    setFullName(e.target.value);
                  }}
                  className={`h-11 w-full rounded-sm border bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none ${
                    invalidAddressField === 'recipient_name'
                      ? 'border-semantic-error'
                      : 'border-cream-300'
                  }`}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="co-phone" className="text-xs font-medium text-sf-ink-900">
                  Mobile Number (+91) *
                </label>
                <input
                  id="co-phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  placeholder="+91 9876543210"
                  value={phone}
                  onChange={(e) => {
                    clearAddressValidation();
                    setPhone(e.target.value);
                  }}
                  className={`h-11 w-full rounded-sm border bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none ${
                    invalidAddressField === 'phone' ? 'border-semantic-error' : 'border-cream-300'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* 2. Delivery Address */}
          <div className="rounded-md border border-cream-300 bg-cream-50 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-sf-gold-700" aria-hidden="true" />
                <h2 className="font-serif text-2xl font-medium text-sf-ink-900">
                  2. Delivery Address (India)
                </h2>
              </div>
              <div className="flex items-center gap-3">
                {savedAddresses.length > 0 && selectedAddressId !== 'custom' && (
                  <button
                    type="button"
                    onClick={startNewAddressEntry}
                    className="inline-flex items-center gap-1 rounded-pill border border-cream-300 bg-white px-3 py-1 text-xs font-medium text-sf-ink-900 hover:border-forest-800 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Use New Address</span>
                  </button>
                )}
                {user && (
                  <Link
                    to="/account/addresses"
                    className="text-xs font-medium text-forest-800 hover:underline"
                  >
                    Manage addresses →
                  </Link>
                )}
              </div>
            </div>

            {savedAddresses.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wider text-sf-ink-600">
                  {user ? 'Saved Addresses' : 'Saved Addresses (This Browser)'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {savedAddresses.map((addr) => (
                    <div
                      key={addr.id}
                      className={`relative rounded-sm border text-xs transition-colors ${
                        selectedAddressId === addr.id
                          ? 'border-forest-800 bg-white ring-1 ring-forest-800'
                          : 'border-cream-300 bg-white hover:border-forest-600'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => applySavedAddress(addr)}
                        className="w-full text-left p-3 pr-9"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-sf-ink-900">
                            {addr.label || 'Saved'} — {addr.recipient_name}
                          </span>
                          {addr.is_default && (
                            <span className="rounded-pill bg-forest-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cream-50">
                              Default
                            </span>
                          )}
                        </div>
                        <p className="text-sf-ink-600 truncate mt-0.5">
                          {addr.address_line1}, {addr.city} ({addr.pincode})
                        </p>
                      </button>
                      {!user && (
                        <button
                          type="button"
                          aria-label={`Remove saved ${addr.label || 'Home'} address`}
                          onClick={() => handleRemoveGuestAddress(addr.id)}
                          className="absolute top-2.5 right-2.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-sf-ink-600 hover:bg-cream-200 hover:text-semantic-error transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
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
                autoComplete="street-address"
                placeholder="Flat 402, Sea Breeze Apartments, 14 Marine Drive"
                required
                value={addressLine1}
                onChange={(e) => {
                  markCustomAddress();
                  setAddressLine1(e.target.value);
                }}
                className={`h-11 w-full rounded-sm border bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none ${
                  invalidAddressField === 'address_line1'
                    ? 'border-semantic-error'
                    : 'border-cream-300'
                }`}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="co-line2" className="text-xs font-medium text-sf-ink-900">
                Area / Landmark (Optional)
              </label>
              <input
                id="co-line2"
                type="text"
                autoComplete="address-line2"
                placeholder="Near Nariman Point Promenade"
                value={addressLine2}
                onChange={(e) => {
                  markCustomAddress();
                  setAddressLine2(e.target.value);
                }}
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
                  autoComplete="address-level2"
                  placeholder="Mumbai"
                  required
                  value={city}
                  onChange={(e) => {
                    markCustomAddress();
                    setCity(e.target.value);
                  }}
                  className={`h-11 w-full rounded-sm border bg-white px-3 text-sm text-sf-ink-900 focus:border-forest-800 focus:outline-none ${
                    invalidAddressField === 'city' ? 'border-semantic-error' : 'border-cream-300'
                  }`}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="co-state" className="text-xs font-medium text-sf-ink-900">
                  State / UT *
                </label>
                <select
                  id="co-state"
                  autoComplete="address-level1"
                  value={stateName}
                  onChange={(e) => {
                    markCustomAddress();
                    setStateName(e.target.value);
                  }}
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
                  autoComplete="postal-code"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder="400001"
                  value={pincode}
                  onChange={(e) => {
                    markCustomAddress();
                    setPincode(e.target.value);
                  }}
                  className={`h-11 w-full rounded-sm border bg-white px-3 text-sm text-sf-ink-900 tabular-nums focus:border-forest-800 focus:outline-none ${
                    invalidAddressField === 'pincode' ? 'border-semantic-error' : 'border-cream-300'
                  }`}
                />
              </div>
            </div>

            {selectedAddressId === 'custom' && (
              <div className="rounded-sm border border-cream-300 bg-white p-4 space-y-3">
                {addressSaveError && (
                  <p
                    role="alert"
                    className="flex items-center gap-1.5 text-xs font-medium text-semantic-error"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{addressSaveError}</span>
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-sf-ink-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveAddressForFuture}
                      onChange={(e) => setSaveAddressForFuture(e.target.checked)}
                      className="accent-forest-800"
                    />
                    <span>
                      Save this address for future orders{' '}
                      <span className="font-normal text-sf-ink-600">
                        ({user ? 'saved to your account' : 'saved on this browser'})
                      </span>
                    </span>
                  </label>

                  <StoreButton
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={savingAddress}
                    onClick={() => void handleSaveAddressNow()}
                  >
                    <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save Address</span>
                  </StoreButton>
                </div>

                {saveAddressForFuture && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-sf-ink-600">Label:</span>
                      {['Home', 'Work', 'Studio'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAddressLabel(preset)}
                          className={`rounded-pill border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                            addressLabel === preset
                              ? 'border-forest-800 bg-forest-800 text-cream-50'
                              : 'border-cream-300 bg-cream-50 text-sf-ink-600 hover:border-forest-600'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                      <input
                        type="text"
                        aria-label="Custom address label"
                        maxLength={40}
                        placeholder="Other label"
                        value={addressLabel}
                        onChange={(e) => setAddressLabel(e.target.value)}
                        className="h-7 w-24 rounded-sm border border-cream-300 bg-cream-50 px-2 text-xs text-sf-ink-900 focus:border-forest-800 focus:outline-none"
                      />
                    </div>

                    <label className="inline-flex items-center gap-1.5 text-xs text-sf-ink-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveAsDefaultAddress}
                        onChange={(e) => setSaveAsDefaultAddress(e.target.checked)}
                        className="accent-forest-800"
                      />
                      <span>Set as default</span>
                    </label>
                  </div>
                )}
              </div>
            )}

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
                const enabledLabels =
                  pm.id === 'razorpay' && paymentOptions?.enabled_methods
                    ? [
                        paymentOptions.enabled_methods.upi !== false && 'UPI',
                        paymentOptions.enabled_methods.card !== false && 'Cards',
                        paymentOptions.enabled_methods.netbanking !== false && 'Netbanking',
                        paymentOptions.enabled_methods.wallet !== false && 'Wallets',
                      ]
                        .filter(Boolean)
                        .join(', ')
                    : null;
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
                      <p className="text-xs text-sf-ink-600">
                        {enabledLabels ? `Powered by Razorpay · ${enabledLabels}` : pm.description}
                      </p>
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

            {pendingOnlineOrder && paymentFlow.phase !== 'idle' && (
              <OnlinePaymentStatusPanel
                state={paymentFlow.phase}
                orderNumber={pendingOnlineOrder.order_number}
                failureReason={paymentFlow.failureReason}
                statusMessage={paymentFlow.statusMessage}
                hold={paymentFlow.hold}
                busy={placing}
                canSwitchToCod={codAllowed}
                onRetry={() => void handleRetryOnlinePayment()}
                onRefreshStatus={() =>
                  void paymentFlow.startPolling({
                    orderId: pendingOnlineOrder.order_id,
                    orderNumber: pendingOnlineOrder.order_number,
                    guestToken: pendingOnlineOrder.guest_access_token || null,
                  })
                }
                onSwitchToCod={() => void handleCancelPendingOnline('cod')}
                onCancelOrder={() => void handleCancelPendingOnline(null)}
                onReplaceOrder={handleReplaceExpiredOrder}
              />
            )}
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

          {paymentMethod === 'cod' && !codAllowed && (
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

          {zeroValueOnlineBlocked && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-sm border border-semantic-error/30 bg-semantic-error/10 p-3 text-xs text-semantic-error"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Zero-value orders do not require online payment. Select Cash on Delivery or adjust
                your promo code.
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
            loading={
              placing ||
              paymentFlow.phase === 'creating' ||
              paymentFlow.phase === 'verifying'
            }
            disabled={
              (paymentMethod === 'cod' ? !codAllowed : !onlineEnabled) ||
              zeroValueOnlineBlocked ||
              quote?.place_of_supply_supported === false ||
              Boolean(quote?.has_stock_issue) ||
              Boolean(quote?.maintenance_mode) ||
              Boolean(quoteError)
            }
          >
            {paymentMethod === 'razorpay' ? (
              <>
                <CreditCard className="h-4 w-4" aria-hidden="true" />
                <span>
                  {pendingOnlineOrder && paymentFlow.phase !== 'expired'
                    ? 'Resume Online Payment'
                    : 'Pay Online Securely'}
                </span>
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>Place Cash on Delivery Order</span>
              </>
            )}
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
