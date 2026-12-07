import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  computeFinancialSummaries,
  fetchAdminPaymentsSnapshot,
  getRemainingRefundablePaise,
  issueAdminRefund,
  resolveReconciliationCase,
  resyncRazorpayPayments,
  retryWebhookEvent,
} from '@/services/paymentsService';
import { formatDateTime, formatINR } from '@/utils/format';
import {
  Badge,
  Button,
  DataTable,
  Input,
  PageHeader,
  SectionCard,
  Select,
  StatCard,
  statusTone,
} from '@/components/ui';
import {
  IssueRefundModal,
  PaymentDetailModal,
  ResolveCaseModal,
  WebhookPayloadModal,
} from '@/components/admin/PaymentModals';

function makeRefundIdempotencyKey(paymentId) {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return `vsp_ref_${String(paymentId).slice(0, 8)}_${rand}`;
}

export function PaymentsPage() {
  const { can, isMasterAdmin } = useAuth();
  const { pushToast } = useToast();

  const canResync = can('payments', 'edit');
  const canRefund = can('payments', 'approve');
  const canViewWebhooks = can('webhooks', 'view');
  const canRetryWebhooks = can('webhooks', 'edit');

  const [tab, setTab] = useState('transactions');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [schemaReady, setSchemaReady] = useState(true);
  const [busyAction, setBusyAction] = useState(false);

  const [payments, setPayments] = useState([]);
  const [razorpayOrders, setRazorpayOrders] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [cases, setCases] = useState([]);
  const [webhookEvents, setWebhookEvents] = useState([]);
  const [returnRefundOrders, setReturnRefundOrders] = useState([]);

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [fromDate, setFromDate] = useState('');

  // Active modals
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [refundTargetPayment, setRefundTargetPayment] = useState(null);
  const [selectedCase, setSelectedCase] = useState(null);
  const [selectedWebhook, setSelectedWebhook] = useState(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await fetchAdminPaymentsSnapshot({ includeWebhooks: canViewWebhooks });
      setSchemaReady(snap.schemaReady);
      setPayments(snap.payments);
      setRazorpayOrders(snap.razorpayOrders);
      setAttempts(snap.attempts);
      setRefunds(snap.refunds);
      setCases(snap.reconciliationCases);
      setWebhookEvents(snap.webhookEvents);
      setReturnRefundOrders(snap.returnRefundOrders);

      if (selectedPayment) {
        const refreshed = snap.payments.find((p) => p.id === selectedPayment.id);
        if (refreshed) setSelectedPayment(refreshed);
      }
    } catch (err) {
      setError(err.message || 'Failed to load payment records.');
    } finally {
      setLoading(false);
    }
  }, [canViewWebhooks, selectedPayment]);

  useEffect(() => {
    void loadSnapshot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewWebhooks]);

  const financialSummary = useMemo(
    () => (isMasterAdmin ? computeFinancialSummaries(payments, refunds) : null),
    [isMasterAdmin, payments, refunds],
  );

  const rzpOrderMap = useMemo(() => {
    const map = new Map();
    for (const ro of razorpayOrders) {
      if (!ro.superseded && !map.has(ro.order_id)) {
        map.set(ro.order_id, ro.razorpay_order_id);
      }
    }
    return map;
  }, [razorpayOrders]);

  const flatPayments = useMemo(
    () =>
      payments.map((p) => ({
        ...p,
        order_number: p.order?.order_number || '',
        customer_name: p.order?.customer_name_snapshot || p.customer?.full_name || 'Guest',
        customer_email: p.order?.customer_email_snapshot || p.customer?.email || '',
        razorpay_order_id: rzpOrderMap.get(p.order_id) || '',
        is_flagged:
          Boolean(p.order?.needs_payment_review) ||
          cases.some((c) => c.status === 'open' && (c.payment_id === p.id || c.order_id === p.order_id)),
      })),
    [cases, payments, rzpOrderMap],
  );

  const filteredPayments = useMemo(
    () =>
      flatPayments.filter((p) => {
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (methodFilter !== 'all' && p.method !== methodFilter) return false;
        if (flaggedOnly && !p.is_flagged) return false;
        if (fromDate && String(p.created_at || '') < fromDate) return false;
        return true;
      }),
    [flatPayments, statusFilter, methodFilter, flaggedOnly, fromDate],
  );

  const openCasesCount = cases.filter((c) => c.status === 'open').length;
  const failedWebhooksCount = webhookEvents.filter((w) => w.processing_status === 'failed').length;
  const failedRefundsCount = refunds.filter((r) => r.status === 'failed').length;

  async function handleResync({ orderId = null } = {}) {
    setBusyAction(true);
    try {
      const res = await resyncRazorpayPayments({ orderId });
      pushToast(
        `Reconciliation finished (${res.inspected ?? 0} order(s) checked, ${res.releasedExpiredReservations ?? 0} expired hold(s) released).`,
        'success',
      );
      await loadSnapshot();
    } catch (err) {
      pushToast(err.message || 'Unable to re-sync with Razorpay.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleConfirmRefund({ paymentId, amountPaise, reason, manualReference }) {
    setBusyAction(true);
    try {
      await issueAdminRefund({
        paymentId,
        amountPaise,
        reason,
        idempotencyKey: makeRefundIdempotencyKey(paymentId),
        manualReference,
      });
      pushToast('Refund initiated and logged cleanly.', 'success');
      setRefundTargetPayment(null);
      await loadSnapshot();
    } catch (err) {
      pushToast(err.message || 'Refund execution failed.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleResolveCase({ caseId, status, resolutionNote }) {
    setBusyAction(true);
    try {
      await resolveReconciliationCase({ caseId, status, resolutionNote });
      pushToast('Reconciliation case updated.', 'success');
      setSelectedCase(null);
      await loadSnapshot();
    } catch (err) {
      pushToast(err.message || 'Unable to update reconciliation case.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRetryWebhook(ev) {
    setBusyAction(true);
    try {
      await retryWebhookEvent(ev.id);
      pushToast(`Webhook event ${ev.event_type} re-processed.`, 'success');
      await loadSnapshot();
    } catch (err) {
      pushToast(err.message || 'Unable to retry webhook event.', 'error');
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Payments & Refunds' }]}
        title="Payments, Refunds & Reconciliation"
        description="Inspect verified transactions, process full/partial refunds, resolve gateway discrepancies, and audit Razorpay webhooks."
        actions={
          canResync && (
            <Button variant="secondary" loading={busyAction} onClick={() => void handleResync()}>
              Run Batch Reconcile
            </Button>
          )
        }
      />

      {!schemaReady && (
        <div className="rounded border border-gold bg-ivory-secondary p-4 text-xs text-ink">
          <strong>Phase 5 Payment Tables Pending Setup:</strong> Run the Phase 5 SQL setup scripts in
          Supabase SQL Editor to enable live Razorpay transactions, refunds, and webhook logs.
        </div>
      )}

      {isMasterAdmin && financialSummary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Gross Captured"
            value={formatINR(financialSummary.capturedPaise / 100)}
            helper={`${financialSummary.capturedCount} captured payment(s)`}
          />
          <StatCard
            label="Processed Refunds"
            value={formatINR(financialSummary.refundedPaise / 100)}
            helper={`${failedRefundsCount} failed refund(s)`}
          />
          <StatCard
            label="Net Collected"
            value={formatINR(financialSummary.netPaise / 100)}
            helper={`${financialSummary.pendingCount} pending · ${financialSummary.failedCount} failed`}
          />
          <StatCard
            label="Attention Required"
            value={String(openCasesCount + failedWebhooksCount)}
            helper={`${openCasesCount} open recon case(s) · ${failedWebhooksCount} failed webhook(s)`}
          />
        </div>
      )}

      {isMasterAdmin && financialSummary?.byMethod?.length > 0 && (
        <SectionCard title="Captured Volume by Method">
          <div className="flex flex-wrap gap-3 text-xs">
            {financialSummary.byMethod.map((row) => (
              <div
                key={row.method}
                className="rounded border border-champagne bg-ivory-secondary px-3 py-2"
              >
                <span className="uppercase font-semibold text-ink">{row.method}:</span>{' '}
                <span className="tabular-nums font-medium">{formatINR(row.paise / 100)}</span>{' '}
                <span className="text-ink-muted">({row.count})</span>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-champagne pb-2">
        {[
          { key: 'transactions', label: `Transactions (${payments.length})`, show: true },
          {
            key: 'refunds',
            label: `Refunds & Returns (${refunds.length}${returnRefundOrders.length ? ` · ${returnRefundOrders.length} pending` : ''})`,
            show: true,
          },
          {
            key: 'reconciliation',
            label: `Reconciliation (${cases.length})`,
            show: true,
          },
          {
            key: 'webhooks',
            label: `Webhook Log (${webhookEvents.length})`,
            show: canViewWebhooks,
          },
        ]
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-sm px-4 py-2 text-xs font-semibold transition-colors ${
                tab === t.key
                  ? 'bg-espresso-deep text-ivory'
                  : 'bg-ivory-secondary text-ink hover:bg-champagne'
              }`}
            >
              {t.label}
            </button>
          ))}
      </div>

      {tab === 'transactions' && (
        <SectionCard>
          <DataTable
            loading={loading}
            error={error}
            onRetry={() => void loadSnapshot()}
            rows={filteredPayments}
            searchPlaceholder="Search order #, Razorpay order/payment ID, customer..."
            searchFields={[
              'order_number',
              'razorpay_payment_id',
              'razorpay_order_id',
              'customer_name',
              'customer_email',
            ]}
            emptyTitle="No payment transactions yet"
            emptyDescription="Verified Razorpay and COD payment records appear here."
            filters={
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-40">
                  <Select
                    aria-label="Filter payment status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All statuses</option>
                    <option value="paid">Paid</option>
                    <option value="attempted">Attempted</option>
                    <option value="authorized">Authorized</option>
                    <option value="pending">Pending</option>
                    <option value="failed">Failed</option>
                    <option value="partially_refunded">Partially Refunded</option>
                    <option value="refunded">Refunded</option>
                    <option value="disputed">Disputed</option>
                  </Select>
                </div>
                <div className="w-36">
                  <Select
                    aria-label="Filter payment method"
                    value={methodFilter}
                    onChange={(e) => setMethodFilter(e.target.value)}
                  >
                    <option value="all">All methods</option>
                    <option value="razorpay">Razorpay</option>
                    <option value="cod">COD</option>
                    <option value="manual">Manual</option>
                  </Select>
                </div>
                <div className="w-40">
                  <Input
                    aria-label="Filter from date"
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={flaggedOnly}
                    onChange={(e) => setFlaggedOnly(e.target.checked)}
                  />
                  <span>Flagged only</span>
                </label>
              </div>
            }
            columns={[
              {
                key: 'order_number',
                header: 'Order #',
                render: (r) => (
                  <div className="space-y-0.5">
                    <span className="font-mono font-medium">{r.order_number || r.order_id}</span>
                    {r.is_flagged && (
                      <div>
                        <Badge tone="error">Flagged</Badge>
                      </div>
                    )}
                  </div>
                ),
              },
              {
                key: 'customer',
                header: 'Customer',
                render: (r) => (
                  <div>
                    <p className="font-medium text-ink">{r.customer_name}</p>
                    <p className="text-xs text-ink-muted">{r.customer_email || '—'}</p>
                  </div>
                ),
              },
              {
                key: 'method',
                header: 'Method & ID',
                render: (r) => (
                  <div>
                    <span className="uppercase font-medium text-xs">{r.method}</span>
                    <p className="font-mono text-xs text-ink-muted">
                      {r.razorpay_payment_id || r.razorpay_order_id || '—'}
                    </p>
                  </div>
                ),
              },
              {
                key: 'amount_paise',
                header: 'Amount',
                render: (r) => (
                  <span className="tabular-nums font-medium">
                    {formatINR(Number(r.amount_paise || 0) / 100)}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
              },
              {
                key: 'created_at',
                header: 'Created',
                render: (r) => formatDateTime(r.paid_at || r.created_at),
              },
              {
                key: 'actions',
                header: 'Action',
                render: (r) => (
                  <Button variant="secondary" size="sm" onClick={() => setSelectedPayment(r)}>
                    Inspect
                  </Button>
                ),
              },
            ]}
          />
        </SectionCard>
      )}

      {tab === 'refunds' && (
        <div className="space-y-6">
          {returnRefundOrders.length > 0 && (
            <SectionCard
              title="Cancelled / Return-Requested Paid Orders (Pending Refund Review)"
              description="Approved customer cancellations and return requests on paid orders appear here for refund action."
            >
              <div className="divide-y divide-champagne text-xs">
                {returnRefundOrders.map((ord) => {
                  const linkedPay = payments.find((p) => p.order_id === ord.id);
                  const rem = getRemainingRefundablePaise(linkedPay, refunds);
                  return (
                    <div key={ord.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                      <div>
                        <span className="font-mono font-semibold">{ord.order_number}</span> ·{' '}
                        <span>{ord.customer_name_snapshot}</span> ·{' '}
                        <Badge tone={statusTone(ord.order_status)}>{ord.order_status}</Badge> ·{' '}
                        <span className="tabular-nums">Total: {formatINR(ord.total_amount)}</span>
                      </div>
                      {canRefund && linkedPay && rem > 0 ? (
                        <Button
                          size="sm"
                          onClick={() => setRefundTargetPayment(linkedPay)}
                        >
                          Issue Refund ({formatINR(rem / 100)} left)
                        </Button>
                      ) : (
                        <Link to="/admin/orders" className="text-forest underline">
                          Open in Orders
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          )}

          <SectionCard title="Refund Ledger">
            <DataTable
              loading={loading}
              rows={refunds}
              searchPlaceholder="Search refund reason, Razorpay refund ID, manual reference..."
              searchFields={['reason', 'razorpay_refund_id', 'manual_reference']}
              emptyTitle="No refunds issued"
              emptyDescription="Full and partial refunds (Razorpay and manual/COD) are recorded here."
              columns={[
                {
                  key: 'order',
                  header: 'Order #',
                  render: (r) => (
                    <span className="font-mono font-medium">{r.order?.order_number || r.order_id}</span>
                  ),
                },
                {
                  key: 'amount_paise',
                  header: 'Refund Amount',
                  render: (r) => (
                    <span className="tabular-nums font-semibold">
                      {formatINR(Number(r.amount_paise || 0) / 100)}
                    </span>
                  ),
                },
                {
                  key: 'method',
                  header: 'Method & Ref',
                  render: (r) => (
                    <div className="text-xs">
                      <span className="uppercase">{r.method}</span>
                      <p className="font-mono text-ink-muted">
                        {r.razorpay_refund_id || r.manual_reference || '—'}
                      </p>
                    </div>
                  ),
                },
                { key: 'reason', header: 'Reason', render: (r) => r.reason },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
                },
                {
                  key: 'created_at',
                  header: 'Created',
                  render: (r) => formatDateTime(r.processed_at || r.created_at),
                },
              ]}
            />
          </SectionCard>
        </div>
      )}

      {tab === 'reconciliation' && (
        <SectionCard
          title="Flagged Discrepancies & Reconciliation Queue"
          description="Amount mismatches, expired-hold late captures, duplicate captures, and refund failures requiring verification."
        >
          <DataTable
            loading={loading}
            rows={cases}
            searchPlaceholder="Search case type, Razorpay ID, resolution note..."
            searchFields={['case_type', 'razorpay_payment_id', 'razorpay_order_id', 'resolution_note']}
            emptyTitle="No open reconciliation discrepancies"
            emptyDescription="Mismatches or late expired captures flagged by verify-payment or webhooks appear here."
            columns={[
              {
                key: 'case_type',
                header: 'Issue Type',
                render: (r) => <span className="font-mono uppercase text-xs">{r.case_type}</span>,
              },
              {
                key: 'order',
                header: 'Order / Gateway ID',
                render: (r) => (
                  <div className="text-xs">
                    <p className="font-mono font-medium">{r.order?.order_number || r.order_id || '—'}</p>
                    <p className="font-mono text-ink-muted">{r.razorpay_payment_id || '—'}</p>
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
              },
              {
                key: 'resolution_note',
                header: 'Resolution Note',
                render: (r) => r.resolution_note || '—',
              },
              {
                key: 'created_at',
                header: 'Flagged At',
                render: (r) => formatDateTime(r.created_at),
              },
              {
                key: 'actions',
                header: 'Action',
                render: (r) =>
                  canResync && (
                    <Button variant="secondary" size="sm" onClick={() => setSelectedCase(r)}>
                      {r.status === 'open' ? 'Review' : 'Edit'}
                    </Button>
                  ),
              },
            ]}
          />
        </SectionCard>
      )}

      {tab === 'webhooks' && canViewWebhooks && (
        <SectionCard
          title="Razorpay Webhook Delivery Log"
          description="Customer PII fields are masked in previews. Failed webhook events can be retried safely with idempotent processing."
        >
          <DataTable
            loading={loading}
            rows={webhookEvents}
            searchPlaceholder="Search event ID or event type..."
            searchFields={['event_id', 'event_type', 'processing_error']}
            emptyTitle="No webhook events received yet"
            emptyDescription="Verified Razorpay webhook deliveries appear here once test or live transactions run."
            columns={[
              {
                key: 'event_type',
                header: 'Event',
                render: (r) => (
                  <div>
                    <span className="font-mono text-xs font-semibold">{r.event_type}</span>
                    <p className="font-mono text-[11px] text-ink-muted">{r.event_id}</p>
                  </div>
                ),
              },
              {
                key: 'order',
                header: 'Linked Order',
                render: (r) => (
                  <span className="font-mono text-xs">
                    {r.order?.order_number || r.related_order_id || '—'}
                  </span>
                ),
              },
              {
                key: 'processing_status',
                header: 'Status',
                render: (r) => (
                  <div className="space-y-0.5">
                    <Badge tone={statusTone(r.processing_status)}>{r.processing_status}</Badge>
                    {r.processing_error && (
                      <p className="text-[11px] text-burgundy max-w-xs truncate">
                        {r.processing_error}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: 'received_at',
                header: 'Received',
                render: (r) => formatDateTime(r.received_at),
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setSelectedWebhook(r)}>
                      Payload
                    </Button>
                    {canRetryWebhooks && r.processing_status === 'failed' && (
                      <Button
                        size="sm"
                        loading={busyAction}
                        onClick={() => void handleRetryWebhook(r)}
                      >
                        Retry
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </SectionCard>
      )}

      <PaymentDetailModal
        payment={selectedPayment}
        razorpayOrders={razorpayOrders}
        attempts={attempts}
        refunds={refunds}
        cases={cases}
        canResync={canResync}
        canRefund={canRefund}
        busy={busyAction}
        onClose={() => setSelectedPayment(null)}
        onResyncOrder={(orderId) => void handleResync({ orderId })}
        onOpenRefund={(pay) => setRefundTargetPayment(pay)}
      />

      <IssueRefundModal
        payment={refundTargetPayment}
        refunds={refunds}
        busy={busyAction}
        onClose={() => setRefundTargetPayment(null)}
        onConfirmRefund={(payload) => void handleConfirmRefund(payload)}
      />

      <ResolveCaseModal
        reconCase={selectedCase}
        busy={busyAction}
        onClose={() => setSelectedCase(null)}
        onSubmit={(payload) => void handleResolveCase(payload)}
      />

      <WebhookPayloadModal
        webhookEvent={selectedWebhook}
        onClose={() => setSelectedWebhook(null)}
      />
    </div>
  );
}
