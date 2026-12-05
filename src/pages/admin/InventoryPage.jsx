import { useCallback, useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  adjustInventory,
  listInventory,
  listInventoryMovements,
  updateLowStockThreshold,
} from '@/services/operationsService';
import { formatDateTime } from '@/utils/format';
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

const MOVEMENT_TYPES = [
  { value: 'opening_stock', label: 'Opening Stock' },
  { value: 'purchase_receipt', label: 'Purchase Receipt' },
  { value: 'manual_adjustment', label: 'Manual Adjustment' },
  { value: 'return_receipt', label: 'Return Receipt' },
  { value: 'damage_or_loss', label: 'Damage or Loss' },
  { value: 'correction', label: 'Correction' },
];

export function InventoryPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canEdit = can('inventory', 'edit');

  const [items, setItems] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [adjustTarget, setAdjustTarget] = useState(null);
  const [movementType, setMovementType] = useState('manual_adjustment');
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [threshold, setThreshold] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [inv, movs] = await Promise.all([listInventory(), listInventoryMovements()]);
      setItems(inv);
      setMovements(movs);
    } catch (err) {
      setError(err.message || 'Unable to load inventory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAdjust(e) {
    e.preventDefault();
    if (!adjustTarget) return;
    const reasonErr = validateRequired(reason, 'Adjustment reason');
    const deltaNum = Number(delta);
    if (reasonErr || !Number.isInteger(deltaNum) || deltaNum === 0) {
      pushToast(reasonErr || 'Enter a non-zero integer quantity change.', 'error');
      return;
    }

    setSaving(true);
    try {
      await adjustInventory({
        variantId: adjustTarget.variant_id,
        movementType,
        quantityDelta: deltaNum,
        reason: reason.trim(),
      });
      if (threshold !== '' && Number(threshold) !== adjustTarget.low_stock_threshold) {
        await updateLowStockThreshold(adjustTarget.variant_id, Number(threshold));
      }
      pushToast('Inventory updated atomically and movement logged.', 'success');
      setAdjustTarget(null);
      await load();
    } catch (err) {
      pushToast(err.message || 'Inventory adjustment rejected.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Inventory & Stock' }]}
        title="Variant Inventory Control"
        description="Every stock change executes via a concurrency-safe database RPC and creates an immutable movement record."
      />

      <SectionCard title="Variant Stock Levels">
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={items}
          rowKey={(r) => r.variant_id}
          searchFields={[
            (r) => r.variant?.sku,
            (r) => r.variant?.variant_name,
            (r) => r.variant?.product?.name,
          ]}
          emptyTitle="No inventory records"
          emptyDescription="Create product variants first to track variant-level stock."
          columns={[
            {
              key: 'sku',
              header: 'SKU',
              render: (r) => <span className="font-mono text-xs">{r.variant?.sku}</span>,
            },
            {
              key: 'product',
              header: 'Product / Variant',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.variant?.product?.name}</p>
                  <p className="text-xs text-ink-muted">{r.variant?.variant_name}</p>
                </div>
              ),
            },
            { key: 'current_stock', header: 'Current' },
            { key: 'reserved_stock', header: 'Reserved' },
            {
              key: 'available_stock',
              header: 'Available',
              render: (r) => (
                <Badge
                  tone={
                    r.available_stock <= 0
                      ? 'error'
                      : r.available_stock <= r.low_stock_threshold
                        ? 'warning'
                        : 'success'
                  }
                >
                  {r.available_stock}
                </Badge>
              ),
            },
            { key: 'low_stock_threshold', header: 'Threshold' },
            {
              key: 'actions',
              header: 'Adjust',
              render: (r) =>
                canEdit && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setAdjustTarget(r);
                      setDelta('');
                      setReason('');
                      setThreshold(String(r.low_stock_threshold));
                    }}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    Adjust
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>

      <SectionCard title="Stock Movement Ledger">
        <DataTable
          loading={loading}
          rows={movements}
          searchFields={[(r) => r.variant?.sku, 'reason', 'movement_type']}
          emptyTitle="No stock movements logged"
          emptyDescription="Adjustments and receipts will appear here."
          columns={[
            {
              key: 'sku',
              header: 'SKU',
              render: (r) => <span className="font-mono text-xs">{r.variant?.sku}</span>,
            },
            {
              key: 'movement_type',
              header: 'Type',
              render: (r) => r.movement_type.replace(/_/g, ' '),
            },
            {
              key: 'quantity_change',
              header: 'Delta',
              render: (r) => (
                <span
                  className={
                    r.quantity_change > 0
                      ? 'text-semantic-success font-medium'
                      : 'text-semantic-error font-medium'
                  }
                >
                  {r.quantity_change > 0 ? `+${r.quantity_change}` : r.quantity_change}
                </span>
              ),
            },
            { key: 'previous_quantity', header: 'Prev' },
            { key: 'resulting_quantity', header: 'Result' },
            { key: 'reason', header: 'Reason' },
            {
              key: 'created_at',
              header: 'Timestamp',
              render: (r) => formatDateTime(r.created_at),
            },
          ]}
        />
      </SectionCard>

      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Adjust Stock — ${adjustTarget?.variant?.sku ?? ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAdjustTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="inv-form" loading={saving}>
              Commit Adjustment
            </Button>
          </>
        }
      >
        <form id="inv-form" onSubmit={handleAdjust} className="space-y-4">
          <Select
            label="Movement Type"
            value={movementType}
            onChange={(e) => setMovementType(e.target.value)}
          >
            {MOVEMENT_TYPES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
          <Input
            label="Quantity Change (positive to add, negative to deduct)"
            type="number"
            required
            value={delta}
            onChange={(e) => setDelta(e.target.value)}
          />
          <Input
            label="Reason"
            required
            placeholder="e.g. Cycle count adjustment or damaged vial"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Input
            label="Low-Stock Alert Threshold"
            type="number"
            min="0"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
