import { useEffect, useState } from 'react';
import {
  getRemainingRefundablePaise,
  maskWebhookCustomerPayload,
} from '@/services/paymentsService';
import { formatDateTime, formatINR } from '@/utils/format';
import {
  Badge,
  Button,
  ConfirmDialog,
  Input,
  Modal,
  Select,
  Textarea,
  statusTone,
} from '@/components/ui';

function formatPaiseINR(paise) {
  return formatINR(Number(paise || 0) / 100);
}

export function PaymentDetailModal({
  payment,
  razorpayOrders = [],
  attempts = [],
  refunds = [],
  cases = [],
  canResync,
  canRefund,
  busy,
  onClose,
  onResyncOrder,
  onOpenRefund,
}) {
  if (!payment) return null;

  const ord = payment.order || {};
  const ordRzp = razorpayOrders.filter((r) => r.order_id === payment.order_id);
  const ordAttempts = attempts.filter((a) => a.order_id === payment.order_id);
  const ordRefunds = refunds.filter((r) => r.payment_id === payment.id || r.order_id === payment.order_id);
  const ordCases = cases.filter((c) => c.payment_id === payment.id || c.order_id === payment.order_id);
  const remainingPaise = getRemainingRefundablePaise(payment, refunds);

  return (
    <Modal
      open={Boolean(payment)}
      onClose={onClose}
      title={`Payment · Order ${ord.order_number || payment.order_id}`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded border border-champagne bg-ivory-secondary/50 p-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase text-taupe">Order &amp; Customer</p>
            <p className="font-mono font-semibold text-ink">{ord.order_number || payment.order_id}</p>
            <p className="text-ink">{ord.customer_name_snapshot || payment.customer?.full_name || 'Guest'}</p>
            <p className="text-xs text-ink-muted">{ord.customer_email_snapshot || payment.customer?.email || '—'}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Badge tone={statusTone(ord.order_status)}>Order: {ord.order_status || '—'}</Badge>
              <Badge tone={statusTone(payment.status)}>Pay: {payment.status}</Badge>
              {ord.needs_payment_review && <Badge tone="error">Flagged Review</Badge>}
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase text-taupe">Gateway &amp; Settlement</p>
            <p>
              Amount: <strong className="tabular-nums">{formatPaiseINR(payment.amount_paise)}</strong> ({payment.currency})
            </p>
            <p>Method: <span className="uppercase font-medium">{payment.method}</span> {payment.gateway_method_detail?.method ? `(${payment.gateway_method_detail.method})` : ''}</p>
            <p className="text-xs text-ink-muted font-mono">
              Razorpay Payment: {payment.razorpay_payment_id || '—'}
            </p>
            <p className="text-xs text-ink-muted">
              Fee: {formatPaiseINR(payment.gateway_fee_paise)} · Tax: {formatPaiseINR(payment.gateway_tax_paise)}
            </p>
            <p className="text-xs text-ink-muted">
              Paid At: {payment.paid_at ? formatDateTime(payment.paid_at) : 'Not captured yet'}
            </p>
            {payment.failure_reason && (
              <p className="text-xs text-burgundy font-medium">Failure: {payment.failure_reason}</p>
            )}
          </div>
        </div>

        {(canResync || canRefund) && (
          <div className="flex flex-wrap gap-2">
            {canResync && payment.method === 'razorpay' && (
              <Button
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => onResyncOrder(payment.order_id)}
              >
                Re-sync with Razorpay
              </Button>
            )}
            {canRefund && remainingPaise > 0 && (
              <Button size="sm" loading={busy} onClick={() => onOpenRefund(payment)}>
                Issue Refund ({formatPaiseINR(remainingPaise)} refundable)
              </Button>
            )}
          </div>
        )}

        {ordCases.length > 0 && (
          <div className="rounded border border-burgundy/40 bg-ivory-secondary p-3 space-y-1 text-xs">
            <p className="font-semibold text-burgundy">Flagged Reconciliation Cases</p>
            {ordCases.map((c) => (
              <p key={c.id}>
                <span className="font-mono uppercase">{c.case_type}</span> —{' '}
                <Badge tone={statusTone(c.status)}>{c.status}</Badge>
                {c.resolution_note ? ` (${c.resolution_note})` : ''}
              </p>
            ))}
          </div>
        )}

        <div>
          <h3 className="font-serif text-base font-semibold mb-2">Razorpay Orders &amp; Attempts</h3>
          {ordAttempts.length === 0 && ordRzp.length === 0 ? (
            <p className="text-xs text-ink-muted">No gateway attempts recorded (e.g. COD / manual payment).</p>
          ) : (
            <div className="overflow-x-auto border border-champagne rounded">
              <table className="w-full text-xs">
                <thead className="bg-ivory-secondary text-taupe uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left">#</th>
                    <th className="px-3 py-2 text-left">Razorpay Order</th>
                    <th className="px-3 py-2 text-left">Payment ID</th>
                    <th className="px-3 py-2 text-left">Status</th>
                    <th className="px-3 py-2 text-left">Error / Method</th>
                    <th className="px-3 py-2 text-left">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-champagne">
                  {ordAttempts.map((att) => (
                    <tr key={att.id}>
                      <td className="px-3 py-2">{att.attempt_number}</td>
                      <td className="px-3 py-2 font-mono">{att.razorpay_order_id || '—'}</td>
                      <td className="px-3 py-2 font-mono">{att.razorpay_payment_id || '—'}</td>
                      <td className="px-3 py-2">
                        <Badge tone={statusTone(att.status)}>{att.status}</Badge>
                      </td>
                      <td className="px-3 py-2">
                        {att.error_description || att.error_code || att.method_type || '—'}
                      </td>
                      <td className="px-3 py-2">{formatDateTime(att.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {ordRefunds.length > 0 && (
          <div>
            <h3 className="font-serif text-base font-semibold mb-2">Refund History</h3>
            <ul className="divide-y divide-champagne border border-champagne rounded text-xs">
              {ordRefunds.map((ref) => (
                <li key={ref.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <span className="font-semibold tabular-nums">{formatPaiseINR(ref.amount_paise)}</span>{' '}
                    · <Badge tone={statusTone(ref.status)}>{ref.status}</Badge> ·{' '}
                    <span className="text-ink-muted">{ref.reason}</span>
                    {ref.manual_reference && (
                      <span className="ml-2 font-mono text-ink-muted">Ref: {ref.manual_reference}</span>
                    )}
                  </div>
                  <span className="text-ink-muted font-mono">
                    {ref.razorpay_refund_id || formatDateTime(ref.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function IssueRefundModal({ payment, refunds = [], busy, onClose, onConfirmRefund }) {
  const maxPaise = getRemainingRefundablePaise(payment, refunds);
  const maxInr = (maxPaise / 100).toFixed(2);
  const [amountInr, setAmountInr] = useState(maxInr);
  const [reason, setReason] = useState('');
  const [manualRef, setManualRef] = useState('');
  const [formErr, setFormErr] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setAmountInr((maxPaise / 100).toFixed(2));
    setReason('');
    setManualRef('');
    setFormErr(null);
    setConfirmOpen(false);
  }, [payment, maxPaise]);

  if (!payment) return null;
  const isManual = payment.method !== 'razorpay';
  const parsedPaise = Math.round(Number(amountInr || 0) * 100);

  function handleValidateSubmit(e) {
    e.preventDefault();
    setFormErr(null);
    if (!Number.isFinite(parsedPaise) || parsedPaise <= 0) {
      setFormErr('Enter a positive refund amount in INR.');
      return;
    }
    if (parsedPaise > maxPaise) {
      setFormErr(`Refund cannot exceed remaining balance (${formatPaiseINR(maxPaise)}).`);
      return;
    }
    if (reason.trim().length < 3) {
      setFormErr('Please enter a refund reason.');
      return;
    }
    if (isManual && !manualRef.trim()) {
      setFormErr('Enter a bank transfer / payout reference for COD or manual refunds.');
      return;
    }
    setConfirmOpen(true);
  }

  return (
    <>
      <Modal
        open={Boolean(payment)}
        onClose={onClose}
        title={`Issue Refund · ${payment.order?.order_number || ''}`}
      >
        <form onSubmit={handleValidateSubmit} noValidate className="space-y-4">
          <div className="rounded border border-champagne bg-ivory-secondary p-3 text-xs space-y-1">
            <p>
              Captured Amount: <strong className="tabular-nums">{formatPaiseINR(payment.amount_paise)}</strong>
            </p>
            <p>
              Remaining Refundable Balance:{' '}
              <strong className="tabular-nums text-forest">{formatPaiseINR(maxPaise)}</strong>
            </p>
            <p className="text-ink-muted">
              Method: <strong className="uppercase">{payment.method}</strong>{' '}
              {isManual
                ? '(Records manual/COD refund in database; no Razorpay API call)'
                : `(Issues idempotent Razorpay refund on ${payment.razorpay_payment_id})`}
            </p>
          </div>

          <Input
            label="Refund Amount (INR)"
            type="number"
            step="0.01"
            min="0.01"
            max={maxInr}
            required
            value={amountInr}
            onChange={(e) => setAmountInr(e.target.value)}
          />

          <Textarea
            label="Refund Reason *"
            rows={2}
            required
            placeholder="e.g. Approved return request or duplicate capture reversal"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />

          {isManual && (
            <Input
              label="Manual Payout / UTR Reference *"
              required
              placeholder="e.g. NEFT-UTR-20261207-991"
              value={manualRef}
              onChange={(e) => setManualRef(e.target.value)}
            />
          )}

          {formErr && <p className="text-xs text-burgundy font-medium">{formErr}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={maxPaise <= 0}>
              Review &amp; Issue Refund
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Refund Execution"
        description={`Issue a ${isManual ? 'recorded manual/COD' : 'live Razorpay'} refund of ${formatPaiseINR(parsedPaise)} for order ${payment.order?.order_number || ''}? This action is audit-logged.`}
        confirmLabel="Confirm Refund"
        tone="danger"
        loading={busy}
        onConfirm={() => {
          setConfirmOpen(false);
          onConfirmRefund({
            paymentId: payment.id,
            amountPaise: parsedPaise,
            reason: reason.trim(),
            manualReference: manualRef.trim(),
          });
        }}
      />
    </>
  );
}

export function ResolveCaseModal({ reconCase, busy, onClose, onSubmit }) {
  const [status, setStatus] = useState(reconCase?.status === 'resolved' ? 'resolved' : 'reviewed');
  const [note, setNote] = useState(reconCase?.resolution_note || '');

  useEffect(() => {
    setStatus(reconCase?.status === 'resolved' ? 'resolved' : 'reviewed');
    setNote(reconCase?.resolution_note || '');
  }, [reconCase]);

  if (!reconCase) return null;

  return (
    <Modal
      open={Boolean(reconCase)}
      onClose={onClose}
      title={`Review Case · ${reconCase.case_type}`}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ caseId: reconCase.id, status, resolutionNote: note });
        }}
        className="space-y-4"
      >
        <div className="rounded border border-champagne bg-ivory-secondary p-3 text-xs space-y-1">
          <p>Order: <strong className="font-mono">{reconCase.order?.order_number || reconCase.order_id}</strong></p>
          <p>Razorpay Payment: <span className="font-mono">{reconCase.razorpay_payment_id || '—'}</span></p>
          <pre className="mt-2 overflow-x-auto rounded bg-ivory p-2 text-[11px]">
            {JSON.stringify(reconCase.details || {}, null, 2)}
          </pre>
        </div>

        <Select label="Resolution Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="reviewed">Reviewed (Under Observation)</option>
          <option value="resolved">Resolved (Closed)</option>
        </Select>

        <Textarea
          label="Resolution Note *"
          rows={3}
          required
          placeholder="Document the verification / refund outcome..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />

        <div className="flex justify-end gap-2">
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Save Case Update
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function WebhookPayloadModal({ webhookEvent, onClose }) {
  if (!webhookEvent) return null;
  const masked = maskWebhookCustomerPayload(webhookEvent.raw_payload);

  return (
    <Modal
      open={Boolean(webhookEvent)}
      onClose={onClose}
      title={`Webhook Event · ${webhookEvent.event_type}`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2 rounded border border-champagne bg-ivory-secondary p-3">
          <p>Event ID: <span className="font-mono">{webhookEvent.event_id}</span></p>
          <p>Signature Verified: <strong>{webhookEvent.signature_verified ? 'Yes' : 'No'}</strong></p>
          <p>Status: <Badge tone={statusTone(webhookEvent.processing_status)}>{webhookEvent.processing_status}</Badge></p>
          <p>Received: {formatDateTime(webhookEvent.received_at)}</p>
        </div>
        {webhookEvent.processing_error && (
          <p className="rounded border border-burgundy/40 bg-ivory-secondary p-2 text-burgundy">
            Error: {webhookEvent.processing_error}
          </p>
        )}
        <div>
          <p className="mb-1 font-semibold uppercase text-taupe">Masked Event Payload</p>
          <pre className="max-h-80 overflow-auto rounded border border-champagne bg-ivory-secondary p-3 text-[11px]">
            {JSON.stringify(masked, null, 2)}
          </pre>
        </div>
      </div>
    </Modal>
  );
}
