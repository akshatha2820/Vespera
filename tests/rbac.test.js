import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  canShowAdminSwitchButton,
  canShowStaffSwitchButton,
  DESIGNATED_ADMIN_EMAIL,
  DESIGNATED_ADMIN_UID,
  hasRolePermission,
  mapStaffError,
} from '@/lib/rbac';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('Admin RBAC Permission Matrix', () => {
  it('grants Master Admin full privileges across sensitive financial, staff, and log resources', () => {
    expect(hasRolePermission('master_admin', 'taxes', 'manage_settings')).toBe(true);
    expect(hasRolePermission('master_admin', 'staff', 'manage_settings')).toBe(true);
    expect(hasRolePermission('master_admin', 'activity_logs', 'view')).toBe(true);
    expect(hasRolePermission('master_admin', 'pricing', 'edit')).toBe(true);
  });

  it('restricts Store Manager from staff management, tax settings, and activity logs', () => {
    expect(hasRolePermission('store_manager', 'products', 'create')).toBe(true);
    expect(hasRolePermission('store_manager', 'orders', 'approve')).toBe(true);
    expect(hasRolePermission('store_manager', 'staff', 'view')).toBe(false);
    expect(hasRolePermission('store_manager', 'taxes', 'manage_settings')).toBe(false);
    expect(hasRolePermission('store_manager', 'activity_logs', 'view')).toBe(false);
  });

  it('restricts Fulfilment Staff and Inventory Staff to least-privilege operations', () => {
    expect(hasRolePermission('fulfilment_staff', 'orders', 'edit')).toBe(true);
    expect(hasRolePermission('fulfilment_staff', 'products', 'delete')).toBe(false);
    expect(hasRolePermission('fulfilment_staff', 'pricing', 'edit')).toBe(false);

    expect(hasRolePermission('inventory_staff', 'inventory', 'edit')).toBe(true);
    expect(hasRolePermission('inventory_staff', 'suppliers', 'create')).toBe(true);
    expect(hasRolePermission('inventory_staff', 'orders', 'view')).toBe(false);
    expect(hasRolePermission('inventory_staff', 'products', 'delete')).toBe(false);
  });

  it('keeps SQL RBAC seed synchronized with all 4 roles', () => {
    const sql = fs.readFileSync(path.join(ROOT, 'database/database_setup.sql'), 'utf8');
    expect(sql).toContain("'master_admin'");
    expect(sql).toContain("'store_manager'");
    expect(sql).toContain("'fulfilment_staff'");
    expect(sql).toContain("'inventory_staff'");
  });

  it('shows the storefront Admin Panel switch button strictly for the designated Master Admin', () => {
    expect(
      canShowAdminSwitchButton(
        { id: DESIGNATED_ADMIN_UID, email: DESIGNATED_ADMIN_EMAIL },
        true,
      ),
    ).toBe(true);
    expect(
      canShowAdminSwitchButton(
        { id: 'other-uid', email: 'AKSHATHA2820@GMAIL.COM' },
        true,
      ),
    ).toBe(true);
    expect(
      canShowAdminSwitchButton(
        { id: DESIGNATED_ADMIN_UID, email: DESIGNATED_ADMIN_EMAIL },
        false,
      ),
    ).toBe(false);
    expect(
      canShowAdminSwitchButton(
        { id: 'customer-1', email: 'patron@vespera.in' },
        true,
      ),
    ).toBe(false);
    expect(
      canShowAdminSwitchButton(
        { id: 'customer-1', email: 'patron@vespera.in' },
        false,
      ),
    ).toBe(false);
    expect(canShowAdminSwitchButton(null, true)).toBe(false);

    // Staff Panel button strictly visible only to non-Master-Admin staff accounts
    expect(canShowStaffSwitchButton({ id: 'staff-1', email: 'manager@vespera.in' }, true, false)).toBe(true);
    expect(canShowStaffSwitchButton({ id: 'cust-1', email: 'patron@vespera.in' }, false, false)).toBe(false);
    expect(canShowStaffSwitchButton(null, true, false)).toBe(false);
    expect(
      canShowStaffSwitchButton({ id: DESIGNATED_ADMIN_UID, email: DESIGNATED_ADMIN_EMAIL }, true, true),
    ).toBe(false);
  });

  it('maps undeployed Edge Function FunctionsFetchError to actionable Path C / deploy guidance', () => {
    const err = Object.assign(new Error('Failed to send a request to the Edge Function'), {
      code: 'FunctionsFetchError',
    });
    expect(mapStaffError(err)).toMatch(/not deployed yet/i);
    expect(mapStaffError({ message: 'Failed to send a request to the Edge Function' })).toMatch(
      /Link Existing Account/i,
    );
  });
});
