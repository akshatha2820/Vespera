import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  listBannersAndContent,
  saveBanner,
  saveContentSection,
  uploadBannerImage,
} from '@/services/commerceService';
import { getStoragePublicUrl } from '@/lib/supabase';
import { slugify } from '@/utils/format';
import { validateRequired } from '@/utils/validation';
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

export function BannersPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canEdit = can('banners', 'edit');

  const [banners, setBanners] = useState([]);
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    id: null,
    title: '',
    banner_type: 'hero',
    subtitle: '',
    cta_label: '',
    cta_url: '',
    desktop_image_path: '',
    mobile_image_path: '',
    display_order: 0,
    is_published: false,
  });

  const [secModalOpen, setSecModalOpen] = useState(false);
  const [secForm, setSecForm] = useState({
    id: null,
    section_key: '',
    section_type: 'editorial',
    title: '',
    body: '',
    display_order: 0,
    is_published: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listBannersAndContent();
      setBanners(data.banners);
      setSections(data.sections);
    } catch (err) {
      pushToast(err.message || 'Unable to load banners.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleImageUpload(e, slot) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadBannerImage(file, slot);
      setForm((p) => ({
        ...p,
        [slot === 'desktop' ? 'desktop_image_path' : 'mobile_image_path']: res.path,
      }));
      pushToast(`${slot} banner uploaded to campaign-images.`, 'success');
    } catch (err) {
      pushToast(err.message || 'Upload failed.', 'error');
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    const errMsg = validateRequired(form.title, 'Banner title');
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    try {
      const payload = {
        title: form.title.trim(),
        banner_type: form.banner_type,
        subtitle: form.subtitle.trim() || null,
        cta_label: form.cta_label.trim() || null,
        cta_url: form.cta_url.trim() || null,
        desktop_image_path: form.desktop_image_path || null,
        mobile_image_path: form.mobile_image_path || null,
        display_order: Number(form.display_order || 0),
        is_published: Boolean(form.is_published),
      };
      if (form.id) payload.id = form.id;
      await saveBanner(payload);
      pushToast('Banner content saved.', 'success');
      setModalOpen(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save banner.', 'error');
    }
  }

  async function handleSaveSection(e) {
    e.preventDefault();
    const titleErr = validateRequired(secForm.title, 'Section title');
    const keyErr = validateRequired(secForm.section_key || slugify(secForm.title), 'Section key');
    if (titleErr || keyErr) {
      pushToast(titleErr || keyErr, 'error');
      return;
    }
    try {
      const payload = {
        section_key: (secForm.section_key || slugify(secForm.title)).trim(),
        section_type: secForm.section_type.trim() || 'editorial',
        title: secForm.title.trim(),
        body: secForm.body.trim() || null,
        display_order: Number(secForm.display_order || 0),
        is_published: Boolean(secForm.is_published),
      };
      if (secForm.id) payload.id = secForm.id;
      await saveContentSection(payload);
      pushToast('Editorial content section saved.', 'success');
      setSecModalOpen(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save content section.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Banners & Content' }]}
        title="Homepage Banners & Content Foundation"
        description="Manage upcoming storefront banners and editorial content sections in Supabase Storage (customer storefront excluded in Phase 1)."
        actions={
          canEdit && (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setSecForm({
                    id: null,
                    section_key: '',
                    section_type: 'editorial',
                    title: '',
                    body: '',
                    display_order: 0,
                    is_published: false,
                  });
                  setSecModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Section
              </Button>
              <Button
                onClick={() => {
                  setForm({
                    id: null,
                    title: '',
                    banner_type: 'hero',
                    subtitle: '',
                    cta_label: '',
                    cta_url: '',
                    desktop_image_path: '',
                    mobile_image_path: '',
                    display_order: 0,
                    is_published: false,
                  });
                  setModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Banner
              </Button>
            </div>
          )
        }
      />

      <SectionCard title="Homepage & Campaign Banners">
        <DataTable
          loading={loading}
          rows={banners}
          searchFields={['title', 'banner_type']}
          emptyTitle="No banners configured"
          emptyDescription="Create hero or campaign banners ready for the storefront phase."
          columns={[
            {
              key: 'preview',
              header: 'Asset',
              render: (r) =>
                r.desktop_image_path ? (
                  <img
                    src={getStoragePublicUrl('campaign-images', r.desktop_image_path)}
                    alt={r.title}
                    className="h-10 w-20 rounded border border-champagne bg-ivory-secondary object-cover"
                  />
                ) : (
                  '—'
                ),
            },
            { key: 'title', header: 'Title' },
            { key: 'banner_type', header: 'Type' },
            { key: 'display_order', header: 'Order' },
            {
              key: 'is_published',
              header: 'Status',
              render: (r) => (
                <Badge tone={r.is_published ? 'success' : 'neutral'}>
                  {r.is_published ? 'Published' : 'Draft'}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: 'Edit',
              render: (r) =>
                canEdit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setForm({
                        id: r.id,
                        title: r.title ?? '',
                        banner_type: r.banner_type ?? 'hero',
                        subtitle: r.subtitle ?? '',
                        cta_label: r.cta_label ?? '',
                        cta_url: r.cta_url ?? '',
                        desktop_image_path: r.desktop_image_path ?? '',
                        mobile_image_path: r.mobile_image_path ?? '',
                        display_order: r.display_order ?? 0,
                        is_published: Boolean(r.is_published),
                      });
                      setModalOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>

      <SectionCard title="Editorial Content Sections">
        <DataTable
          loading={loading}
          rows={sections}
          searchFields={['title', 'section_key', 'section_type']}
          emptyTitle="No editorial sections configured"
          emptyDescription="Add editorial brand storytelling sections for the storefront."
          columns={[
            {
              key: 'section_key',
              header: 'Key',
              render: (r) => <span className="font-mono text-xs">{r.section_key}</span>,
            },
            { key: 'title', header: 'Title' },
            { key: 'section_type', header: 'Type' },
            { key: 'display_order', header: 'Order' },
            {
              key: 'is_published',
              header: 'Status',
              render: (r) => (
                <Badge tone={r.is_published ? 'success' : 'neutral'}>
                  {r.is_published ? 'Published' : 'Draft'}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: 'Edit',
              render: (r) =>
                canEdit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSecForm({
                        id: r.id,
                        section_key: r.section_key ?? '',
                        section_type: r.section_type ?? 'editorial',
                        title: r.title ?? '',
                        body: r.body ?? '',
                        display_order: r.display_order ?? 0,
                        is_published: Boolean(r.is_published),
                      });
                      setSecModalOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Homepage Banner' : 'New Homepage Banner'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="banner-form">
              Save Banner
            </Button>
          </>
        }
      >
        <form id="banner-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Title"
              required
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            />
            <Select
              label="Banner Type"
              value={form.banner_type}
              onChange={(e) => setForm((p) => ({ ...p, banner_type: e.target.value }))}
            >
              <option value="hero">Homepage Hero</option>
              <option value="campaign">Campaign Banner</option>
              <option value="promo">Promotional Strip</option>
            </Select>
            <Input
              label="Subtitle"
              value={form.subtitle}
              onChange={(e) => setForm((p) => ({ ...p, subtitle: e.target.value }))}
            />
            <Input
              label="Display Order"
              type="number"
              value={form.display_order}
              onChange={(e) => setForm((p) => ({ ...p, display_order: e.target.value }))}
            />
            <Input
              label="CTA Label"
              value={form.cta_label ?? ''}
              onChange={(e) => setForm((p) => ({ ...p, cta_label: e.target.value }))}
            />
            <Input
              label="CTA Target Path"
              value={form.cta_url ?? ''}
              onChange={(e) => setForm((p) => ({ ...p, cta_url: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium">Desktop Asset</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={(e) => void handleImageUpload(e, 'desktop')}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium">Mobile Asset</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={(e) => void handleImageUpload(e, 'mobile')}
                className="text-xs"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={Boolean(form.is_published)}
              onChange={(e) => setForm((p) => ({ ...p, is_published: e.target.checked }))}
            />
            Published
          </label>
        </form>
      </Modal>

      <Modal
        open={secModalOpen}
        onClose={() => setSecModalOpen(false)}
        title={secForm.id ? 'Edit Editorial Section' : 'New Editorial Section'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSecModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="sec-form">
              Save Section
            </Button>
          </>
        }
      >
        <form id="sec-form" onSubmit={handleSaveSection} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Title"
              required
              value={secForm.title}
              onChange={(e) =>
                setSecForm((p) => ({
                  ...p,
                  title: e.target.value,
                  section_key: p.id ? p.section_key : slugify(e.target.value),
                }))
              }
            />
            <Input
              label="Section Key"
              required
              value={secForm.section_key}
              onChange={(e) => setSecForm((p) => ({ ...p, section_key: e.target.value }))}
            />
            <Input
              label="Section Type"
              value={secForm.section_type}
              onChange={(e) => setSecForm((p) => ({ ...p, section_type: e.target.value }))}
            />
            <Input
              label="Display Order"
              type="number"
              value={secForm.display_order}
              onChange={(e) => setSecForm((p) => ({ ...p, display_order: e.target.value }))}
            />
          </div>
          <Textarea
            label="Editorial Body"
            rows={4}
            value={secForm.body}
            onChange={(e) => setSecForm((p) => ({ ...p, body: e.target.value }))}
          />
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={Boolean(secForm.is_published)}
              onChange={(e) => setSecForm((p) => ({ ...p, is_published: e.target.checked }))}
            />
            Published
          </label>
        </form>
      </Modal>
    </div>
  );
}
