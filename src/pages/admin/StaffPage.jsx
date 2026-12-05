import { useCallback, useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { listStaffAndRoles, setStaffActiveWithRevoke } from '@/services/commerceService';
import { ALL_ACTIONS, ALL_RESOURCES, hasRolePermission, mapStaffError } from '@/lib/rbac';
import { formatDateTime } from '@/utils/format';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  PageHeader,
  SectionCard,
} from '@/components/ui';
import {
  AddStaffModal,
  OneTimeCredentialsModal,
  StaffDetailModal,
} from '@/components/admin/StaffLifecycleModals';

export function StaffPage() {
  const { user, isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();
  const [staff, setStaff] = useState([]);
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [rolePermissions, setRolePermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [addOpen, setAddOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);
  const [issuedCredentials, setIssuedCredentials] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listStaffAndRoles();
      setStaff(data.staff ?? []);
      setRoles(data.roles ?? []);
      setPermissions(data.permissions ?? []);
      setRolePermissions(data.rolePermissions ?? []);
      if (data.partialError) {
        setError(data.partialError);
      }
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleConfirmQuickToggle() {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      const nextActive = !(toggleTarget.is_active && toggleTarget.profile?.is_active !== false);
      await setStaffActiveWithRevoke(toggleTarget.user_id, nextActive, 'Updated from staff list');
      pushToast(
        nextActive
          ? 'Staff access reactivated and audited.'
          : 'Staff access deactivated, audited, and active sessions revoked.',
        'success',
      );
      setToggleTarget(null);
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setToggling(false);
    }
  }

  function getRoleMatrixActions(role, resource) {
    if (role.slug === 'master_admin') return ALL_ACTIONS;
    const permById = new Map(permissions.map((p) => [p.id, p]));
    const dbActions = rolePermissions
      .filter((rp) => rp.role_id === role.id)
      .map((rp) => permById.get(rp.permission_id))
      .filter((p) => p && p.resource === resource)
      .map((p) => p.action);
    if (dbActions.length > 0) return dbActions;
    return ALL_ACTIONS.filter((a) => hasRolePermission(role.slug, resource, a));
  }

  const canCreateStaff = can('staff', 'create') && can('staff', 'edit');

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Staff & Roles' }]}
        title="Staff & Permission Governance"
        description="Onboard staff members, inspect effective permissions, manage overrides, and control lifecycle access. All permissions are enforced in PostgreSQL."
        actions={
          canCreateStaff && (
            <Button variant="primary" onClick={() => setAddOpen(true)}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add Staff
            </Button>
          )
        }
      />

      <SectionCard title="Staff Accounts">
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={staff}
          rowKey={(r) => r.user_id}
          searchFields={[(r) => r.profile?.email, (r) => r.profile?.full_name, (r) => r.role?.name]}
          emptyTitle="No staff assignments found"
          emptyDescription="Use Add Staff (Path C: Link Existing Account) to grant role-scoped staff access."
          columns={[
            {
              key: 'email',
              header: 'Staff Member',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.profile?.full_name || 'Staff Member'}</p>
                  <p className="text-xs text-ink-muted">{r.profile?.email}</p>
                  {r.profile?.phone && <p className="text-xs text-ink-muted">{r.profile.phone}</p>}
                </div>
              ),
            },
            {
              key: 'role',
              header: 'Role',
              render: (r) => <Badge tone="espresso">{r.role?.name || 'Unassigned'}</Badge>,
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => {
                const active = Boolean(r.is_active && r.profile?.is_active !== false);
                return (
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={active ? 'success' : 'error'}>
                      {active ? 'Active' : 'Inactive'}
                    </Badge>
                    {r.profile?.requires_password_reset && (
                      <Badge tone="warning">Reset Pending</Badge>
                    )}
                  </div>
                );
              },
            },
            {
              key: 'last_seen',
              header: 'Last Seen',
              render: (r) => (
                <span className="text-xs text-ink-muted">
                  {formatDateTime(r.profile?.last_seen_at)}
                </span>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (r) => {
                const active = Boolean(r.is_active && r.profile?.is_active !== false);
                const isSelf = r.user_id === user?.id;
                const canToggle =
                  !isSelf &&
                  can('staff', 'edit') &&
                  (r.role?.slug !== 'master_admin' || isMasterAdmin);
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedUserId(r.user_id)}
                    >
                      Manage
                    </Button>
                    {canToggle && (
                      <Button
                        variant={active ? 'danger' : 'ghost'}
                        size="sm"
                        onClick={() => setToggleTarget(r)}
                      >
                        {active ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="Role Permission Matrix"
        subtitle="Enforced server-side via PostgreSQL RLS and has_permission()."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-champagne">
            <thead className="bg-ivory-secondary text-taupe uppercase">
              <tr>
                <th className="border border-champagne px-3 py-2 text-left">Resource</th>
                {roles.map((r) => (
                  <th key={r.id} className="border border-champagne px-3 py-2 text-left">
                    {r.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...new Set([...ALL_RESOURCES, ...permissions.map((p) => p.resource)])].map((res) => (
                <tr key={res}>
                  <td className="border border-champagne px-3 py-2 font-medium capitalize">
                    {res.replace(/_/g, ' ')}
                  </td>
                  {roles.map((r) => {
                    const actions = getRoleMatrixActions(r, res);
                    return (
                      <td key={r.id} className="border border-champagne px-3 py-2 text-ink-muted">
                        {actions.length ? actions.join(', ') : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <AddStaffModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        roles={roles}
        rolesLoading={loading}
        rolesError={error}
        onRetryRoles={load}
        permissions={permissions}
        rolePermissions={rolePermissions}
        onCreated={load}
        onCredentialsIssued={(creds) => setIssuedCredentials(creds)}
      />

      <StaffDetailModal
        open={Boolean(selectedUserId)}
        userId={selectedUserId}
        onClose={() => setSelectedUserId(null)}
        roles={roles}
        permissions={permissions}
        onUpdated={load}
        onCredentialsIssued={(creds) => setIssuedCredentials(creds)}
      />

      <OneTimeCredentialsModal
        credentials={issuedCredentials}
        onClose={() => setIssuedCredentials(null)}
      />

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={() => void handleConfirmQuickToggle()}
        loading={toggling}
        tone={toggleTarget?.is_active ? 'danger' : 'primary'}
        title={toggleTarget?.is_active ? 'Deactivate Staff Account' : 'Reactivate Staff Account'}
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Reactivate'}
        message={
          toggleTarget?.is_active
            ? `Deactivate ${toggleTarget?.profile?.email}? PostgreSQL immediately denies all staff data access.`
            : `Reactivate ${toggleTarget?.profile?.email}?`
        }
      />
    </div>
  );
}
