import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { listProducts, saveVariant } from '@/services/catalogueService';
import { formatINR } from '@/utils/format';
import { validatePricePair } from '@/utils/validation';
import { Button, DataTable, Input, Modal, PageHeader, SectionCard } from '@/components/ui';

export function PricingPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canEdit = can('pricing', 'edit');

  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [mrp, setMrp] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const products = await listProducts();
      const flat = products.flatMap((p) =>
        (p.variants ?? []).map((v) => ({ ...v, productName: p.name })),
      );
      setVariants(flat);
    } catch (err) {
      setError(err.message || 'Failed to load variant pricing.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e) {
    e.preventDefault();
    if (!editing) return;
    const errMsg = validatePricePair(mrp, sellingPrice);
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    setSaving(true);
    try {
      await saveVariant({
        id: editing.id,
        mrp: Number(mrp),
        selling_price: Number(sellingPrice),
      });
      pushToast('Variant pricing updated.', 'success');
      setEditing(null);
      await load();
    } catch (err) {
      pushToast(err.message || 'Unable to update pricing.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Pricing & MRP' }]}
        title="Variant Pricing (INR)"
        description="Manage MRP and selling prices per variant. Historical order items retain their original purchase prices."
      />

      <SectionCard>
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={variants}
          searchFields={['sku', 'variant_name', 'productName']}
          emptyTitle="No sellable variants priced"
          emptyDescription="Add variants inside Products & Variants to configure MRP and selling price."
          columns={[
            { key: 'sku', header: 'SKU', render: (r) => <span className="font-mono">{r.sku}</span> },
            {
              key: 'productName',
              header: 'Product / Variant',
              render: (r) => `${r.productName} — ${r.variant_name}`,
            },
            { key: 'mrp', header: 'MRP', render: (r) => formatINR(r.mrp) },
            {
              key: 'selling_price',
              header: 'Selling Price',
              render: (r) => formatINR(r.selling_price),
            },
            {
              key: 'discount',
              header: 'Discount',
              render: (r) => {
                const disc = Number(r.mrp) - Number(r.selling_price);
                const pct = r.mrp > 0 ? Math.round((disc / r.mrp) * 100) : 0;
                return disc > 0 ? `${formatINR(disc)} (${pct}%)` : '—';
              },
            },
            {
              key: 'actions',
              header: 'Action',
              render: (r) =>
                canEdit && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEditing(r);
                      setMrp(String(r.mrp));
                      setSellingPrice(String(r.selling_price));
                    }}
                  >
                    Edit Price
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Update Price — ${editing?.sku ?? ''}`}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" form="price-form" loading={saving}>
              Save Pricing
            </Button>
          </>
        }
      >
        <form id="price-form" onSubmit={handleSave} className="space-y-4">
          <Input
            label="MRP (INR)"
            type="number"
            step="0.01"
            min="0"
            required
            value={mrp}
            onChange={(e) => setMrp(e.target.value)}
          />
          <Input
            label="Selling Price (INR)"
            type="number"
            step="0.01"
            min="0"
            required
            value={sellingPrice}
            onChange={(e) => setSellingPrice(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
