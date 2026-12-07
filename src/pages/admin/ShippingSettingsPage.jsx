import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { listShippingConfig, saveShippingRule, saveShippingZone } from '@/services/commerceService';
import { formatINR } from '@/utils/format';
import { validateRequired } from '@/utils/validation';
import {
  Badge,
  Button,
  DataTable,
  Input,
  Modal,
  PageHeader,
  SectionCard,
  Select,
  Textarea,
} from '@/components/ui';

export function ShippingSettingsPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canManage = can('shipping_settings', 'manage_settings');

  const [zones, setZones] = useState([]);
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    id: null,
    zone_id: '',
    rule_name: '',
    shipping_method: 'standard',
    flat_rate: '',
    free_shipping_threshold: '',
    cod_available: false,
    cod_fee: '',
    return_shipping_policy: '',
    is_active: false,
  });
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [zoneForm, setZoneForm] = useState({
    id: null,
    zone_name: '',
    states_text: '',
    is_active: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listShippingConfig();
      setZones(data.zones);
      setRules(data.rules);
    } catch (err) {
      pushToast(err.message || 'Unable to load shipping configuration.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e) {
    e.preventDefault();
    const errMsg = validateRequired(form.rule_name, 'Rule name');
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    try {
      const payload = {
        zone_id: form.zone_id || null,
        rule_name: form.rule_name.trim(),
        shipping_method: form.shipping_method.trim() || 'standard',
        flat_rate: form.flat_rate !== '' && form.flat_rate !== null ? Number(form.flat_rate) : null,
        free_shipping_threshold:
          form.free_shipping_threshold !== '' && form.free_shipping_threshold !== null
            ? Number(form.free_shipping_threshold)
            : null,
        cod_available: Boolean(form.cod_available),
        cod_fee: form.cod_fee !== '' && form.cod_fee !== null ? Number(form.cod_fee) : null,
        return_shipping_policy: form.return_shipping_policy.trim() || null,
        is_active: Boolean(form.is_active),
      };
      if (form.id) payload.id = form.id;
      await saveShippingRule(payload);
      pushToast('Shipping rule saved.', 'success');
      setModalOpen(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save shipping rule.', 'error');
    }
  }

  async function handleSaveZone(e) {
    e.preventDefault();
    const errMsg = validateRequired(zoneForm.zone_name, 'Zone name');
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    try {
      const statesList = zoneForm.states_text
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const payload = {
        zone_name: zoneForm.zone_name.trim(),
        states_or_pincodes: statesList,
        is_active: Boolean(zoneForm.is_active),
      };
      if (zoneForm.id) payload.id = zoneForm.id;
      await saveShippingZone(payload);
      pushToast('Shipping zone saved.', 'success');
      setZoneModalOpen(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save shipping zone.', 'error');
    }
  }

  async function handleQuickToggleCod(rule) {
    try {
      await saveShippingRule({
        id: rule.id,
        zone_id: rule.zone_id || null,
        rule_name: rule.rule_name,
        shipping_method: rule.shipping_method || 'standard',
        flat_rate: rule.flat_rate,
        free_shipping_threshold: rule.free_shipping_threshold,
        cod_available: !rule.cod_available,
        cod_fee: rule.cod_fee,
        return_shipping_policy: rule.return_shipping_policy || null,
        is_active: Boolean(rule.is_active),
      });
      pushToast(
        !rule.cod_available
          ? `COD enabled for "${rule.rule_name}".`
          : `COD disabled for "${rule.rule_name}".`,
        'success',
      );
      await load();
    } catch (err) {
      pushToast(err.message || 'Unable to update COD setting.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Shipping Settings' }]}
        title="Configurable Shipping Rules"
        description="Leave unconfirmed shipping charges, thresholds, and COD fees blank until business rates are finalized. Courier API integration is excluded in Phase 1."
        actions={
          canManage && (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setZoneForm({ id: null, zone_name: '', states_text: '', is_active: true });
                  setZoneModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Zone
              </Button>
              <Button
                onClick={() => {
                  setForm({
                    id: null,
                    zone_id: '',
                    rule_name: '',
                    shipping_method: 'standard',
                    flat_rate: '',
                    free_shipping_threshold: '',
                    cod_available: false,
                    cod_fee: '',
                    return_shipping_policy: '',
                    is_active: false,
                  });
                  setModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Rule
              </Button>
            </div>
          )
        }
      />

      <SectionCard title="Shipping Zones">
        <DataTable
          loading={loading}
          rows={zones}
          searchFields={['zone_name']}
          emptyTitle="No shipping zones configured"
          emptyDescription="Add Pan-India or Metro shipping zones."
          columns={[
            { key: 'zone_name', header: 'Zone' },
            {
              key: 'states',
              header: 'Coverage',
              render: (r) =>
                Array.isArray(r.states_or_pincodes) && r.states_or_pincodes.length
                  ? r.states_or_pincodes.join(', ')
                  : 'All India',
            },
            {
              key: 'is_active',
              header: 'Status',
              render: (r) => (
                <Badge tone={r.is_active ? 'success' : 'neutral'}>
                  {r.is_active ? 'Active' : 'Inactive'}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: 'Edit',
              render: (r) =>
                canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setZoneForm({
                        id: r.id,
                        zone_name: r.zone_name ?? '',
                        states_text: Array.isArray(r.states_or_pincodes)
                          ? r.states_or_pincodes.join(', ')
                          : '',
                        is_active: Boolean(r.is_active),
                      });
                      setZoneModalOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>

      <SectionCard title="Shipping Rules">
        {rules.some((r) => r.is_active && !r.cod_available) && (
          <div
            role="status"
            className="mb-4 rounded-sm border border-semantic-warning/40 bg-ivory-secondary px-4 py-3 text-xs text-ink"
          >
            <strong>Storefront Notice:</strong> One or more active shipping rules still have{' '}
            <strong>COD Disabled</strong> (for example <code>standard</code> dispatch). Storefront
            checkout uses the active <code>standard</code> rule first — click{' '}
            <strong>Enable COD</strong> below or open <strong>Edit</strong> and check{' '}
            <strong>COD Available</strong>.
          </div>
        )}
        <DataTable
          loading={loading}
          rows={rules}
          searchFields={['rule_name', 'shipping_method']}
          emptyTitle="No shipping rules configured"
          emptyDescription="Add configurable rules once flat rates, free-shipping thresholds, and COD policies are confirmed."
          columns={[
            { key: 'rule_name', header: 'Rule Name' },
            {
              key: 'zone',
              header: 'Zone',
              render: (r) => r.zone?.zone_name ?? 'All Zones',
            },
            { key: 'shipping_method', header: 'Method' },
            {
              key: 'flat_rate',
              header: 'Flat Rate',
              render: (r) => (r.flat_rate !== null ? formatINR(r.flat_rate) : 'Unconfirmed'),
            },
            {
              key: 'threshold',
              header: 'Free Threshold',
              render: (r) =>
                r.free_shipping_threshold !== null
                  ? formatINR(r.free_shipping_threshold)
                  : 'Unconfirmed',
            },
            {
              key: 'cod',
              header: 'COD',
              render: (r) => (
                <div className="flex items-center gap-2">
                  <span>
                    {r.cod_available
                      ? `Enabled (${r.cod_fee !== null ? formatINR(r.cod_fee) : '₹0'})`
                      : 'Disabled'}
                  </span>
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleQuickToggleCod(r)}
                    >
                      {r.cod_available ? 'Disable COD' : 'Enable COD'}
                    </Button>
                  )}
                </div>
              ),
            },
            {
              key: 'is_active',
              header: 'Status',
              render: (r) => (
                <Badge tone={r.is_active ? 'success' : 'neutral'}>
                  {r.is_active ? 'Active' : 'Inactive'}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: 'Edit',
              render: (r) =>
                canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setForm({
                        id: r.id,
                        zone_id: r.zone_id ?? '',
                        rule_name: r.rule_name ?? '',
                        shipping_method: r.shipping_method ?? 'standard',
                        flat_rate: r.flat_rate ?? '',
                        free_shipping_threshold: r.free_shipping_threshold ?? '',
                        cod_available: Boolean(r.cod_available),
                        cod_fee: r.cod_fee ?? '',
                        return_shipping_policy: r.return_shipping_policy ?? '',
                        is_active: Boolean(r.is_active),
                      });
                      setModalOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Shipping Rule' : 'New Shipping Rule'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="ship-form">
              Save Rule
            </Button>
          </>
        }
      >
        <form id="ship-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Rule Name"
              required
              value={form.rule_name}
              onChange={(e) => setForm((p) => ({ ...p, rule_name: e.target.value }))}
            />
            <Select
              label="Shipping Zone"
              value={form.zone_id}
              onChange={(e) => setForm((p) => ({ ...p, zone_id: e.target.value }))}
            >
              <option value="">All Zones</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.zone_name}
                </option>
              ))}
            </Select>
            <Input
              label="Method"
              value={form.shipping_method}
              onChange={(e) => setForm((p) => ({ ...p, shipping_method: e.target.value }))}
            />
            <Input
              label="Flat Rate (INR, optional)"
              type="number"
              step="0.01"
              value={form.flat_rate}
              onChange={(e) => setForm((p) => ({ ...p, flat_rate: e.target.value }))}
            />
            <Input
              label="Free-Shipping Threshold (INR, optional)"
              type="number"
              step="0.01"
              value={form.free_shipping_threshold}
              onChange={(e) =>
                setForm((p) => ({ ...p, free_shipping_threshold: e.target.value }))
              }
            />
            <Input
              label="COD Fee (INR, optional)"
              type="number"
              step="0.01"
              value={form.cod_fee}
              onChange={(e) => setForm((p) => ({ ...p, cod_fee: e.target.value }))}
            />
          </div>
          <Textarea
            label="Return Shipping Policy"
            rows={2}
            value={form.return_shipping_policy}
            onChange={(e) => setForm((p) => ({ ...p, return_shipping_policy: e.target.value }))}
          />
          <label className="inline-flex items-center gap-2 text-sm text-ink mr-6">
            <input
              type="checkbox"
              checked={form.cod_available}
              onChange={(e) => setForm((p) => ({ ...p, cod_available: e.target.checked }))}
            />
            COD Available
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
            />
            Active rule
          </label>
        </form>
      </Modal>

      <Modal
        open={zoneModalOpen}
        onClose={() => setZoneModalOpen(false)}
        title={zoneForm.id ? 'Edit Shipping Zone' : 'New Shipping Zone'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setZoneModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="zone-form">
              Save Zone
            </Button>
          </>
        }
      >
        <form id="zone-form" onSubmit={handleSaveZone} className="space-y-4">
          <Input
            label="Zone Name"
            required
            value={zoneForm.zone_name}
            onChange={(e) => setZoneForm((p) => ({ ...p, zone_name: e.target.value }))}
          />
          <Textarea
            label="States / Cities / PIN Prefixes (comma-separated)"
            rows={2}
            placeholder="e.g. Maharashtra, Karnataka, Delhi, Tamil Nadu"
            value={zoneForm.states_text}
            onChange={(e) => setZoneForm((p) => ({ ...p, states_text: e.target.value }))}
          />
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={zoneForm.is_active}
              onChange={(e) => setZoneForm((p) => ({ ...p, is_active: e.target.checked }))}
            />
            Active zone
          </label>
        </form>
      </Modal>
    </div>
  );
}
