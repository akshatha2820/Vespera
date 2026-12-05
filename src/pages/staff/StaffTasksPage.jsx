import { useCallback, useEffect, useState } from 'react';
import { CheckSquare, Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { mapStaffError } from '@/lib/rbac';
import {
  createStaffTask,
  fetchAssignableStaffList,
  fetchStaffTasks,
  updateStaffTask,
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

function taskStatusTone(st) {
  if (st === 'done') return 'success';
  if (st === 'blocked' || st === 'cancelled') return 'error';
  if (st === 'in_progress') return 'warning';
  return 'info';
}

export function StaffTasksPage() {
  const { user, isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();

  const [tasks, setTasks] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [scopeFilter, setScopeFilter] = useState('all'); // 'all' | 'mine' | 'open'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [taskType, setTaskType] = useState('general');
  const [priority, setPriority] = useState('medium');
  const [assignedTo, setAssignedTo] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [creating, setCreating] = useState(false);

  const [editTask, setEditTask] = useState(null);
  const [editStatus, setEditStatus] = useState('todo');
  const [editCompletionNote, setEditCompletionNote] = useState('');
  const [savingTask, setSavingTask] = useState(false);

  const canCreate = isMasterAdmin || can('tasks', 'create');
  const canAssignAll = isMasterAdmin || can('tasks', 'manage_settings');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, staff] = await Promise.all([
        fetchStaffTasks(),
        canAssignAll ? fetchAssignableStaffList().catch(() => []) : Promise.resolve([]),
      ]);
      setTasks(rows);
      setStaffList(staff);
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, [canAssignAll]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateTask(e) {
    e?.preventDefault?.();
    if (!user?.id || title.trim().length < 2) {
      pushToast('Enter a task title (2+ chars).', 'error');
      return;
    }
    setCreating(true);
    try {
      await createStaffTask({
        createdBy: user.id,
        title,
        description,
        taskType,
        priority,
        assignedTo: assignedTo || user.id,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      });
      pushToast('Operational task created.', 'success');
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setDueAt('');
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveTaskUpdate(e) {
    e?.preventDefault?.();
    if (!editTask) return;
    setSavingTask(true);
    try {
      await updateStaffTask(editTask.id, {
        status: editStatus,
        completion_note: editCompletionNote.trim() || null,
      });
      pushToast('Task progress saved.', 'success');
      setEditTask(null);
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingTask(false);
    }
  }

  const visible = tasks.filter((t) => {
    if (scopeFilter === 'mine') return t.assigned_to === user?.id;
    if (scopeFilter === 'open') return ['todo', 'in_progress', 'blocked'].includes(t.status);
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Operations' }, { label: 'Tasks & Assignments' }]}
        title="Operational Tasks & Assignments"
        description="Track assigned operational duties across orders, stock checks, shipments, and customer follow-ups."
        actions={
          canCreate && (
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Task
            </Button>
          )
        }
      />

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={scopeFilter === 'all' ? 'primary' : 'secondary'} onClick={() => setScopeFilter('all')}>
          All ({tasks.length})
        </Button>
        <Button size="sm" variant={scopeFilter === 'mine' ? 'primary' : 'secondary'} onClick={() => setScopeFilter('mine')}>
          Assigned to Me
        </Button>
        <Button size="sm" variant={scopeFilter === 'open' ? 'primary' : 'secondary'} onClick={() => setScopeFilter('open')}>
          Active / Open
        </Button>
      </div>

      <SectionCard title="Task Queue">
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={visible}
          rowKey={(r) => r.id}
          searchFields={[(r) => r.title, (r) => r.task_type]}
          columns={[
            {
              key: 'title',
              header: 'Task',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.title}</p>
                  {r.description && <p className="text-xs text-ink-muted">{r.description}</p>}
                </div>
              ),
            },
            {
              key: 'meta',
              header: 'Type / Priority',
              render: (r) => (
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="neutral">{r.task_type}</Badge>
                  <Badge tone={r.priority === 'urgent' || r.priority === 'high' ? 'error' : 'neutral'}>
                    {r.priority}
                  </Badge>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <Badge tone={taskStatusTone(r.status)}>{r.status.replace(/_/g, ' ')}</Badge>,
            },
            {
              key: 'assignee',
              header: 'Assignee / Due',
              render: (r) => (
                <div className="text-xs">
                  <p className="text-ink">{r.assignee?.full_name || r.assignee?.email || 'Unassigned'}</p>
                  <p className="text-ink-muted">Due: {formatDateTime(r.due_at)}</p>
                </div>
              ),
            },
            {
              key: 'update',
              header: 'Action',
              render: (r) =>
                (can('tasks', 'edit') || canAssignAll) && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setEditTask(r);
                      setEditStatus(r.status);
                      setEditCompletionNote(r.completion_note || '');
                    }}
                  >
                    <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    Update
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>

      {/* Create Task Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Assign Operational Task"
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleCreateTask()} loading={creating}>
              Save Task
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateTask} className="space-y-3">
          <Input
            label="Task Title"
            required
            placeholder="e.g., Audit Noir Oud 50ml tester inventory"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Textarea
            label="Instructions (Optional)"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select label="Category" value={taskType} onChange={(e) => setTaskType(e.target.value)}>
              <option value="general">General</option>
              <option value="order">Order</option>
              <option value="shipment">Shipment</option>
              <option value="inventory">Inventory</option>
              <option value="support">Support</option>
            </Select>
            <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>
          {canAssignAll && (
            <Select label="Assign To" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
              <option value="">Assign to myself</option>
              {staffList.map((s) => (
                <option key={s.user_id} value={s.user_id}>
                  {s.profile?.full_name || s.profile?.email}
                </option>
              ))}
            </Select>
          )}
          <Input
            label="Due Date & Time (Optional)"
            type="datetime-local"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
          />
        </form>
      </Modal>

      {/* Update Task Modal */}
      <Modal
        open={Boolean(editTask)}
        onClose={() => setEditTask(null)}
        title={`Update Task — ${editTask?.title || ''}`}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditTask(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSaveTaskUpdate()} loading={savingTask}>
              Save Progress
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveTaskUpdate} className="space-y-3">
          <Select label="Status" value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
            <option value="todo">To Do</option>
            <option value="in_progress">In Progress</option>
            <option value="blocked">Blocked</option>
            <option value="done">Done</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          <Textarea
            label="Completion / Status Note"
            rows={2}
            value={editCompletionNote}
            onChange={(e) => setEditCompletionNote(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
