import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { getStoreAndInvoiceSettings, saveStoreSettings } from '@/services/commerceService';
import { Button, Input, PageHeader, SectionCard } from '@/components/ui';

export function StoreSettingsPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canManage = can('website_settings', 'manage_settings');

  const [form, setForm] = useState({
    id: null,
    store_name: 'Vespera',
    store_email: '',
    store_phone: '',
    store_address_line1: '',
    store_city: '',
    store_state: '',
    store_pincode: '',
    currency: 'INR',
    time_zone: 'Asia/Kolkata',
    announcement_text: '',
    dispatch_time_text: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { storeSettings } = await getStoreAndInvoiceSettings();
      if (storeSettings) setForm((p) => ({ ...p, ...storeSettings }));
    } catch (err) {
      pushToast(err.message || 'Unable to load store settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        store_name: form.store_name.trim(),
        store_email: form.store_email?.trim() || null,
        store_phone: form.store_phone?.trim() || null,
        store_address_line1: form.store_address_line1?.trim() || null,
        store_city: form.store_city?.trim() || null,
        store_state: form.store_state?.trim() || null,
        store_pincode: form.store_pincode?.trim() || null,
        currency: form.currency || 'INR',
        time_zone: form.time_zone || 'Asia/Kolkata',
        announcement_text: form.announcement_text?.trim() || null,
        dispatch_time_text: form.dispatch_time_text?.trim() || null,
      };
      if (form.id) payload.id = form.id;
      await saveStoreSettings(payload);
      pushToast('Store settings saved.', 'success');
    } catch (err) {
      pushToast(err.message || 'Failed to save store settings.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Store Settings' }]}
        title="Website & Business Settings"
        description="Configure store contact details, currency (INR), and India Standard Time defaults."
      />

      <SectionCard title="General Store Configuration">
        {loading ? (
          <div className="h-40 animate-pulse rounded bg-ivory-secondary" />
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Store Name"
                required
                disabled={!canManage}
                value={form.store_name}
                onChange={(e) => setForm((p) => ({ ...p, store_name: e.target.value }))}
              />
              <Input
                label="Store Email"
                type="email"
                disabled={!canManage}
                value={form.store_email ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, store_email: e.target.value }))}
              />
              <Input
                label="Store Phone"
                disabled={!canManage}
                value={form.store_phone ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, store_phone: e.target.value }))}
              />
              <Input
                label="Currency"
                disabled
                value={form.currency}
                helperText="Locked to INR for initial India launch."
              />
              <Input
                label="Address Line 1"
                disabled={!canManage}
                value={form.store_address_line1 ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, store_address_line1: e.target.value }))}
              />
              <Input
                label="City"
                disabled={!canManage}
                value={form.store_city ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, store_city: e.target.value }))}
              />
              <Input
                label="State"
                disabled={!canManage}
                value={form.store_state ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, store_state: e.target.value }))}
              />
              <Input
                label="PIN Code"
                disabled={!canManage}
                value={form.store_pincode ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, store_pincode: e.target.value }))}
              />
              <Input
                label="Storefront Announcement Text"
                disabled={!canManage}
                placeholder="e.g. Complimentary delivery on orders above ₹5,000"
                value={form.announcement_text ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, announcement_text: e.target.value }))}
              />
              <Input
                label="Dispatch Time Text"
                disabled={!canManage}
                placeholder="e.g. Dispatched within 24–48 business hours across India"
                value={form.dispatch_time_text ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, dispatch_time_text: e.target.value }))}
              />
            </div>
            {canManage && (
              <Button type="submit" loading={saving}>
                Save Store Settings
              </Button>
            )}
          </form>
        )}
      </SectionCard>
    </div>
  );
}
