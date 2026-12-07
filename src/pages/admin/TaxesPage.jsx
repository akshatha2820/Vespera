import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  listIndianStates,
  listTaxCategories,
  saveTaxCategory,
  saveTaxRate,
  toggleTaxRateActive,
} from '@/services/operationsService';
import { getStoreAndInvoiceSettings, saveInvoiceSettings } from '@/services/commerceService';
import { GST_SLAB_PRESETS, validateHsnCode, validatePan } from '@/utils/gst';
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
  Textarea,
} from '@/components/ui';

export function TaxesPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canManage =
    can('taxes', 'manage_settings') ||
    can('settings_tax', 'manage_settings') ||
    can('settings_business', 'manage_settings') ||
    can('settings_invoice', 'manage_settings');

  const [categories, setCategories] = useState([]);
  const [indianStates, setIndianStates] = useState([]);
  const [invoiceSettings, setInvoiceSettings] = useState({
    id: null,
    legal_business_name: '',
    trade_name: '',
    pan: '',
    gstin: '',
    gst_registration_mode: 'unregistered',
    registered_address: '',
    state_code: '',
    invoice_prefix: '',
    credit_note_prefix: '',
    invoice_issue_trigger: 'online_paid_cod_shipped',
    shipping_tax_mode: 'apportion_goods_rate',
    shipping_fixed_tax_rate: '0',
    shipping_tax_inclusive: true,
    enable_round_off: false,
    print_bank_details: false,
    bank_details: { bank_name: '', account_name: '', ifsc: '', account_number_masked: '', branch: '' },
    terms_and_notes: '',
    is_gst_confirmed: false,
  });
  const [loading, setLoading] = useState(true);
  const [savingLegal, setSavingLegal] = useState(false);

  const [catModal, setCatModal] = useState(false);
  const [catForm, setCatForm] = useState({ name: '', hsn_code: '', description: '' });

  const [rateModal, setRateModal] = useState(false);
  const [rateForm, setRateForm] = useState({
    tax_category_id: '',
    preset_bps: '1800',
    label: '18% GST',
    cgst_rate: '9',
    sgst_rate: '9',
    utgst_rate: '9',
    igst_rate: '18',
    is_tax_inclusive: true,
    effective_from: '',
    effective_to: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cats, settings, states] = await Promise.all([
        listTaxCategories(),
        getStoreAndInvoiceSettings(),
        listIndianStates().catch(() => []),
      ]);
      setCategories(cats);
      setIndianStates(states);
      if (settings.invoiceSettings) {
        const s = settings.invoiceSettings;
        setInvoiceSettings((prev) => ({
          ...prev,
          ...s,
          shipping_fixed_tax_rate: String(s.shipping_fixed_tax_rate ?? 0),
          bank_details: {
            ...prev.bank_details,
            ...(s.bank_details && typeof s.bank_details === 'object' ? s.bank_details : {}),
          },
        }));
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

  function applySlabPreset(bpsString) {
    const bps = Number(bpsString);
    if (!Number.isFinite(bps)) return;
    const totalPct = bps / 100;
    const halfPct = totalPct / 2;
    const preset = GST_SLAB_PRESETS.find((p) => String(p.rateBps) === String(bps));
    setRateForm((p) => ({
      ...p,
      preset_bps: String(bps),
      label: preset ? `${totalPct}% GST` : p.label,
      cgst_rate: String(halfPct),
      sgst_rate: String(halfPct),
      utgst_rate: String(halfPct),
      igst_rate: String(totalPct),
    }));
  }

  async function handleSaveInvoiceSettings(e) {
    e.preventDefault();
    const gstErr = validateGstin(invoiceSettings.gstin);
    if (gstErr) {
      pushToast(gstErr, 'error');
      return;
    }
    const panErr = validatePan(invoiceSettings.pan);
    if (panErr) {
      pushToast(panErr, 'error');
      return;
    }
    if (invoiceSettings.is_gst_confirmed && invoiceSettings.gst_registration_mode === 'regular') {
      if (!invoiceSettings.gstin?.trim() || !invoiceSettings.state_code?.trim()) {
        pushToast(
          'Regular GST confirmed mode requires a valid GSTIN and Registered State.',
          'error',
        );
        return;
      }
    }

    setSavingLegal(true);
    try {
      const payload = {
        legal_business_name: invoiceSettings.legal_business_name?.trim() || null,
        trade_name: invoiceSettings.trade_name?.trim() || null,
        pan: invoiceSettings.pan?.trim().toUpperCase() || null,
        gstin: invoiceSettings.gstin?.trim().toUpperCase() || null,
        gst_registration_mode: invoiceSettings.gst_registration_mode || 'unregistered',
        registered_address: invoiceSettings.registered_address?.trim() || null,
        state_code: invoiceSettings.state_code?.trim().toUpperCase() || null,
        invoice_prefix: invoiceSettings.invoice_prefix?.trim() || null,
        credit_note_prefix: invoiceSettings.credit_note_prefix?.trim() || null,
        invoice_issue_trigger: invoiceSettings.invoice_issue_trigger || 'online_paid_cod_shipped',
        shipping_tax_mode: invoiceSettings.shipping_tax_mode || 'apportion_goods_rate',
        shipping_fixed_tax_rate: Number(invoiceSettings.shipping_fixed_tax_rate || 0),
        shipping_tax_inclusive: Boolean(invoiceSettings.shipping_tax_inclusive),
        enable_round_off: Boolean(invoiceSettings.enable_round_off),
        print_bank_details: Boolean(invoiceSettings.print_bank_details),
        bank_details: invoiceSettings.bank_details || {},
        terms_and_notes: invoiceSettings.terms_and_notes?.trim() || null,
        is_gst_confirmed: Boolean(invoiceSettings.is_gst_confirmed),
      };
      if (invoiceSettings.id) payload.id = invoiceSettings.id;
      await saveInvoiceSettings(payload);
      pushToast('Business, GST & invoice configuration saved.', 'success');
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save GST settings.', 'error');
    } finally {
      setSavingLegal(false);
    }
  }

  async function handleSaveCategory(e) {
    e.preventDefault();
    const errMsg = validateRequired(catForm.name, 'Tax category name');
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    const hsnErr = validateHsnCode(catForm.hsn_code);
    if (hsnErr) {
      pushToast(hsnErr, 'error');
      return;
    }
    try {
      await saveTaxCategory(catForm);
      pushToast('Tax category saved.', 'success');
      setCatModal(false);
      setCatForm({ name: '', hsn_code: '', description: '' });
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
      const cgst = Number(rateForm.cgst_rate || 0);
      const sgst = Number(rateForm.sgst_rate || 0);
      const igst = Number(rateForm.igst_rate || 0);
      await saveTaxRate({
        tax_category_id: rateForm.tax_category_id,
        label: rateForm.label,
        cgst_rate: cgst,
        sgst_rate: sgst,
        utgst_rate: Number(rateForm.utgst_rate ?? sgst),
        igst_rate: igst,
        rate_bps: Math.round((igst || cgst + sgst) * 100),
        is_tax_inclusive: Boolean(rateForm.is_tax_inclusive),
        effective_from: rateForm.effective_from ? new Date(rateForm.effective_from).toISOString() : undefined,
        effective_to: rateForm.effective_to ? new Date(rateForm.effective_to).toISOString() : null,
      });
      pushToast('Effective-dated tax rate saved.', 'success');
      setRateModal(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save tax rate.', 'error');
    }
  }

  async function handleToggleRate(rate) {
    try {
      await toggleTaxRateActive(rate.id, !rate.is_active);
      pushToast(rate.is_active ? 'Tax rate deactivated.' : 'Tax rate activated.', 'info');
      await load();
    } catch (err) {
      pushToast(err.message || 'Unable to update rate status.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Business, GST & Invoices' }]}
        title="Business, GST & Invoice Settings"
        description="Configure legal registration, place-of-supply state, effective-dated HSN tax slabs, shipping tax rules, and invoice numbering. Unconfirmed fields keep invoicing disabled."
        actions={
          <Badge tone={invoiceSettings.is_gst_confirmed ? 'success' : 'warning'}>
            {invoiceSettings.is_gst_confirmed
              ? `GST Confirmed (${invoiceSettings.gst_registration_mode})`
              : 'Not Configured — Zero GST Billed'}
          </Badge>
        }
      />

      <div
        role="note"
        className="rounded-md border border-semantic-warning/40 bg-ivory-secondary p-4 text-xs text-ink"
      >
        <strong>Compliance Notice:</strong> Rates, HSN codes, GSTIN, and shipping tax treatment must be
        verified with Vespera&apos;s accountant. Historical orders and issued invoices keep immutable
        tax snapshots and are never altered by later edits here.
      </div>

      <SectionCard title="Legal Business Profile, GST Mode & Invoice Rules">
        <form onSubmit={handleSaveInvoiceSettings} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Select
              label="GST Registration Status"
              disabled={!canManage}
              value={invoiceSettings.gst_registration_mode || 'unregistered'}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, gst_registration_mode: e.target.value }))
              }
            >
              <option value="unregistered">Unregistered (No GST charged — Bill of Supply)</option>
              <option value="regular">Regular GST Registered (Tax Invoice)</option>
              <option value="composition">Composition Scheme (No GST charged — Bill of Supply)</option>
            </Select>
            <Input
              label="Legal Business Name"
              disabled={!canManage}
              value={invoiceSettings.legal_business_name ?? ''}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, legal_business_name: e.target.value }))
              }
            />
            <Input
              label="Trade Name"
              disabled={!canManage}
              value={invoiceSettings.trade_name ?? ''}
              onChange={(e) => setInvoiceSettings((p) => ({ ...p, trade_name: e.target.value }))}
            />
            <Input
              label="GSTIN"
              placeholder="e.g. 29AABCV1234D1Z5"
              disabled={!canManage}
              value={invoiceSettings.gstin ?? ''}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))
              }
            />
            <Input
              label="PAN (Optional)"
              placeholder="e.g. AABCV1234D"
              disabled={!canManage}
              value={invoiceSettings.pan ?? ''}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, pan: e.target.value.toUpperCase() }))
              }
            />
            {indianStates.length > 0 ? (
              <Select
                label="Registered Business State (Origin)"
                disabled={!canManage}
                value={invoiceSettings.state_code ?? ''}
                onChange={(e) => setInvoiceSettings((p) => ({ ...p, state_code: e.target.value }))}
              >
                <option value="">Select state…</option>
                {indianStates.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.name} ({st.code} · {st.gst_state_code}
                    {st.is_ut_without_legislature ? ' · UT-UTGST' : ''})
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                label="State Code"
                placeholder="e.g. KA"
                disabled={!canManage}
                value={invoiceSettings.state_code ?? ''}
                onChange={(e) =>
                  setInvoiceSettings((p) => ({ ...p, state_code: e.target.value.toUpperCase() }))
                }
              />
            )}
          </div>

          <Input
            label="Registered Business Address"
            disabled={!canManage}
            value={invoiceSettings.registered_address ?? ''}
            onChange={(e) =>
              setInvoiceSettings((p) => ({ ...p, registered_address: e.target.value }))
            }
          />

          <div className="border-t border-champagne pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Select
              label="Shipping & COD Tax Treatment"
              disabled={!canManage}
              value={invoiceSettings.shipping_tax_mode || 'apportion_goods_rate'}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, shipping_tax_mode: e.target.value }))
              }
            >
              <option value="apportion_goods_rate">Apportion at Goods Rates (Default)</option>
              <option value="fixed_rate">Fixed Separate Rate</option>
              <option value="exempt">Exempt / Zero Tax</option>
            </Select>
            {invoiceSettings.shipping_tax_mode === 'fixed_rate' && (
              <Input
                label="Shipping Fixed Tax %"
                type="number"
                step="0.01"
                disabled={!canManage}
                value={invoiceSettings.shipping_fixed_tax_rate ?? '0'}
                onChange={(e) =>
                  setInvoiceSettings((p) => ({ ...p, shipping_fixed_tax_rate: e.target.value }))
                }
              />
            )}
            <Select
              label="Shipping Fee Tax Mode"
              disabled={!canManage}
              value={invoiceSettings.shipping_tax_inclusive !== false ? 'inclusive' : 'exclusive'}
              onChange={(e) =>
                setInvoiceSettings((p) => ({
                  ...p,
                  shipping_tax_inclusive: e.target.value === 'inclusive',
                }))
              }
            >
              <option value="inclusive">Tax Inclusive</option>
              <option value="exclusive">Tax Exclusive</option>
            </Select>
            <Select
              label="Invoice Issue Trigger"
              disabled={!canManage}
              value={invoiceSettings.invoice_issue_trigger || 'online_paid_cod_shipped'}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, invoice_issue_trigger: e.target.value }))
              }
            >
              <option value="online_paid_cod_shipped">Online when Paid · COD when Shipped</option>
              <option value="all_confirmed">When Order Confirmed</option>
              <option value="manual_only">Manual Admin Issue Only</option>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Invoice Series Prefix"
              placeholder="e.g. VSP"
              disabled={!canManage}
              value={invoiceSettings.invoice_prefix ?? ''}
              onChange={(e) =>
                setInvoiceSettings((p) => ({ ...p, invoice_prefix: e.target.value.toUpperCase() }))
              }
            />
            <Input
              label="Credit Note Series Prefix"
              placeholder="e.g. VSP-CN"
              disabled={!canManage}
              value={invoiceSettings.credit_note_prefix ?? ''}
              onChange={(e) =>
                setInvoiceSettings((p) => ({
                  ...p,
                  credit_note_prefix: e.target.value.toUpperCase(),
                }))
              }
            />
          </div>

          <Textarea
            label="Invoice Terms & Footer Notes"
            rows={2}
            disabled={!canManage}
            placeholder="Terms, return notes, or jurisdiction footer printed on issued PDFs"
            value={invoiceSettings.terms_and_notes ?? ''}
            onChange={(e) =>
              setInvoiceSettings((p) => ({ ...p, terms_and_notes: e.target.value }))
            }
          />

          <div className="flex flex-wrap gap-6 text-sm text-ink">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={Boolean(invoiceSettings.enable_round_off)}
                onChange={(e) =>
                  setInvoiceSettings((p) => ({ ...p, enable_round_off: e.target.checked }))
                }
              />
              Enable grand-total rupee round-off line
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={Boolean(invoiceSettings.print_bank_details)}
                onChange={(e) =>
                  setInvoiceSettings((p) => ({ ...p, print_bank_details: e.target.checked }))
                }
              />
              Print bank details on issued invoices
            </label>
            <label className="inline-flex items-center gap-2 font-medium">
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
          </div>

          {invoiceSettings.print_bank_details && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded border border-champagne bg-ivory-secondary/50 p-4">
              <Input
                label="Account Holder"
                disabled={!canManage}
                value={invoiceSettings.bank_details?.account_name ?? ''}
                onChange={(e) =>
                  setInvoiceSettings((p) => ({
                    ...p,
                    bank_details: { ...p.bank_details, account_name: e.target.value },
                  }))
                }
              />
              <Input
                label="Bank Name"
                disabled={!canManage}
                value={invoiceSettings.bank_details?.bank_name ?? ''}
                onChange={(e) =>
                  setInvoiceSettings((p) => ({
                    ...p,
                    bank_details: { ...p.bank_details, bank_name: e.target.value },
                  }))
                }
              />
              <Input
                label="IFSC Code"
                disabled={!canManage}
                value={invoiceSettings.bank_details?.ifsc ?? ''}
                onChange={(e) =>
                  setInvoiceSettings((p) => ({
                    ...p,
                    bank_details: { ...p.bank_details, ifsc: e.target.value.toUpperCase() },
                  }))
                }
              />
              <Input
                label="Account Number (Display)"
                disabled={!canManage}
                value={invoiceSettings.bank_details?.account_number_masked ?? ''}
                onChange={(e) =>
                  setInvoiceSettings((p) => ({
                    ...p,
                    bank_details: { ...p.bank_details, account_number_masked: e.target.value },
                  }))
                }
              />
            </div>
          )}

          {canManage && (
            <div>
              <Button type="submit" loading={savingLegal}>
                Save Tax Legal Settings
              </Button>
            </div>
          )}
        </form>
      </SectionCard>

      <SectionCard
        title="Tax Categories, HSN Codes & Effective-Dated GST Rates"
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
          emptyDescription="Add accountant-verified HSN tax categories and effective-dated CGST/SGST/UTGST/IGST rates."
          columns={[
            { key: 'name', header: 'Category' },
            { key: 'hsn_code', header: 'HSN Code', render: (r) => r.hsn_code || '—' },
            {
              key: 'rates',
              header: 'Current Active Rate',
              render: (r) => {
                const active = (r.rates ?? []).find((rt) => rt.is_active) ?? r.rates?.[0];
                if (!active) return <Badge tone="neutral">No rate</Badge>;
                return (
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={active.is_active ? 'success' : 'neutral'}>
                        {active.label || `${active.igst_rate}% GST`}
                      </Badge>
                      <span className="text-taupe">
                        {active.is_tax_inclusive ? 'Inclusive' : 'Exclusive'}
                      </span>
                    </div>
                    <p className="text-ink-muted">
                      CGST {active.cgst_rate}% · SGST {active.sgst_rate}% · UTGST{' '}
                      {active.utgst_rate ?? active.sgst_rate}% · IGST {active.igst_rate}%
                    </p>
                  </div>
                );
              },
            },
            {
              key: 'actions',
              header: 'History / Status',
              render: (r) => {
                const latest = r.rates?.[0];
                if (!latest || !canManage) return `${(r.rates ?? []).length} rate(s)`;
                return (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleToggleRate(latest)}
                  >
                    {latest.is_active ? 'Deactivate Latest' : 'Activate Latest'}
                  </Button>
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
            placeholder="e.g. Perfumes & Toilet Waters"
            value={catForm.name}
            onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
          />
          <Input
            label="HSN Code (4, 6, or 8 digits)"
            placeholder="e.g. 33030010"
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
                {c.name} {c.hsn_code ? `(HSN ${c.hsn_code})` : ''}
              </option>
            ))}
          </Select>

          <Select
            label="GST Slab Preset (Sep 2025 Revision Aware)"
            value={rateForm.preset_bps}
            onChange={(e) => applySlabPreset(e.target.value)}
          >
            {GST_SLAB_PRESETS.map((slab) => (
              <option key={slab.rateBps} value={String(slab.rateBps)}>
                {slab.label}
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
              label="UTGST %"
              type="number"
              step="0.01"
              value={rateForm.utgst_rate}
              onChange={(e) => setRateForm((p) => ({ ...p, utgst_rate: e.target.value }))}
            />
            <Input
              label="IGST %"
              type="number"
              step="0.01"
              value={rateForm.igst_rate}
              onChange={(e) => setRateForm((p) => ({ ...p, igst_rate: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Pricing Mode"
              value={rateForm.is_tax_inclusive ? 'inclusive' : 'exclusive'}
              onChange={(e) =>
                setRateForm((p) => ({ ...p, is_tax_inclusive: e.target.value === 'inclusive' }))
              }
            >
              <option value="inclusive">Tax Inclusive MRP / Selling Price</option>
              <option value="exclusive">Tax Exclusive (Added at Checkout)</option>
            </Select>
            <Input
              label="Rate Label"
              value={rateForm.label}
              onChange={(e) => setRateForm((p) => ({ ...p, label: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Effective From (Optional)"
              type="datetime-local"
              value={rateForm.effective_from}
              onChange={(e) => setRateForm((p) => ({ ...p, effective_from: e.target.value }))}
            />
            <Input
              label="Effective To (Optional)"
              type="datetime-local"
              value={rateForm.effective_to}
              onChange={(e) => setRateForm((p) => ({ ...p, effective_to: e.target.value }))}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
