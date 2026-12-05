import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { getBrandProfile, saveBrandProfile, uploadBrandAsset } from '@/services/commerceService';
import { getStoragePublicUrl } from '@/lib/supabase';
import { Button, Input, PageHeader, SectionCard, Textarea } from '@/components/ui';

export function BrandProfilePage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canManage = can('website_settings', 'manage_settings');

  const [form, setForm] = useState({
    id: null,
    brand_name: 'Vespera',
    tagline: '',
    description: '',
    brand_story: '',
    logo_storage_path: '',
    contact_email: '',
    contact_phone: '',
    website_url: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getBrandProfile();
      if (data) setForm((prev) => ({ ...prev, ...data }));
    } catch (err) {
      pushToast(err.message || 'Unable to load brand profile.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleLogoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadBrandAsset(file, 'logo');
      setForm((p) => ({ ...p, logo_storage_path: res.path }));
      pushToast('Brand logo uploaded to Storage. Save profile to persist.', 'info');
    } catch (err) {
      pushToast(err.message || 'Upload failed.', 'error');
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        brand_name: form.brand_name.trim(),
        tagline: form.tagline?.trim() || null,
        description: form.description?.trim() || null,
        brand_story: form.brand_story?.trim() || null,
        logo_storage_path: form.logo_storage_path || null,
        contact_email: form.contact_email?.trim() || null,
        contact_phone: form.contact_phone?.trim() || null,
        website_url: form.website_url?.trim() || null,
      };
      if (form.id) payload.id = form.id;
      const saved = await saveBrandProfile(payload);
      setForm((p) => ({ ...p, ...saved }));
      pushToast('Vespera brand profile updated.', 'success');
    } catch (err) {
      pushToast(err.message || 'Failed to save brand profile.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Brand Profile' }]}
        title="Single-Brand Profile"
        description="Manage Vespera's brand story, official assets, and contact identity."
      />

      <SectionCard title="Vespera Identity">
        {loading ? (
          <div className="h-40 animate-pulse rounded bg-ivory-secondary" />
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Brand Name"
                required
                disabled={!canManage}
                value={form.brand_name}
                onChange={(e) => setForm((p) => ({ ...p, brand_name: e.target.value }))}
              />
              <Input
                label="Tagline"
                disabled={!canManage}
                value={form.tagline ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
              />
              <Input
                label="Contact Email"
                type="email"
                disabled={!canManage}
                value={form.contact_email ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, contact_email: e.target.value }))}
              />
              <Input
                label="Contact Phone"
                disabled={!canManage}
                value={form.contact_phone ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, contact_phone: e.target.value }))}
              />
              <Input
                label="Website URL"
                disabled={!canManage}
                value={form.website_url ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, website_url: e.target.value }))}
              />
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-ink">
                  Brand Logo (Supabase Storage: brand-assets)
                </label>
                {canManage && (
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    onChange={handleLogoUpload}
                    className="text-xs"
                  />
                )}
                {form.logo_storage_path && (
                  <img
                    src={getStoragePublicUrl('brand-assets', form.logo_storage_path)}
                    alt="Vespera brand logo"
                    className="h-14 w-auto rounded border border-champagne p-1"
                  />
                )}
              </div>
            </div>
            <Textarea
              label="Brand Description"
              disabled={!canManage}
              value={form.description ?? ''}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
            <Textarea
              label="Brand Story"
              rows={4}
              disabled={!canManage}
              value={form.brand_story ?? ''}
              onChange={(e) => setForm((p) => ({ ...p, brand_story: e.target.value }))}
            />
            {canManage && (
              <Button type="submit" loading={saving}>
                Save Brand Profile
              </Button>
            )}
          </form>
        )}
      </SectionCard>
    </div>
  );
}
