import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { listCoupons, listDiscoveryCredits, saveCoupon } from '@/services/operationsService';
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
} from '@/components/ui';

export function CouponsPage() {
  const { can, isMasterAdmin } = useAuth();
  const { pushToast } = useToast();
  const canCreate = can('coupons', 'create');

  const [coupons, setCoupons] = useState([]);
  const [credits, setCredits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    id: null,
    code: '',
    description: '',
    discount_type: 'percentage',
    discount_value: '',
    minimum_order_amount: '0',
    max_discount_amount: '',
    usage_limit: '',
    per_customer_limit: '',
    starts_at: '',
    ends_at: '',
    is_active: false,
    is_public: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, dc] = await Promise.all([
        listCoupons(),
        isMasterAdmin ? listDiscoveryCredits() : Promise.resolve([]),
      ]);
      setCoupons(c);
      setCredits(dc);
    } catch (err) {
      pushToast(err.message || 'Unable to load promotions.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isMasterAdmin, pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e) {
    e.preventDefault();
    const errMsg = validateRequired(form.code, 'Coupon code');
    if (errMsg || Number(form.discount_value) < 0) {
      pushToast(errMsg || 'Enter a valid non-negative discount value.', 'error');
      return;
    }
    try {
      const payload = {
        ...form,
        discount_value: Number(form.discount_value),
        minimum_order_amount: Number(form.minimum_order_amount || 0),
        max_discount_amount: form.max_discount_amount ? Number(form.max_discount_amount) : null,
        usage_limit: form.usage_limit ? Number(form.usage_limit) : null,
        per_customer_limit: form.per_customer_limit ? Number(form.per_customer_limit) : null,
        starts_at: form.starts_at || null,
        ends_at: form.ends_at || null,
        is_public: Boolean(form.is_public),
      };
      if (!payload.id) delete payload.id;
      await saveCoupon(payload);
      pushToast('Promotional coupon saved.', 'success');
      setModalOpen(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save coupon.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Coupons & Credits' }]}
        title="Promotional Coupons & Discovery Credits"
        description="Ordinary promotional coupons are managed separately from Discovery Set credit records."
        actions={
          canCreate && (
            <Button
              onClick={() => {
                setForm({
                  id: null,
                  code: '',
                  description: '',
                  discount_type: 'percentage',
                  discount_value: '',
                  minimum_order_amount: '0',
                  usage_limit: '',
                  per_customer_limit: '',
                  starts_at: '',
                  ends_at: '',
                  is_active: false,
                });
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Coupon
            </Button>
          )
        }
      />

      <SectionCard title="Promotional Discount Codes">
        <DataTable
          loading={loading}
          rows={coupons}
          searchFields={['code', 'description']}
          emptyTitle="No promotional coupons created"
          emptyDescription="Create percentage or fixed-amount promotional codes."
          columns={[
            { key: 'code', header: 'Code', render: (r) => <span className="font-mono">{r.code}</span> },
            {
              key: 'discount',
              header: 'Discount',
              render: (r) =>
                r.discount_type === 'percentage'
                  ? `${r.discount_value}%`
                  : formatINR(r.discount_value),
            },
            {
              key: 'min',
              header: 'Min Order',
              render: (r) => formatINR(r.minimum_order_amount),
            },
            {
              key: 'usage',
              header: 'Redemptions',
              render: (r) => `${r.times_used} / ${r.usage_limit ?? '∞'}`,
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
              header: 'Actions',
              render: (r) =>
                canCreate && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setForm({
                        id: r.id,
                        code: r.code ?? '',
                        description: r.description ?? '',
                        discount_type: r.discount_type ?? 'percentage',
                        discount_value: r.discount_value ?? '',
                        minimum_order_amount: r.minimum_order_amount ?? '0',
                        max_discount_amount: r.max_discount_amount ?? '',
                        usage_limit: r.usage_limit ?? '',
                        per_customer_limit: r.per_customer_limit ?? '',
                        starts_at: r.starts_at ? r.starts_at.slice(0, 16) : '',
                        is_public: Boolean(r.is_public),
                        ends_at: r.ends_at ? r.ends_at.slice(0, 16) : '',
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

      {isMasterAdmin && (
        <SectionCard
          title="Discovery Set Credits (Blocked Pending Rules)"
          subtitle="Kept structurally separate from coupons. Redemption logic remains disabled until Discovery Set credit rules are finalized."
        >
          <DataTable
            loading={loading}
            rows={credits}
            searchable={false}
            emptyTitle="No Discovery Set credits issued"
            emptyDescription="Credit issuance & redemption stay disabled until owner confirms expiry, eligibility, and stacking rules."
            columns={[
              { key: 'credit_code', header: 'Credit Code' },
              { key: 'customer_email', header: 'Customer' },
              { key: 'credit_amount', header: 'Amount', render: (r) => formatINR(r.credit_amount) },
              { key: 'status', header: 'Status' },
            ]}
          />
        </SectionCard>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Promotional Coupon"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="coupon-form">
              Save Coupon
            </Button>
          </>
        }
      >
        <form id="coupon-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Coupon Code"
              required
              value={form.code}
              onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
            />
            <Select
              label="Discount Type"
              value={form.discount_type}
              onChange={(e) => setForm((p) => ({ ...p, discount_type: e.target.value }))}
            >
              <option value="percentage">Percentage (%)</option>
              <option value="fixed_amount">Fixed Amount (INR)</option>
            </Select>
            <Input
              label="Discount Value"
              type="number"
              step="0.01"
              required
              value={form.discount_value}
              onChange={(e) => setForm((p) => ({ ...p, discount_value: e.target.value }))}
            />
            <Input
              label="Minimum Order Amount (INR)"
              type="number"
              step="0.01"
              value={form.minimum_order_amount}
              onChange={(e) => setForm((p) => ({ ...p, minimum_order_amount: e.target.value }))}
            />
            <Input
              label="Max Discount Cap (INR)"
              type="number"
              step="0.01"
              value={form.max_discount_amount}
              onChange={(e) => setForm((p) => ({ ...p, max_discount_amount: e.target.value }))}
            />
            <Input
              label="Total Usage Limit"
              type="number"
              value={form.usage_limit}
              onChange={(e) => setForm((p) => ({ ...p, usage_limit: e.target.value }))}
            />
            <Input
              label="Per-Customer Limit"
              type="number"
              value={form.per_customer_limit}
              onChange={(e) => setForm((p) => ({ ...p, per_customer_limit: e.target.value }))}
            />
          </div>
          <Input
            label="Description"
            placeholder="e.g. Launch welcome offer on orders above ₹3,000"
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          />
          <div className="flex flex-wrap gap-6">
            <label className="inline-flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
              />
              Active coupon
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={Boolean(form.is_public)}
                onChange={(e) => setForm((p) => ({ ...p, is_public: e.target.checked }))}
              />
              List publicly in Storefront Offers
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
}
