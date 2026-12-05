import { useCallback, useEffect, useState } from 'react';
import { Eye, MessageSquarePlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { mapStaffError } from '@/lib/rbac';
import {
  addCustomerInternalNote,
  fetchCustomerInternalNotes,
  fetchStaffCustomerDirectory,
  revealStaffCustomerContact,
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
  Textarea,
} from '@/components/ui';

export function StaffCustomersPage() {
  const { user, isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();

  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [revealedMap, setRevealedMap] = useState({});
  const [revealTarget, setRevealTarget] = useState(null);
  const [revealReason, setRevealReason] = useState('');
  const [revealing, setRevealing] = useState(false);

  const [notesTarget, setNotesTarget] = useState(null);
  const [notes, setNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const canRevealContact = isMasterAdmin || can('customers_contact', 'view');
  const canViewNotes = isMasterAdmin || can('customers_notes', 'view');
  const canAddNotes = isMasterAdmin || can('customers_notes', 'create');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchStaffCustomerDirectory({ search, limit: 50 });
      setCustomers(rows);
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleConfirmReveal(e) {
    e?.preventDefault?.();
    if (!revealTarget) return;
    setRevealing(true);
    try {
      const revealed = await revealStaffCustomerContact({
        customerId: revealTarget.id,
        reason: revealReason || 'Customer support verification',
      });
      setRevealedMap((prev) => ({ ...prev, [revealTarget.id]: revealed }));
      pushToast('Contact revealed and recorded in audit log.', 'success');
      setRevealTarget(null);
      setRevealReason('');
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setRevealing(false);
    }
  }

  async function openNotesDrawer(customer) {
    setNotesTarget(customer);
    setNewNote('');
    if (!canViewNotes) return;
    setNotesLoading(true);
    try {
      const list = await fetchCustomerInternalNotes(customer.id);
      setNotes(list);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setNotesLoading(false);
    }
  }

  async function handleAddNote(e) {
    e?.preventDefault?.();
    if (!notesTarget || !user?.id || newNote.trim().length < 2) {
      pushToast('Enter a note with at least 2 characters.', 'error');
      return;
    }
    setSavingNote(true);
    try {
      await addCustomerInternalNote(notesTarget.id, user.id, newNote);
      setNewNote('');
      pushToast('Internal customer note saved.', 'success');
      const list = await fetchCustomerInternalNotes(notesTarget.id);
      setNotes(list);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingNote(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Staff Portal', to: '/staff' }, { label: 'Customers' }]}
        title="Customer Directory & Support Notes"
        description="Contact details remain masked by default. Revealing full email or phone requires an audit reason and is logged."
      />

      <div className="max-w-sm">
        <Input
          label="Search Customers"
          placeholder="Name, email, or mobile..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <SectionCard title="Customers">
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={customers}
          rowKey={(r) => r.id}
          columns={[
            {
              key: 'name',
              header: 'Customer',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.full_name || 'Customer'}</p>
                  <p className="text-xs text-ink-muted">Joined {formatDateTime(r.registered_at)}</p>
                </div>
              ),
            },
            {
              key: 'contact',
              header: 'Masked / Revealed Contact',
              render: (r) => {
                const rev = revealedMap[r.id];
                return (
                  <div className="text-xs space-y-0.5">
                    <p className="text-ink">{rev ? rev.email : r.email_masked || '—'}</p>
                    <p className="text-ink-muted">{rev ? rev.phone || '—' : r.phone_masked || '—'}</p>
                    {rev && <Badge tone="warning">Revealed (Logged)</Badge>}
                  </div>
                );
              },
            },
            {
              key: 'spend',
              header: 'Lifetime Spend',
              render: (r) => (
                <span className="text-xs text-ink-muted">
                  {r.lifetime_spend !== null && r.lifetime_spend !== undefined
                    ? formatINR(r.lifetime_spend)
                    : 'Protected'}
                </span>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (r) => (
                <div className="flex flex-wrap gap-2">
                  {canRevealContact && !revealedMap[r.id] && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setRevealTarget(r);
                        setRevealReason('');
                      }}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Reveal Contact
                    </Button>
                  )}
                  {(canViewNotes || canAddNotes) && (
                    <Button size="sm" variant="ghost" onClick={() => void openNotesDrawer(r)}>
                      <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      Internal Notes
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </SectionCard>

      {/* Logged PII Reveal Modal */}
      <Modal
        open={Boolean(revealTarget)}
        onClose={() => setRevealTarget(null)}
        title={`Reveal Contact — ${revealTarget?.full_name || 'Customer'}`}
        subtitle="This reveal will be written to activity_logs with your user ID."
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRevealTarget(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleConfirmReveal()} loading={revealing}>
              Reveal &amp; Log Access
            </Button>
          </>
        }
      >
        <form onSubmit={handleConfirmReveal} className="space-y-3">
          <Input
            label="Audit Reason"
            required
            placeholder="e.g., Delivery address confirmation for VSP-2026-..."
            value={revealReason}
            onChange={(e) => setRevealReason(e.target.value)}
          />
        </form>
      </Modal>

      {/* Internal Notes Modal */}
      <Modal
        open={Boolean(notesTarget)}
        onClose={() => setNotesTarget(null)}
        title={`Internal Notes — ${notesTarget?.full_name || 'Customer'}`}
        subtitle="Visible to authorized staff only — never shown to shoppers."
        maxWidth="max-w-lg"
        footer={
          <Button variant="secondary" onClick={() => setNotesTarget(null)}>
            Close
          </Button>
        }
      >
        <div className="space-y-4">
          {canAddNotes && (
            <form onSubmit={handleAddNote} className="space-y-2">
              <Textarea
                label="Add Internal Note"
                rows={2}
                placeholder="Note customer preference or support follow-up context..."
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
              />
              <Button type="submit" size="sm" loading={savingNote}>
                Save Note
              </Button>
            </form>
          )}

          {canViewNotes && (
            <div className="border-t border-champagne pt-3 space-y-2 max-h-60 overflow-y-auto text-xs">
              {notesLoading ? (
                <p className="text-ink-muted">Loading notes…</p>
              ) : notes.length === 0 ? (
                <p className="text-ink-muted">No internal notes recorded yet.</p>
              ) : (
                notes.map((n) => (
                  <div key={n.id} className="rounded-xs bg-ivory-secondary p-3 space-y-1">
                    <div className="flex items-center justify-between text-ink-muted">
                      <span className="font-medium text-ink">
                        {n.author?.full_name || n.author?.email || 'Staff'}
                      </span>
                      <span>{formatDateTime(n.created_at)}</span>
                    </div>
                    <p className="text-ink">{n.note}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
