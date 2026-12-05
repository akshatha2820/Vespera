import { useCallback, useEffect, useState } from 'react';
import { Edit3, Image as ImageIcon, Trash2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { mapStaffError } from '@/lib/rbac';
import { getStoragePublicUrl } from '@/lib/supabase';
import {
  deleteProductImage,
  listProducts,
  setMainProductImage,
  uploadProductImage,
} from '@/services/catalogueService';
import { updateStaffProductContent } from '@/services/staffService';
import {
  Badge,
  Button,
  DataTable,
  Input,
  Modal,
  PageHeader,
  SectionCard,
  Textarea,
  statusTone,
} from '@/components/ui';

export function StaffProductsPage() {
  const { isMasterAdmin, can } = useAuth();
  const { pushToast } = useToast();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [editProd, setEditProd] = useState(null);
  const [form, setForm] = useState({});
  const [savingContent, setSavingContent] = useState(false);

  const [mediaProd, setMediaProd] = useState(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const canEditContent = isMasterAdmin || can('products_content', 'edit') || can('products', 'edit');
  const canEditMedia = isMasterAdmin || can('products_media', 'edit') || can('products', 'edit');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listProducts();
      setProducts(list);
      if (mediaProd) {
        const refreshed = list.find((p) => p.id === mediaProd.id);
        if (refreshed) setMediaProd(refreshed);
      }
    } catch (err) {
      setError(mapStaffError(err));
    } finally {
      setLoading(false);
    }
  }, [mediaProd]);

  useEffect(() => {
    void load();
  }, [load]);

  function openContentEditor(p) {
    setEditProd(p);
    setForm({
      name: p.name || '',
      subtitle: p.subtitle || '',
      description: p.description || '',
      ingredients_info: p.ingredients_info || '',
      usage_info: p.usage_info || '',
      seo_title: p.seo_title || '',
      seo_description: p.seo_description || '',
    });
  }

  async function handleSaveContent(e) {
    e?.preventDefault?.();
    if (!editProd) return;
    setSavingContent(true);
    try {
      await updateStaffProductContent(editProd.id, form);
      pushToast('Product copy & SEO updated.', 'success');
      setEditProd(null);
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setSavingContent(false);
    }
  }

  async function handleUploadImage(e) {
    const file = e.target.files?.[0];
    if (!file || !mediaProd) return;
    setUploadingMedia(true);
    try {
      await uploadProductImage({
        productId: mediaProd.id,
        file,
        altText: mediaProd.name,
        isMain: (mediaProd.images ?? []).length === 0,
      });
      pushToast('Image uploaded to catalogue.', 'success');
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    } finally {
      setUploadingMedia(false);
    }
  }

  async function handleSetMain(img) {
    if (!mediaProd) return;
    try {
      await setMainProductImage(mediaProd.id, img.id);
      pushToast('Primary image updated.', 'success');
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    }
  }

  async function handleDeleteImage(img) {
    try {
      await deleteProductImage(img);
      pushToast('Image removed.', 'success');
      await load();
    } catch (err) {
      pushToast(mapStaffError(err), 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Staff Portal', to: '/staff' }, { label: 'Products (Content)' }]}
        title="Catalogue Content & Media"
        description="Manage fragrance descriptions, usage notes, SEO, and imagery. Pricing and publish approvals remain protected by PostgreSQL column guards."
      />

      <SectionCard title="Fragrance Catalogue">
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={products}
          rowKey={(r) => r.id}
          searchFields={[(r) => r.name, (r) => r.subtitle, (r) => r.category?.name]}
          columns={[
            {
              key: 'name',
              header: 'Fragrance',
              render: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.name}</p>
                  <p className="text-xs text-ink-muted">{r.subtitle || '—'}</p>
                </div>
              ),
            },
            {
              key: 'variants',
              header: 'Variants',
              render: (r) => (
                <span className="text-xs text-ink-muted">{(r.variants ?? []).length} sizes</span>
              ),
            },
            {
              key: 'status',
              header: 'Publish State',
              render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge>,
            },
            {
              key: 'actions',
              header: 'Edit',
              render: (r) => (
                <div className="flex flex-wrap gap-2">
                  {canEditContent && (
                    <Button size="sm" variant="secondary" onClick={() => openContentEditor(r)}>
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit Copy
                    </Button>
                  )}
                  {canEditMedia && (
                    <Button size="sm" variant="ghost" onClick={() => setMediaProd(r)}>
                      <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      Media ({(r.images ?? []).length})
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </SectionCard>

      {/* Non-pricing Content Modal */}
      <Modal
        open={Boolean(editProd)}
        onClose={() => setEditProd(null)}
        title={`Edit Copy — ${editProd?.name || ''}`}
        subtitle="Price, MRP, and Publish Status cannot be edited from this screen."
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditProd(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSaveContent()} loading={savingContent}>
              Save Content
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveContent} className="space-y-3">
          <Input
            label="Fragrance Name"
            required
            value={form.name || ''}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <Input
            label="Subtitle"
            value={form.subtitle || ''}
            onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
          />
          <Textarea
            label="Editorial Description"
            rows={3}
            value={form.description || ''}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
          <Textarea
            label="Ingredients Information"
            rows={2}
            value={form.ingredients_info || ''}
            onChange={(e) => setForm((f) => ({ ...f, ingredients_info: e.target.value }))}
          />
          <Textarea
            label="Application / Usage Guidance"
            rows={2}
            value={form.usage_info || ''}
            onChange={(e) => setForm((f) => ({ ...f, usage_info: e.target.value }))}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="SEO Title"
              value={form.seo_title || ''}
              onChange={(e) => setForm((f) => ({ ...f, seo_title: e.target.value }))}
            />
            <Input
              label="SEO Meta Description"
              value={form.seo_description || ''}
              onChange={(e) => setForm((f) => ({ ...f, seo_description: e.target.value }))}
            />
          </div>
        </form>
      </Modal>

      {/* Media Manager Modal */}
      <Modal
        open={Boolean(mediaProd)}
        onClose={() => setMediaProd(null)}
        title={`Imagery — ${mediaProd?.name || ''}`}
        maxWidth="max-w-2xl"
        footer={
          <Button variant="secondary" onClick={() => setMediaProd(null)}>
            Done
          </Button>
        }
      >
        {mediaProd && (
          <div className="space-y-4">
            <label className="inline-flex items-center gap-2 rounded-sm border border-espresso px-4 py-2 text-xs font-medium text-espresso hover:bg-espresso hover:text-ivory cursor-pointer">
              <span>{uploadingMedia ? 'Uploading...' : 'Upload Fragrance Image'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={uploadingMedia}
                onChange={(e) => void handleUploadImage(e)}
              />
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {(mediaProd.images ?? []).map((img) => (
                <div
                  key={img.id}
                  className="rounded-sm border border-champagne bg-white p-2 space-y-2 text-xs"
                >
                  <img
                    src={getStoragePublicUrl('product-images', img.storage_path)}
                    alt={img.alt_text || mediaProd.name}
                    className="h-28 w-full object-cover rounded-xs bg-ivory-secondary"
                  />
                  <div className="flex items-center justify-between gap-1">
                    {img.is_main ? (
                      <Badge tone="gold">Primary</Badge>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => void handleSetMain(img)}>
                        Set Primary
                      </Button>
                    )}
                    <button
                      type="button"
                      aria-label="Delete product image"
                      onClick={() => void handleDeleteImage(img)}
                      className="p-1 text-ink-muted hover:text-semantic-error"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
