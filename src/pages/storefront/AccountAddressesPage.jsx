import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Edit3, MapPin, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useToast } from '@/hooks/useToast';
import { AddressSchema } from '@/lib/schemas';
import { INDIAN_STATES } from '@/utils/indianStates';
import {
  archiveCustomerAddress,
  ensureCustomerProfile,
  fetchCustomerAddresses,
  saveCustomerAddress,
} from '@/services/storefrontService';
import { RouteMeta } from '@/components/storefront/RouteMeta';
import { StoreButton } from '@/components/storefront/StoreButton';

const EMPTY_FORM = {
  id: null,
  label: 'Home',
  recipient_name: '',
  phone: '',
  address_line1: '',
  address_line2: '',
  city: '',
  state: 'Maharashtra',
  pincode: '',
  is_default: true,
};

/**
 * Customer Saved Addresses CRUD page (/account/addresses).
 */
export function AccountAddressesPage() {
  const { customerProfile, refreshCustomerProfile } = useAuth();
  const { indianStates } = useStoreConfig();
  const { pushToast } = useToast();

  const stateOptions = indianStates.length
    ? indianStates.map((s) => s.name)
    : INDIAN_STATES.map((s) => s.name);

  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadAddresses = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchCustomerAddresses();
      setAddresses(list);
    } catch (err) {
      pushToast(err.message || 'Unable to load addresses.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  function openNew() {
    setForm({
      ...EMPTY_FORM,
      recipient_name: customerProfile?.full_name || '',
      phone: customerProfile?.phone || '',
      is_default: addresses.length === 0,
    });
    setFormOpen(true);
  }

  function openEdit(addr) {
    setForm({
      id: addr.id,
      label: addr.label || 'Home',
      recipient_name: addr.recipient_name || '',
      phone: addr.phone || '',
      address_line1: addr.address_line1 || '',
      address_line2: addr.address_line2 || '',
      city: addr.city || '',
      state: addr.state || stateOptions[0] || 'Maharashtra',
      pincode: addr.pincode || '',
      is_default: Boolean(addr.is_default),
    });
    setFormOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const parsed = AddressSchema.safeParse(form);
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message || 'Check your address fields.', 'error');
      return;
    }
    setSaving(true);
    try {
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
        pushToast('Customer profile is required before saving an address.', 'error');
        return;
      }

      await saveCustomerAddress({
        id: form.id,
        customer_id: customerId,
        ...parsed.data,
      });
      pushToast(form.id ? 'Address updated.' : 'Address added.', 'success');
      setFormOpen(false);
      await loadAddresses();
    } catch (err) {
      pushToast(err.message || 'Unable to save address.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(addressId) {
    try {
      await archiveCustomerAddress(addressId);
      pushToast('Address removed.', 'success');
      await loadAddresses();
    } catch (err) {
      pushToast(err.message || 'Unable to remove address.', 'error');
    }
  }

  async function handleMakeDefault(addr) {
    if (!customerProfile?.id) return;
    try {
      await saveCustomerAddress({
        ...addr,
        customer_id: customerProfile.id,
        is_default: true,
      });
      pushToast('Default delivery address updated.', 'success');
      await loadAddresses();
    } catch (err) {
      pushToast(err.message || 'Unable to update default address.', 'error');
    }
  }

  return (
    <div className="rounded-md border border-cream-300 bg-cream-50 p-6 sm:p-8 shadow-sf-card space-y-6">
      <RouteMeta title="Saved Addresses" noindex />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-300 pb-4">
        <div>
          <h1 className="font-serif text-3xl font-medium text-sf-ink-900">Saved Addresses</h1>
          <p className="text-sm text-sf-ink-600">
            Manage Indian delivery addresses for faster checkout.
          </p>
        </div>
        {!formOpen && (
          <StoreButton variant="primary" size="sm" onClick={openNew}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add New Address</span>
          </StoreButton>
        )}
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-sm border border-cream-300 bg-white p-5 space-y-4"
          noValidate
        >
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-medium text-sf-ink-900">
              {form.id ? 'Edit Delivery Address' : 'New Delivery Address'}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-xs font-medium text-sf-ink-600 hover:underline"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="addr-label" className="text-xs font-medium text-sf-ink-900">
                Label (e.g. Home, Studio)
              </label>
              <input
                id="addr-label"
                type="text"
                value={form.label}
                onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                className="h-11 w-full rounded-sm border border-cream-300 px-3 text-sm text-sf-ink-900"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="addr-recipient" className="text-xs font-medium text-sf-ink-900">
                Recipient Full Name *
              </label>
              <input
                id="addr-recipient"
                type="text"
                required
                value={form.recipient_name}
                onChange={(e) => setForm((f) => ({ ...f, recipient_name: e.target.value }))}
                className="h-11 w-full rounded-sm border border-cream-300 px-3 text-sm text-sf-ink-900"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="addr-phone" className="text-xs font-medium text-sf-ink-900">
                Mobile Number (+91) *
              </label>
              <input
                id="addr-phone"
                type="tel"
                required
                placeholder="+91 9876543210"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                className="h-11 w-full rounded-sm border border-cream-300 px-3 text-sm text-sf-ink-900"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="addr-pincode" className="text-xs font-medium text-sf-ink-900">
                PIN Code *
              </label>
              <input
                id="addr-pincode"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                placeholder="400001"
                value={form.pincode}
                onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))}
                className="h-11 w-full rounded-sm border border-cream-300 px-3 text-sm text-sf-ink-900 tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="addr-line1" className="text-xs font-medium text-sf-ink-900">
              House / Apartment / Street *
            </label>
            <input
              id="addr-line1"
              type="text"
              required
              value={form.address_line1}
              onChange={(e) => setForm((f) => ({ ...f, address_line1: e.target.value }))}
              className="h-11 w-full rounded-sm border border-cream-300 px-3 text-sm text-sf-ink-900"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="addr-line2" className="text-xs font-medium text-sf-ink-900">
              Area / Landmark (Optional)
            </label>
            <input
              id="addr-line2"
              type="text"
              value={form.address_line2}
              onChange={(e) => setForm((f) => ({ ...f, address_line2: e.target.value }))}
              className="h-11 w-full rounded-sm border border-cream-300 px-3 text-sm text-sf-ink-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="addr-city" className="text-xs font-medium text-sf-ink-900">
                City *
              </label>
              <input
                id="addr-city"
                type="text"
                required
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                className="h-11 w-full rounded-sm border border-cream-300 px-3 text-sm text-sf-ink-900"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="addr-state" className="text-xs font-medium text-sf-ink-900">
                State / Union Territory *
              </label>
              <select
                id="addr-state"
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                className="h-11 w-full rounded-sm border border-cream-300 bg-white px-3 text-sm text-sf-ink-900"
              >
                {stateOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-sf-ink-900 cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))}
              className="accent-forest-800"
            />
            <span>Set as default delivery address</span>
          </label>

          <div className="flex gap-3 pt-2">
            <StoreButton type="submit" variant="primary" loading={saving}>
              Save Address
            </StoreButton>
            <StoreButton type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </StoreButton>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-28 rounded-sm bg-cream-200 animate-pulse" />
      ) : addresses.length === 0 ? (
        <div className="rounded-sm border border-cream-300 bg-white p-8 text-center space-y-3">
          <MapPin className="h-7 w-7 mx-auto text-sf-gold-700" strokeWidth={1.5} />
          <p className="text-sm text-sf-ink-600">No delivery addresses saved yet.</p>
          {!formOpen && (
            <StoreButton variant="outline" size="sm" onClick={openNew}>
              Add Your First Address
            </StoreButton>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => (
            <article
              key={addr.id}
              className={`rounded-sm border p-4 space-y-2 bg-white ${
                addr.is_default ? 'border-forest-800' : 'border-cream-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-sf-gold-700">
                    {addr.label || 'Address'}
                  </span>
                  {addr.is_default && (
                    <span className="inline-flex items-center gap-1 rounded-pill bg-forest-800 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cream-50">
                      <CheckCircle2 className="h-3 w-3" /> Default
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Edit ${addr.recipient_name} address`}
                    onClick={() => openEdit(addr)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full text-sf-ink-600 hover:bg-cream-200"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${addr.recipient_name} address`}
                    onClick={() => void handleArchive(addr.id)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full text-sf-ink-600 hover:bg-cream-200 hover:text-semantic-error"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="font-medium text-sm text-sf-ink-900">{addr.recipient_name}</p>
              <p className="text-xs text-sf-ink-600 leading-relaxed">
                {addr.address_line1}
                {addr.address_line2 ? `, ${addr.address_line2}` : ''}
                <br />
                {addr.city}, {addr.state} — {addr.pincode}
              </p>
              <p className="text-xs text-sf-ink-600">Mobile: {addr.phone}</p>
              {!addr.is_default && (
                <button
                  type="button"
                  onClick={() => void handleMakeDefault(addr)}
                  className="text-xs font-medium text-forest-800 hover:underline pt-1"
                >
                  Set as default
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
