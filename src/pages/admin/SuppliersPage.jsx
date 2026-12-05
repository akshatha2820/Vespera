import { useCallback, useEffect, useState } from 'react';
import { PackagePlus, Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { listProducts } from '@/services/catalogueService';
import {
  listStockReceipts,
  listSuppliers,
  recordStockReceipt,
  saveSupplier,
} from '@/services/operationsService';
import { formatDateTime } from '@/utils/format';
import { validateGstin, validateRequired } from '@/utils/validation';
import {
  Badge,
  Button,
  DataTable,
  Input,
  Modal,
  PageHeader,
  SectionCard,
  Select,
  statusTone,
  Textarea,
} from '@/components/ui';

const SUPPLIER_TYPES = [
  'Fragrance & Ingredients',
  'Glass Bottles',
  'Caps & Packaging',
  'Labels & Printing',
  'Gift Boxes',
];

export function SuppliersPage() {
  const { can, isMasterAdmin } = useAuth();
  const { pushToast } = useToast();
  const canCreate = can('suppliers', 'create');
  const canEdit = can('suppliers', 'edit');

  const [suppliers, setSuppliers] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [supModal, setSupModal] = useState(false);
  const [supForm, setSupForm] = useState({
    id: null,
    supplier_name: '',
    supplier_category: SUPPLIER_TYPES[0],
    contact_person: '',
    email: '',
    phone: '',
    address: '',
    gstin: '',
    notes: '',
    status: 'active',
  });

  const [recModal, setRecModal] = useState(false);
  const [recForm, setRecForm] = useState({
    receiptNumber: '',
    supplierId: '',
    variantId: '',
    quantityReceived: '',
    unitCost: '',
    batchNumber: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sups, recs, prods] = await Promise.all([
        listSuppliers(),
        listStockReceipts(),
        listProducts(),
      ]);
      setSuppliers(sups);
      setReceipts(recs);
      setVariants(
        prods.flatMap((p) => (p.variants ?? []).map((v) => ({ ...v, productName: p.name }))),
      );
    } catch (err) {
      setError(err.message || 'Unable to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveSupplier(e) {
    e.preventDefault();
    const nameErr = validateRequired(supForm.supplier_name, 'Supplier name');
    const gstErr = validateGstin(supForm.gstin);
    if (nameErr || gstErr) {
      pushToast(nameErr || gstErr, 'error');
      return;
    }
    try {
      const payload = {
        ...supForm,
        gstin: supForm.gstin.trim().toUpperCase() || null,
      };
      if (!payload.id) delete payload.id;
      await saveSupplier(payload);
      pushToast('Supplier saved.', 'success');
      setSupModal(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save supplier.', 'error');
    }
  }

  async function handleRecordReceipt(e) {
    e.preventDefault();
    if (!recForm.receiptNumber || !recForm.variantId || Number(recForm.quantityReceived) <= 0) {
      pushToast('Enter receipt number, variant, and positive quantity.', 'error');
      return;
    }
    try {
      const supplier = suppliers.find((s) => s.id === recForm.supplierId) ?? null;
      await recordStockReceipt({
        receiptNumber: recForm.receiptNumber.trim(),
        supplier,
        variantId: recForm.variantId,
        quantityReceived: Number(recForm.quantityReceived),
        unitCost: isMasterAdmin ? recForm.unitCost : null,
        batchNumber: recForm.batchNumber,
        notes: recForm.notes,
      });
      pushToast('Incoming stock receipt recorded and inventory updated.', 'success');
      setRecModal(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to record stock receipt.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Suppliers & Receipts' }]}
        title="Suppliers & Stock Receipts"
        description="Manage ingredient, bottle, packaging, and printing partners with immutable receipt snapshots."
        actions={
          <div className="flex gap-2">
            {canCreate && (
              <Button variant="secondary" onClick={() => setRecModal(true)}>
                <PackagePlus className="h-4 w-4" aria-hidden="true" />
                Receive Stock
              </Button>
            )}
            {canCreate && (
              <Button
                onClick={() => {
                  setSupForm({
                    id: null,
                    supplier_name: '',
                    supplier_category: SUPPLIER_TYPES[0],
                    contact_person: '',
                    email: '',
                    phone: '',
                    address: '',
                    gstin: '',
                    notes: '',
                    status: 'active',
                  });
                  setSupModal(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Supplier
              </Button>
            )}
          </div>
        }
      />

      <SectionCard title="Suppliers Directory">
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={suppliers}
          searchFields={['supplier_name', 'supplier_category', 'contact_person', 'gstin']}
          emptyTitle="No suppliers recorded"
          emptyDescription="Add verified packaging, bottle, or fragrance ingredient suppliers."
          columns={[
            {
              key: 'supplier_name',
              header: 'Supplier',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.supplier_name}</p>
                  <p className="text-xs text-ink-muted">{r.supplier_category}</p>
                </div>
              ),
            },
            { key: 'contact_person', header: 'Contact' },
            { key: 'phone', header: 'Phone' },
            { key: 'gstin', header: 'GSTIN', render: (r) => r.gstin || '—' },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (r) =>
                canEdit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSupForm({
                        id: r.id,
                        supplier_name: r.supplier_name ?? '',
                        supplier_category: r.supplier_category ?? SUPPLIER_TYPES[0],
                        contact_person: r.contact_person ?? '',
                        email: r.email ?? '',
                        phone: r.phone ?? '',
                        address: r.address ?? '',
                        gstin: r.gstin ?? '',
                        notes: r.notes ?? '',
                        status: r.status ?? 'active',
                      });
                      setSupModal(true);
                    }}
                  >
                    Edit
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="Stock Receipt History"
        subtitle="Preserves supplier name and GSTIN snapshots at time of receipt."
      >
        <DataTable
          loading={loading}
          rows={receipts}
          searchFields={['receipt_number', 'supplier_name_snapshot']}
          emptyTitle="No incoming stock receipts yet"
          emptyDescription="Use Receive Stock above to record incoming variant batches."
          columns={[
            { key: 'receipt_number', header: 'Receipt #' },
            { key: 'supplier_name_snapshot', header: 'Supplier Snapshot' },
            {
              key: 'supplier_gstin_snapshot',
              header: 'GSTIN Snapshot',
              render: (r) => r.supplier_gstin_snapshot || '—',
            },
            {
              key: 'received_at',
              header: 'Received At',
              render: (r) => formatDateTime(r.received_at),
            },
          ]}
        />
      </SectionCard>

      <Modal
        open={supModal}
        onClose={() => setSupModal(false)}
        title={supForm.id ? 'Edit Supplier' : 'New Supplier'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSupModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="sup-form">
              Save Supplier
            </Button>
          </>
        }
      >
        <form id="sup-form" onSubmit={handleSaveSupplier} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Supplier Name"
              required
              value={supForm.supplier_name}
              onChange={(e) => setSupForm((p) => ({ ...p, supplier_name: e.target.value }))}
            />
            <Select
              label="Category"
              value={supForm.supplier_category}
              onChange={(e) => setSupForm((p) => ({ ...p, supplier_category: e.target.value }))}
            >
              {SUPPLIER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
            <Input
              label="Contact Person"
              value={supForm.contact_person ?? ''}
              onChange={(e) => setSupForm((p) => ({ ...p, contact_person: e.target.value }))}
            />
            <Input
              label="Email"
              type="email"
              value={supForm.email ?? ''}
              onChange={(e) => setSupForm((p) => ({ ...p, email: e.target.value }))}
            />
            <Input
              label="Phone"
              value={supForm.phone ?? ''}
              onChange={(e) => setSupForm((p) => ({ ...p, phone: e.target.value }))}
            />
            <Input
              label="GSTIN (if applicable)"
              value={supForm.gstin ?? ''}
              onChange={(e) => setSupForm((p) => ({ ...p, gstin: e.target.value }))}
            />
            <Select
              label="Status"
              value={supForm.status}
              onChange={(e) => setSupForm((p) => ({ ...p, status: e.target.value }))}
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </Select>
          </div>
          <Textarea
            label="Address"
            rows={2}
            value={supForm.address ?? ''}
            onChange={(e) => setSupForm((p) => ({ ...p, address: e.target.value }))}
          />
          <Textarea
            label="Notes"
            rows={2}
            value={supForm.notes ?? ''}
            onChange={(e) => setSupForm((p) => ({ ...p, notes: e.target.value }))}
          />
        </form>
      </Modal>

      <Modal
        open={recModal}
        onClose={() => setRecModal(false)}
        title="Record Incoming Stock Receipt"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRecModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="rec-form">
              Post Stock Receipt
            </Button>
          </>
        }
      >
        <form id="rec-form" onSubmit={handleRecordReceipt} className="space-y-4">
          <Input
            label="Receipt Number"
            required
            placeholder="e.g. GRN-2026-001"
            value={recForm.receiptNumber}
            onChange={(e) => setRecForm((p) => ({ ...p, receiptNumber: e.target.value }))}
          />
          <Select
            label="Supplier"
            value={recForm.supplierId}
            onChange={(e) => setRecForm((p) => ({ ...p, supplierId: e.target.value }))}
          >
            <option value="">Select supplier…</option>
            {suppliers
              .filter((s) => s.status === 'active')
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.supplier_name}
                </option>
              ))}
          </Select>
          <Select
            label="Product Variant"
            required
            value={recForm.variantId}
            onChange={(e) => setRecForm((p) => ({ ...p, variantId: e.target.value }))}
          >
            <option value="">Select variant…</option>
            {variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.productName} — {v.variant_name} ({v.sku})
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Quantity Received"
              type="number"
              min="1"
              required
              value={recForm.quantityReceived}
              onChange={(e) => setRecForm((p) => ({ ...p, quantityReceived: e.target.value }))}
            />
            <Input
              label="Batch Number"
              value={recForm.batchNumber}
              onChange={(e) => setRecForm((p) => ({ ...p, batchNumber: e.target.value }))}
            />
          </div>
          {isMasterAdmin && (
            <Input
              label="Unit Cost (INR — Master Admin only)"
              type="number"
              step="0.01"
              value={recForm.unitCost}
              onChange={(e) => setRecForm((p) => ({ ...p, unitCost: e.target.value }))}
            />
          )}
          <Textarea
            label="Notes"
            rows={2}
            value={recForm.notes}
            onChange={(e) => setRecForm((p) => ({ ...p, notes: e.target.value }))}
          />
        </form>
      </Modal>
    </div>
  );
}
