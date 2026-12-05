import { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { mapStaffError } from '@/lib/rbac';
import {
  addSupportTicketMessage,
  createSupportTicket,
  fetchAssignableStaffList,
  fetchSupportTicketMessages,
  fetchSupportTickets,
  updateSupportTicket,
} from '@/services/staffService';
import { formatDateTime } from '@/utils/format';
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

function ticketStatusTone(st) {
  if (st === 'resolved' || st === 'closed') return 'success';
  if (st === 'waiting_on_customer' || st === 'in_progress') return 'warning';
  return 'info';
}

export function StaffSupportTicketsPage() {
  const { user, isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();

  const [tickets, setTickets] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [channel, setChannel] = useState('phone');
  const [category, setCategory] = useState('order_inquiry');
  const [priority, setPriority] = useState('medium');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [creating, setCreating] = useState(false);

  const [activeTicket, setActiveTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [nextStatus, setNextStatus] = useState('open');
  const [nextAssignee, setNextAssignee] = useState('');
  const [resolutionSummary, setResolutionSummary] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);

  const canCreate = isMasterAdmin || can('support', 'create');
  const canEdit = isMasterAdmin || can('support', 'edit');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, staff] = await Promise.all([
        fetchSupportTickets(),
        fetchAssignableStaffList().catch(() => []),
      ]);
      setTickets(rows);
      setStaffList(staff);
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function openTicket(t) {
    setActiveTicket(t);
    setNextStatus(t.status);
    setNextAssignee(t.assigned_to || '');
    setResolutionSummary(t.resolution_summary || '');
    setReplyBody('');
    setMessagesLoading(true);
    try {
      const msgs = await fetchSupportTicketMessages(t.id);
      setMessages(msgs);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setMessagesLoading(false);
    }
  }

  async function handleCreateTicket(e) {
    e?.preventDefault?.();
    if (!user?.id || subject.trim().length < 3 || !description.trim()) {
      pushToast('Enter a subject (3+ chars) and description.', 'error');
      return;
    }
    setCreating(true);
    try {
      await createSupportTicket({
        createdBy: user.id,
        channel,
        category,
        priority,
        subject,
        description,
        assignedTo: assignedTo || null,
      });
      pushToast('Support ticket logged.', 'success');
      setCreateOpen(false);
      setSubject('');
      setDescription('');
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveTicketUpdate(e) {
    e?.preventDefault?.();
    if (!activeTicket) return;
    setSavingUpdate(true);
    try {
      await updateSupportTicket(activeTicket.id, {
        status: nextStatus,
        assigned_to: nextAssignee || null,
        resolution_summary: resolutionSummary.trim() || null,
      });
      if (replyBody.trim() && user?.id) {
        await addSupportTicketMessage({
          ticketId: activeTicket.id,
          authorUserId: user.id,
          body: replyBody.trim(),
          isInternalNote: true,
        });
        setReplyBody('');
      }
      pushToast('Support ticket updated.', 'success');
      await load();
      const msgs = await fetchSupportTicketMessages(activeTicket.id);
      setMessages(msgs);
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingUpdate(false);
    }
  }

  const visible = tickets.filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter));

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Operations' }, { label: 'Support Tickets' }]}
        title="Customer Support Tickets"
        description="Log and track phone, WhatsApp, or email inquiries linked to orders and customers."
        actions={
          canCreate && (
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Ticket
            </Button>
          )
        }
      />

      <div className="flex flex-wrap gap-2">
        {['all', 'open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed'].map((st) => (
          <Button
            key={st}
            size="sm"
            variant={statusFilter === st ? 'primary' : 'secondary'}
            onClick={() => setStatusFilter(st)}
          >
            <span className="capitalize">{st.replace(/_/g, ' ')}</span>
          </Button>
        ))}
      </div>

      <SectionCard title="Support Queue">
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={visible}
          rowKey={(r) => r.id}
          searchFields={[(r) => r.ticket_number, (r) => r.subject, (r) => r.category]}
          columns={[
            {
              key: 'ticket',
              header: 'Ticket',
              render: (r) => (
                <div>
                  <p className="font-mono text-xs font-semibold text-ink">{r.ticket_number}</p>
                  <p className="text-xs text-ink-muted capitalize">{r.channel}</p>
                </div>
              ),
            },
            {
              key: 'subject',
              header: 'Subject',
              render: (r) => (
                <div>
                  <p className="font-medium text-sm text-ink">{r.subject}</p>
                  <p className="text-xs text-ink-muted">{r.category}</p>
                </div>
              ),
            },
            {
              key: 'priority',
              header: 'Priority',
              render: (r) => (
                <Badge tone={r.priority === 'urgent' || r.priority === 'high' ? 'error' : 'neutral'}>
                  {r.priority}
                </Badge>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <Badge tone={ticketStatusTone(r.status)}>{r.status.replace(/_/g, ' ')}</Badge>,
            },
            {
              key: 'assignee',
              header: 'Owner',
              render: (r) => (
                <span className="text-xs text-ink-muted">
                  {r.assignee?.full_name || r.assignee?.email || 'Unassigned'}
                </span>
              ),
            },
            {
              key: 'open',
              header: 'Manage',
              render: (r) => (
                <Button size="sm" variant="secondary" onClick={() => void openTicket(r)}>
                  <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
                  Open
                </Button>
              ),
            },
          ]}
        />
      </SectionCard>

      {/* Create Ticket Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Log Support Ticket"
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleCreateTicket()} loading={creating}>
              Create Ticket
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateTicket} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Select label="Channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="phone">Phone</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Email</option>
              <option value="in_person">In Person</option>
              <option value="internal">Internal</option>
            </Select>
            <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
            <Input
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>
          <Input
            label="Subject"
            required
            placeholder="e.g., Request delivery window change"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <Textarea
            label="Inquiry Details"
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Select label="Assign To" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
            <option value="">Unassigned</option>
            {staffList.map((s) => (
              <option key={s.user_id} value={s.user_id}>
                {s.profile?.full_name || s.profile?.email}
              </option>
            ))}
          </Select>
        </form>
      </Modal>

      {/* Ticket Detail Modal */}
      <Modal
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        title={activeTicket ? `${activeTicket.ticket_number} — ${activeTicket.subject}` : 'Ticket'}
        subtitle={activeTicket ? `Logged ${formatDateTime(activeTicket.created_at)}` : ''}
        maxWidth="max-w-2xl"
        footer={
          <Button variant="secondary" onClick={() => setActiveTicket(null)}>
            Close
          </Button>
        }
      >
        {activeTicket && (
          <div className="space-y-4 text-xs">
            <div className="rounded-sm border border-champagne bg-ivory-secondary p-3.5 space-y-1">
              <p className="font-semibold text-taupe uppercase">Description</p>
              <p className="text-ink text-sm">{activeTicket.description}</p>
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-taupe uppercase">Internal Follow-Up Thread</p>
              {messagesLoading ? (
                <p className="text-ink-muted">Loading messages…</p>
              ) : messages.length === 0 ? (
                <p className="text-ink-muted">No follow-up notes posted yet.</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {messages.map((m) => (
                    <div key={m.id} className="rounded-xs border border-champagne bg-white p-2.5">
                      <div className="flex items-center justify-between text-ink-muted mb-1">
                        <span className="font-medium text-ink">
                          {m.author?.full_name || m.author?.email || 'Staff'}
                        </span>
                        <span>{formatDateTime(m.created_at)}</span>
                      </div>
                      <p className="text-ink">{m.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canEdit && (
              <form onSubmit={handleSaveTicketUpdate} className="border-t border-champagne pt-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    label="Status"
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value)}
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="waiting_on_customer">Waiting on Customer</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </Select>
                  <Select
                    label="Assigned Staff"
                    value={nextAssignee}
                    onChange={(e) => setNextAssignee(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {staffList.map((s) => (
                      <option key={s.user_id} value={s.user_id}>
                        {s.profile?.full_name || s.profile?.email}
                      </option>
                    ))}
                  </Select>
                </div>
                <Textarea
                  label="Add Follow-Up Note (Optional)"
                  rows={2}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                />
                {(nextStatus === 'resolved' || nextStatus === 'closed') && (
                  <Input
                    label="Resolution Summary"
                    value={resolutionSummary}
                    onChange={(e) => setResolutionSummary(e.target.value)}
                  />
                )}
                <Button type="submit" size="sm" loading={savingUpdate}>
                  Update Ticket
                </Button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
