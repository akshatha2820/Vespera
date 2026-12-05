import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { listTaxCategories, saveTaxCategory, saveTaxRate } from '@/services/operationsService';
import { getStoreAndInvoiceSettings, saveInvoiceSettings } from '@/services/commerceService';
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
} from '@/components/ui';

export function TaxesPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canManage = can('taxes', 'manage_settings');

  const [categories, setCategories] = useState([]);
  const [invoiceSettings, setInvoiceSettings] = useState({
    id: null,
    legal_business_name: '',
    gstin: '',
    registered_address: '',
    state_code: '',
    invoice_prefix: '',
    credit_note_prefix: '',
    is_gst_confirmed: false,
  });
  const [loading, setLoading] = useState(true);
  const [catModal, setCatModal] = useState(false);
  const [catForm, setCatForm] = useState({ name: '', hsn_code: '', description: '' });
  const [rateModal, setRateModal] = useState(false);
  const [rateForm, setRateForm] = useState({
    tax_category_id: '',
    cgst_rate: '0',
    sgst_rate: '0',
    igst_rate: '0',
    is_tax_inclusive: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cats, settings] = await Promise.all([
        listTaxCategories(),
        getStoreAndInvoiceSettings(),
      ]);
      setCategories(cats);
      if (settings.invoiceSettings) {
        setInvoiceSettings((prev) => ({ ...prev, ...settings.invoiceSettings }));
      }
    } catch (err) {
      pushToast(err.message || 'Unable to load tax configuration.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveInvoiceSettings(e) {
    e.preventDefault();
    const gstErr = validateGstin(invoiceSettings.gstin);
    if (gstErr) {
      pushToast(gstErr, 'error');
      return;
    }
    try {
      const payload = {
        legal_business_name: invoiceSettings.legal_business_name?.trim() || null,
        gstin: invoiceSettings.gstin?.trim().toUpperCase() || null,
        registered_address: invoiceSettings.registered_address?.trim() || null,
        state_code: invoiceSettings.state_code?.trim() || null,
        invoice_prefix: invoiceSettings.invoice_prefix?.trim() || null,
        credit_note_prefix: invoiceSettings.credit_note_prefix?.trim() || null,
        is_gst_confirmed: Boolean(invoiceSettings.is_gst_confirmed),
      };
      if (invoiceSettings.id) payload.id = invoiceSettings.id;
      await saveInvoiceSettings(payload);
      pushToast('GST & invoice legal settings saved.', 'success');
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save GST settings.', 'error');
    }
  }

  async function handleSaveCategory(e) {
    e.preventDefault();
    const errMsg = validateRequired(catForm.name, 'Tax category name');
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    try {
      await saveTaxCategory(catForm);
      pushToast('Tax category created.', 'success');
      setCatModal(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save tax category.', 'error');
    }
  }

  async function handleSaveRate(e) {
    e.preventDefault();
    if (!rateForm.tax_category_id) {
      pushToast('Select a tax category.', 'error');
      return;
    }
    try {
      await saveTaxRate({
        tax_category_id: rateForm.tax_category_id,
        cgst_rate: Number(rateForm.cgst_rate),
        sgst_rate: Number(rateForm.sgst_rate),
        igst_rate: Number(rateForm.igst_rate),
        is_tax_inclusive: rateForm.is_tax_inclusive,
      });
      pushToast('Tax rate saved with effective timestamp.', 'success');
      setRateModal(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save tax rate.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'GST & Taxes' }]}
        title="GST & Tax Configuration"
        description="Unconfirmed legal & tax values remain blank by default. Confirm all GSTIN, HSN, and CGST/SGST/IGST rules with your accountant before enabling live invoicing."
      />

      <div
        role="note"
        className="rounded-md border border-semantic-warning/40 bg-ivory-secondary p-4 text-xs text-ink"
      >
        <strong>Compliance Notice:</strong> Configuring GST settings here does not constitute legal
        or tax verification. Historical orders and issued invoices keep immutable tax snapshots.
      </div>

      <SectionCard title="Legal Business & GST Registration">
        <form onSubmit={handleSaveInvoiceSettings} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Legal Business Name"
              disabled={!canManage}
              value={invoiceSettings.legal_business_name ?? ''}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, legal_business_name: e.target.value }))
              }
            />
            <Input
              label="GSTIN"
              placeholder="Unconfirmed — leave blank until confirmed"
              disabled={!canManage}
              value={invoiceSettings.gstin ?? ''}
              onChange={(e) => setInvoiceSettings((p) => ({ ...p, gstin: e.target.value }))}
            />
            <Input
              label="State Code"
              disabled={!canManage}
              value={invoiceSettings.state_code ?? ''}
              onChange={(e) => setInvoiceSettings((p) => ({ ...p, state_code: e.target.value }))}
            />
            <Input
              label="Invoice Number Prefix"
              disabled={!canManage}
              value={invoiceSettings.invoice_prefix ?? ''}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, invoice_prefix: e.target.value }))
              }
            />
          </div>
          <Input
            label="Registered Address"
            disabled={!canManage}
            value={invoiceSettings.registered_address ?? ''}
            onChange={(e) =>
              setInvoiceSettings((p) => ({ ...p, registered_address: e.target.value }))
            }
          />
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              disabled={!canManage}
              checked={Boolean(invoiceSettings.is_gst_confirmed)}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, is_gst_confirmed: e.target.checked }))
              }
            />
            Accountant-confirmed GST configuration ready
          </label>
          {canManage && (
            <div>
              <Button type="submit">Save Tax Legal Settings</Button>
            </div>
          )}
        </form>
      </SectionCard>

      <SectionCard
        title="Tax Categories & GST Rates"
        actions={
          canManage && (
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setRateModal(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Rate
              </Button>
              <Button size="sm" onClick={() => setCatModal(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Category
              </Button>
            </div>
          )
        }
      >
        <DataTable
          loading={loading}
          rows={categories}
          searchFields={['name', 'hsn_code']}
          emptyTitle="No tax categories configured"
          emptyDescription="Add accountant-verified HSN tax categories and CGST/SGST/IGST rates."
          columns={[
            { key: 'name', header: 'Category' },
            { key: 'hsn_code', header: 'HSN Code', render: (r) => r.hsn_code || '—' },
            {
              key: 'rates',
              header: 'Latest Rate',
              render: (r) => {
                const latest = r.rates?.[0];
                if (!latest) return <Badge tone="neutral">No rate</Badge>;
                return (
                  <span>
                    CGST {latest.cgst_rate}% · SGST {latest.sgst_rate}% · IGST {latest.igst_rate}%
                  </span>
                );
              },
            },
          ]}
        />
      </SectionCard>

      <Modal
        open={catModal}
        onClose={() => setCatModal(false)}
        title="New Tax Category"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCatModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="tax-cat-form">
              Save
            </Button>
          </>
        }
      >
        <form id="tax-cat-form" onSubmit={handleSaveCategory} className="space-y-4">
          <Input
            label="Category Name"
            required
            value={catForm.name}
            onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
          />
          <Input
            label="HSN Code"
            value={catForm.hsn_code}
            onChange={(e) => setCatForm((p) => ({ ...p, hsn_code: e.target.value }))}
          />
        </form>
      </Modal>

      <Modal
        open={rateModal}
        onClose={() => setRateModal(false)}
        title="Add Effective Tax Rate"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="tax-rate-form">
              Save Rate
            </Button>
          </>
        }
      >
        <form id="tax-rate-form" onSubmit={handleSaveRate} className="space-y-4">
          <Select
            label="Tax Category"
            required
            value={rateForm.tax_category_id}
            onChange={(e) => setRateForm((p) => ({ ...p, tax_category_id: e.target.value }))}
          >
            <option value="">Select category…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="CGST %"
              type="number"
              step="0.01"
              value={rateForm.cgst_rate}
              onChange={(e) => setRateForm((p) => ({ ...p, cgst_rate: e.target.value }))}
            />
            <Input
              label="SGST %"
              type="number"
              step="0.01"
              value={rateForm.sgst_rate}
              onChange={(e) => setRateForm((p) => ({ ...p, sgst_rate: e.target.value }))}
            />
            <Input
              label="IGST %"
              type="number"
              step="0.01"
              value={rateForm.igst_rate}
              onChange={(e) => setRateForm((p) => ({ ...p, igst_rate: e.target.value }))}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
