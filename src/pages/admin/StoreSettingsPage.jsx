import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  getStoreAndInvoiceSettings,
  saveEmailSettings,
  savePaymentSettings,
  saveStoreSettings,
} from '@/services/commerceService';
import { Badge, Button, Input, PageHeader, SectionCard, Select } from '@/components/ui';

const PAYMENT_METHOD_OPTIONS = [
  { key: 'upi', label: 'UPI (GPay, PhonePe, BHIM)' },
  { key: 'card', label: 'Credit & Debit Cards' },
  { key: 'netbanking', label: 'Netbanking' },
  { key: 'wallet', label: 'Wallets' },
];

const EMAIL_EVENT_OPTIONS = [
  { key: 'order_confirmed', label: 'Order Confirmation' },
  { key: 'payment_failed', label: 'Payment Failed & Retry' },
  { key: 'payment_pending', label: 'Payment Pending Notice' },
  { key: 'shipped', label: 'Order Shipped & Tracking' },
  { key: 'delivered', label: 'Order Delivered' },
  { key: 'refunded', label: 'Refund Initiated / Processed' },
  { key: 'invoice_ready', label: 'Tax Invoice / Bill of Supply Available' },
];

export function StoreSettingsPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canManage = can('website_settings', 'manage_settings');
  const canManagePayments = canManage || can('settings_payments', 'manage_settings');
  const canManageEmail = canManage || can('settings_email', 'manage_settings');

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
  const [paymentForm, setPaymentForm] = useState({
    id: null,
    gateway_mode: 'test',
    razorpay_key_id: '',
    online_payments_enabled: false,
    enabled_methods: { upi: true, card: true, netbanking: true, wallet: true },
    capture_mode: 'automatic',
    reservation_window_minutes: 30,
    late_payment_policy: 'manual_review',
    post_payment_order_status: 'confirmed',
    last_webhook_verified_at: null,
  });
  const [emailForm, setEmailForm] = useState({
    id: null,
    provider: 'mock',
    from_name: 'Vespera',
    from_address: '',
    reply_to_address: '',
    enabled_events: {
      order_confirmed: true,
      payment_failed: true,
      payment_pending: true,
      shipped: true,
      delivered: true,
      refunded: true,
      invoice_ready: true,
    },
  });
  const [phase5Ready, setPhase5Ready] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingPayments, setSavingPayments] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { storeSettings, paymentSettings, emailSettings, phase5SettingsReady } =
        await getStoreAndInvoiceSettings();
      setPhase5Ready(phase5SettingsReady !== false);
      if (storeSettings) setForm((p) => ({ ...p, ...storeSettings }));
      if (paymentSettings) {
        setPaymentForm((p) => ({
          ...p,
          ...paymentSettings,
          enabled_methods: {
            ...p.enabled_methods,
            ...(paymentSettings.enabled_methods || {}),
          },
        }));
      }
      if (emailSettings) {
        setEmailForm((p) => ({
          ...p,
          ...emailSettings,
          enabled_events: {
            ...p.enabled_events,
            ...(emailSettings.enabled_events || {}),
          },
        }));
      }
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

  async function handleSavePayments(e) {
    e.preventDefault();
    setSavingPayments(true);
    try {
      const saved = await savePaymentSettings(paymentForm);
      setPaymentForm((p) => ({ ...p, ...saved }));
      pushToast('Non-secret Razorpay payment settings saved.', 'success');
    } catch (err) {
      pushToast(err.message || 'Failed to save payment settings.', 'error');
    } finally {
      setSavingPayments(false);
    }
  }

  async function handleSaveEmail(e) {
    e.preventDefault();
    setSavingEmail(true);
    try {
      const saved = await saveEmailSettings(emailForm);
      setEmailForm((p) => ({ ...p, ...saved }));
      pushToast('Transactional email settings saved.', 'success');
    } catch (err) {
      pushToast(err.message || 'Failed to save email settings.', 'error');
    } finally {
      setSavingEmail(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Store & Payment Settings' }]}
        title="Website, Payment & Email Settings"
        description="Configure store contact details, currency (INR / Asia/Kolkata), non-secret Razorpay preferences, and transactional email sender rules."
      />

      <SectionCard title="General Store & Region Configuration">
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
                label="Currency · Timezone · Financial Year"
                disabled
                value={`${form.currency || 'INR'} · ${form.time_zone || 'Asia/Kolkata'} · FY Apr–Mar`}
                helperText="Locked to Indian Rupee & IST for India operations."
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

      <SectionCard
        title="Razorpay Payment Gateway Settings (Non-Secret)"
        actions={
          <Badge tone={paymentForm.online_payments_enabled ? 'success' : 'neutral'}>
            {paymentForm.online_payments_enabled
              ? `Online Enabled (${paymentForm.gateway_mode.toUpperCase()})`
              : 'Online Payments Disabled (COD Only)'}
          </Badge>
        }
      >
        {!phase5Ready && (
          <div
            role="note"
            className="mb-4 rounded border border-semantic-warning/40 bg-ivory-secondary p-3 text-xs text-ink"
          >
            Run Milestone P2 SQL (Sections 53–59) in Supabase SQL Editor to create{' '}
            <code>payment_settings</code> and <code>email_settings</code> before saving these fields.
          </div>
        )}

        <div
          role="note"
          className="mb-4 rounded border border-champagne bg-ivory-secondary/60 p-3.5 text-xs text-ink space-y-1"
        >
          <p className="font-semibold">Secrets Stay Outside the Database &amp; Admin UI</p>
          <p className="text-ink-muted">
            Never enter or store API secrets here. Configure{' '}
            <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>,{' '}
            <code>RAZORPAY_WEBHOOK_SECRET</code>, <code>APP_URL</code>, and{' '}
            <code>ALLOWED_ORIGINS</code> in{' '}
            <strong>Supabase Dashboard → Edge Functions → Secrets</strong>.
          </p>
          <p className="text-ink-muted">
            Last verified webhook:{' '}
            {paymentForm.last_webhook_verified_at
              ? new Date(paymentForm.last_webhook_verified_at).toLocaleString('en-IN')
              : 'Not yet verified in this environment'}
          </p>
        </div>

        <form onSubmit={handleSavePayments} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Select
              label="Gateway Mode"
              disabled={!canManagePayments || !phase5Ready}
              value={paymentForm.gateway_mode}
              onChange={(e) => setPaymentForm((p) => ({ ...p, gateway_mode: e.target.value }))}
            >
              <option value="test">Test Mode (Sandbox)</option>
              <option value="live">Live Mode (Production Only After P9 Sign-Off)</option>
            </Select>
            <Input
              label="Razorpay Key ID (Public Identifier Only)"
              placeholder="e.g. rzp_test_xxxxxxxx"
              disabled={!canManagePayments || !phase5Ready}
              value={paymentForm.razorpay_key_id ?? ''}
              onChange={(e) =>
                setPaymentForm((p) => ({ ...p, razorpay_key_id: e.target.value }))
              }
            />
            <Select
              label="Capture Mode"
              disabled={!canManagePayments || !phase5Ready}
              value={paymentForm.capture_mode}
              onChange={(e) => setPaymentForm((p) => ({ ...p, capture_mode: e.target.value }))}
            >
              <option value="automatic">Automatic Capture (Recommended)</option>
              <option value="manual">Manual Capture</option>
            </Select>
            <Input
              label="Stock Reservation Window (Minutes)"
              type="number"
              min={5}
              max={120}
              disabled={!canManagePayments || !phase5Ready}
              value={paymentForm.reservation_window_minutes ?? 30}
              onChange={(e) =>
                setPaymentForm((p) => ({
                  ...p,
                  reservation_window_minutes: Number(e.target.value || 30),
                }))
              }
            />
            <Select
              label="Late Payment After Expiry Policy"
              disabled={!canManagePayments || !phase5Ready}
              value={paymentForm.late_payment_policy}
              onChange={(e) =>
                setPaymentForm((p) => ({ ...p, late_payment_policy: e.target.value }))
              }
            >
              <option value="manual_review">Flag for Manual Admin Review (Default)</option>
              <option value="auto_refund">Queue Auto-Refund Review</option>
            </Select>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-taupe">
              Customer Payment Methods Shown
            </p>
            <div className="flex flex-wrap gap-5 text-sm text-ink">
              {PAYMENT_METHOD_OPTIONS.map((opt) => (
                <label key={opt.key} className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!canManagePayments || !phase5Ready}
                    checked={Boolean(paymentForm.enabled_methods?.[opt.key])}
                    onChange={(e) =>
                      setPaymentForm((p) => ({
                        ...p,
                        enabled_methods: {
                          ...p.enabled_methods,
                          [opt.key]: e.target.checked,
                        },
                      }))
                    }
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm font-medium text-ink">
            <input
              type="checkbox"
              disabled={!canManagePayments || !phase5Ready}
              checked={Boolean(paymentForm.online_payments_enabled)}
              onChange={(e) =>
                setPaymentForm((p) => ({ ...p, online_payments_enabled: e.target.checked }))
              }
            />
            Enable online Razorpay checkout on storefront (enable only after test-mode verification)
          </label>

          {canManagePayments && (
            <div>
              <Button type="submit" loading={savingPayments} disabled={!phase5Ready}>
                Save Payment Settings
              </Button>
            </div>
          )}
        </form>
      </SectionCard>

      <SectionCard
        title="Transactional Email Settings (Non-Secret)"
        actions={
          <Badge tone={emailForm.provider === 'mock' ? 'neutral' : 'success'}>
            Provider: {String(emailForm.provider || 'mock').toUpperCase()}
          </Badge>
        }
      >
        <p className="mb-4 text-xs text-ink-muted">
          Transactional emails only (no marketing). SMTP passwords or Resend API keys are set strictly
          in Supabase Edge Secrets (<code>EMAIL_PROVIDER_API_KEY</code>).
        </p>

        <form onSubmit={handleSaveEmail} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Select
              label="Delivery Adapter"
              disabled={!canManageEmail || !phase5Ready}
              value={emailForm.provider}
              onChange={(e) => setEmailForm((p) => ({ ...p, provider: e.target.value }))}
            >
              <option value="mock">Development Mock (Outbox Log Only)</option>
              <option value="resend">Resend HTTP API</option>
              <option value="smtp">Custom SMTP</option>
            </Select>
            <Input
              label="Sender Name"
              disabled={!canManageEmail || !phase5Ready}
              value={emailForm.from_name ?? ''}
              onChange={(e) => setEmailForm((p) => ({ ...p, from_name: e.target.value }))}
            />
            <Input
              label="From Email Address"
              type="email"
              placeholder="e.g. concierge@vesperascent.com"
              disabled={!canManageEmail || !phase5Ready}
              value={emailForm.from_address ?? ''}
              onChange={(e) => setEmailForm((p) => ({ ...p, from_address: e.target.value }))}
            />
            <Input
              label="Reply-To Email Address"
              type="email"
              disabled={!canManageEmail || !phase5Ready}
              value={emailForm.reply_to_address ?? ''}
              onChange={(e) =>
                setEmailForm((p) => ({ ...p, reply_to_address: e.target.value }))
              }
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-taupe">
              Enabled Transactional Notifications
            </p>
            <div className="flex flex-wrap gap-4 text-xs text-ink">
              {EMAIL_EVENT_OPTIONS.map((evt) => (
                <label key={evt.key} className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!canManageEmail || !phase5Ready}
                    checked={Boolean(emailForm.enabled_events?.[evt.key])}
                    onChange={(e) =>
                      setEmailForm((p) => ({
                        ...p,
                        enabled_events: {
                          ...p.enabled_events,
                          [evt.key]: e.target.checked,
                        },
                      }))
                    }
                  />
                  {evt.label}
                </label>
              ))}
            </div>
          </div>

          {canManageEmail && (
            <div>
              <Button type="submit" loading={savingEmail} disabled={!phase5Ready}>
                Save Email Settings
              </Button>
            </div>
          )}
        </form>
      </SectionCard>
    </div>
  );
}
