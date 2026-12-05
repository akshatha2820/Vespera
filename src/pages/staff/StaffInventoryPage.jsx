import { useCallback, useEffect, useState } from 'react';
import { PackagePlus, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { mapStaffError } from '@/lib/rbac';
import {
  adjustInventory,
  listInventoryMovements,
  listSuppliers,
} from '@/services/operationsService';
import {
  fetchStaffInventory,
  fetchStaffStockReceipts,
  processStaffStockReceipt,
  updateStaffInventoryThreshold,
} from '@/services/staffService';
import { formatDateTime, formatINR } from '@/utils/format';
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

export function StaffInventoryPage() {
  const { isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();

  const [items, setItems] = useState([]);
  const [movements, setMovements] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [tab, setTab] = useState('stock'); // 'stock' | 'movements' | 'receipts'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Stock adjustment modal
  const [adjustItem, setAdjustItem] = useState(null);
  const [adjustType, setAdjustType] = useState('manual_adjustment');
  const [adjustDelta, setAdjustDelta] = useState('0');
  const [adjustReason, setAdjustReason] = useState('');
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Threshold modal
  const [threshItem, setThreshItem] = useState(null);
  const [threshValue, setThreshValue] = useState('5');
  const [savingThresh, setSavingThresh] = useState(false);

  // Receipt modal
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptNum, setReceiptNum] = useState('');
  const [receiptSupplierId, setReceiptSupplierId] = useState('');
  const [receiptVariantId, setReceiptVariantId] = useState('');
  const [receiptQty, setReceiptQty] = useState('1');
  const [receiptCost, setReceiptCost] = useState('');
  const [receiptBatch, setReceiptBatch] = useState('');
  const [receiptNotes, setReceiptNotes] = useState('');
  const [savingReceipt, setSavingReceipt] = useState(false);

  const canAdjust = isMasterAdmin || can('inventory', 'edit');
  const canReceive = isMasterAdmin || can('inventory', 'create') || can('suppliers', 'create');
  const canViewCosts = isMasterAdmin || can('inventory_costs', 'view');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invRows, movRows, recRows, supRows] = await Promise.all([
        fetchStaffInventory(),
        listInventoryMovements().catch(() => []),
        can('suppliers', 'view') || can('inventory', 'create')
          ? fetchStaffStockReceipts().catch(() => [])
          : Promise.resolve([]),
        can('suppliers', 'view') ? listSuppliers().catch(() => []) : Promise.resolve([]),
      ]);
      setItems(invRows);
      setMovements(movRows);
      setReceipts(recRows);
      setSuppliers(supRows);
      if (invRows.length > 0 && !receiptVariantId) {
        setReceiptVariantId(invRows[0].variant_id);
      }
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, [can, receiptVariantId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveAdjust(e) {
    e?.preventDefault?.();
    if (!adjustItem) return;
    if (!adjustReason.trim()) {
      pushToast('Enter a reason for this stock adjustment.', 'error');
      return;
    }
    setSavingAdjust(true);
    try {
      await adjustInventory({
        variantId: adjustItem.variant_id,
        movementType: adjustType,
        quantityDelta: Number(adjustDelta),
        reason: adjustReason.trim(),
      });
      pushToast('Inventory stock updated atomically.', 'success');
      setAdjustItem(null);
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingAdjust(false);
    }
  }

  async function handleSaveThreshold(e) {
    e?.preventDefault?.();
    if (!threshItem) return;
    setSavingThresh(true);
    try {
      await updateStaffInventoryThreshold(threshItem.variant_id, Number(threshValue));
      pushToast('Low-stock alert threshold saved.', 'success');
      setThreshItem(null);
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingThresh(false);
    }
  }

  async function handleSubmitReceipt(e) {
    e?.preventDefault?.();
    if (!receiptNum.trim() || !receiptVariantId || Number(receiptQty) <= 0) {
      pushToast('Receipt number, variant, and positive quantity are required.', 'error');
      return;
    }
    setSavingReceipt(true);
    try {
      await processStaffStockReceipt({
        receiptNumber: receiptNum.trim(),
        supplierId: receiptSupplierId || null,
        items: [
          {
            variant_id: receiptVariantId,
            quantity_received: Number(receiptQty),
            unit_cost: canViewCosts && receiptCost !== '' ? Number(receiptCost) : null,
            batch_number: receiptBatch.trim() || null,
          },
        ],
        notes: receiptNotes.trim() || null,
      });
      pushToast(`Stock receipt ${receiptNum} processed.`, 'success');
      setReceiptOpen(false);
      setReceiptNum('');
      setReceiptCost('');
      setReceiptBatch('');
      setReceiptNotes('');
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingReceipt(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Staff Portal', to: '/staff' }, { label: 'Inventory & Stock' }]}
        title="Inventory & Stock Operations"
        description="Concurrency-safe stock control, low-stock threshold alerts, and atomic purchase receipts."
        actions={
          canReceive && (
            <Button variant="primary" onClick={() => setReceiptOpen(true)}>
              <PackagePlus className="h-4 w-4" aria-hidden="true" />
              Record Stock Receipt
            </Button>
          )
        }
      />

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={tab === 'stock' ? 'primary' : 'secondary'} onClick={() => setTab('stock')}>
          Stock Levels ({items.length})
        </Button>
        <Button size="sm" variant={tab === 'movements' ? 'primary' : 'secondary'} onClick={() => setTab('movements')}>
          Movements ({movements.length})
        </Button>
        <Button size="sm" variant={tab === 'receipts' ? 'primary' : 'secondary'} onClick={() => setTab('receipts')}>
          Receipts ({receipts.length})
        </Button>
      </div>

      {tab === 'stock' && (
        <SectionCard title="Variant Stock Levels">
          <DataTable
            loading={loading}
            error={error}
            onRetry={() => void load()}
            rows={items}
            rowKey={(r) => r.variant_id}
            searchFields={[(r) => r.sku, (r) => r.product_name, (r) => r.variant_name]}
            columns={[
              {
                key: 'sku',
                header: 'Fragrance / SKU',
                render: (r) => (
                  <div>
                    <p className="font-medium text-ink">{r.product_name}</p>
                    <p className="text-xs text-ink-muted">
                      {r.variant_name} · <span className="font-mono">{r.sku}</span>
                    </p>
                  </div>
                ),
              },
              {
                key: 'stock',
                header: 'Available / Total',
                render: (r) => (
                  <span className="text-xs font-medium text-ink">
                    {r.available_stock} avail / {r.current_stock} total ({r.reserved_stock} res)
                  </span>
                ),
              },
              {
                key: 'alert',
                header: 'Health',
                render: (r) => {
                  const tone =
                    r.available_stock <= 0
                      ? 'error'
                      : r.available_stock <= r.low_stock_threshold
                        ? 'warning'
                        : 'success';
                  const label =
                    r.available_stock <= 0
                      ? 'Out of Stock'
                      : r.available_stock <= r.low_stock_threshold
                        ? 'Low Stock'
                        : 'Healthy';
                  return <Badge tone={tone}>{label}</Badge>;
                },
              },
              {
                key: 'price',
                header: 'Selling Price',
                render: (r) => (
                  <span className="text-xs text-ink-muted">
                    {r.selling_price !== null ? formatINR(r.selling_price) : 'Protected'}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: 'Operations',
                render: (r) =>
                  canAdjust && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setAdjustItem(r);
                          setAdjustDelta('0');
                          setAdjustReason('');
                        }}
                      >
                        Adjust Stock
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setThreshItem(r);
                          setThreshValue(String(r.low_stock_threshold ?? 5));
                        }}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        Threshold ({r.low_stock_threshold})
                      </Button>
                    </div>
                  ),
              },
            ]}
          />
        </SectionCard>
      )}

      {tab === 'movements' && (
        <SectionCard title="Recent Inventory Movements">
          <DataTable
            loading={loading}
            rows={movements}
            rowKey={(r) => r.id}
            columns={[
              {
                key: 'variant',
                header: 'SKU',
                render: (r) => (
                  <span className="text-xs font-mono text-ink">{r.variant?.sku || r.variant_id}</span>
                ),
              },
              {
                key: 'type',
                header: 'Movement',
                render: (r) => <Badge tone="neutral">{String(r.movement_type).replace(/_/g, ' ')}</Badge>,
              },
              {
                key: 'delta',
                header: 'Change',
                render: (r) => (
                  <span className="text-xs font-semibold text-ink">
                    {r.quantity_change > 0 ? `+${r.quantity_change}` : r.quantity_change} (
                    {r.previous_quantity} → {r.resulting_quantity})
                  </span>
                ),
              },
              { key: 'reason', header: 'Reason', render: (r) => <span className="text-xs">{r.reason}</span> },
              {
                key: 'at',
                header: 'Timestamp',
                render: (r) => <span className="text-xs text-ink-muted">{formatDateTime(r.created_at)}</span>,
              },
            ]}
          />
        </SectionCard>
      )}

      {tab === 'receipts' && (
        <SectionCard title="Stock Receipts">
          <DataTable
            loading={loading}
            rows={receipts}
            rowKey={(r) => r.id}
            columns={[
              { key: 'num', header: 'Receipt #', render: (r) => <span className="font-mono text-xs">{r.receipt_number}</span> },
              { key: 'sup', header: 'Supplier', render: (r) => <span className="text-xs">{r.supplier_name_snapshot}</span> },
              { key: 'notes', header: 'Notes', render: (r) => <span className="text-xs text-ink-muted">{r.notes || '—'}</span> },
              {
                key: 'at',
                header: 'Received At',
                render: (r) => <span className="text-xs text-ink-muted">{formatDateTime(r.received_at)}</span>,
              },
            ]}
          />
        </SectionCard>
      )}

      {/* Adjust Stock Modal */}
      <Modal
        open={Boolean(adjustItem)}
        onClose={() => setAdjustItem(null)}
        title={`Adjust Stock — ${adjustItem?.sku || ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAdjustItem(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSaveAdjust()} loading={savingAdjust}>
              Apply Stock Adjustment
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveAdjust} className="space-y-4">
          <Select
            label="Movement Type"
            value={adjustType}
            onChange={(e) => setAdjustType(e.target.value)}
          >
            <option value="manual_adjustment">Manual Adjustment</option>
            <option value="damaged">Damaged / Breakage</option>
            <option value="stock_correction">Cycle Count Correction</option>
            <option value="return_restock">Return Restock</option>
          </Select>
          <Input
            label="Quantity Delta (use negative to deduct)"
            type="number"
            required
            value={adjustDelta}
            onChange={(e) => setAdjustDelta(e.target.value)}
          />
          <Input
            label="Reason"
            required
            placeholder="e.g., Physical cycle count reconciliation"
            value={adjustReason}
            onChange={(e) => setAdjustReason(e.target.value)}
          />
        </form>
      </Modal>

      {/* Low Stock Threshold Modal */}
      <Modal
        open={Boolean(threshItem)}
        onClose={() => setThreshItem(null)}
        title={`Alert Threshold — ${threshItem?.sku || ''}`}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setThreshItem(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSaveThreshold()} loading={savingThresh}>
              Save Threshold
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveThreshold} className="space-y-3">
          <Input
            label="Low Stock Alert Threshold"
            type="number"
            min="0"
            value={threshValue}
            onChange={(e) => setThreshValue(e.target.value)}
          />
        </form>
      </Modal>

      {/* Atomic Stock Receipt Modal */}
      <Modal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        title="Record Atomic Stock Receipt"
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setReceiptOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSubmitReceipt()} loading={savingReceipt}>
              Process Receipt
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmitReceipt} className="space-y-4">
          <Input
            label="Receipt Number"
            required
            placeholder="e.g., RCPT-2026-014"
            value={receiptNum}
            onChange={(e) => setReceiptNum(e.target.value)}
          />
          {suppliers.length > 0 && (
            <Select
              label="Supplier (Optional)"
              value={receiptSupplierId}
              onChange={(e) => setReceiptSupplierId(e.target.value)}
            >
              <option value="">Direct / Unspecified</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.supplier_name}
                </option>
              ))}
            </Select>
          )}
          <Select
            label="Variant Received"
            required
            value={receiptVariantId}
            onChange={(e) => setReceiptVariantId(e.target.value)}
          >
            {items.map((it) => (
              <option key={it.variant_id} value={it.variant_id}>
                {it.product_name} — {it.variant_name} ({it.sku})
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Quantity Received"
              type="number"
              min="1"
              required
              value={receiptQty}
              onChange={(e) => setReceiptQty(e.target.value)}
            />
            {canViewCosts && (
              <Input
                label="Unit Cost (INR, Optional)"
                type="number"
                step="0.01"
                value={receiptCost}
                onChange={(e) => setReceiptCost(e.target.value)}
              />
            )}
          </div>
          <Input
            label="Batch Number (Optional)"
            value={receiptBatch}
            onChange={(e) => setReceiptBatch(e.target.value)}
          />
          <Textarea
            label="Receipt Notes (Optional)"
            rows={2}
            value={receiptNotes}
            onChange={(e) => setReceiptNotes(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
