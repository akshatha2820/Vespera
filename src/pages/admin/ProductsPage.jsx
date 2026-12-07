import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, ImagePlus, Plus, Star, Trash2, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  addProductScentNote,
  archiveProduct,
  deleteProductImage,
  listCategories,
  listProducts,
  listScentFamilies,
  listScentNotes,
  removeProductScentNote,
  saveProduct,
  saveProductTaxAssignment,
  saveVariant,
  setMainProductImage,
  uploadProductImage,
} from '@/services/catalogueService';
import { listTaxCategories } from '@/services/operationsService';
import { getStoragePublicUrl } from '@/lib/supabase';
import { validateHsnCode } from '@/utils/gst';
import { formatINR, slugify } from '@/utils/format';
import { validateImageFile, validatePricePair, validateRequired } from '@/utils/validation';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  Input,
  Modal,
  PageHeader,
  SectionCard,
  Select,
  statusTone,
  Textarea,
} from '@/components/ui';

const PRODUCT_TYPES = [
  { value: 'extrait_de_parfum', label: 'Extrait de Parfum' },
  { value: 'eau_de_parfum', label: 'Eau de Parfum' },
  { value: 'travel_atomizer', label: 'Travel Atomizer' },
  { value: 'discovery_sample_set', label: 'Discovery Sample Set' },
  { value: 'curated_duo_set', label: 'Curated Duo Set' },
  { value: 'gift_packaging', label: 'Gift Packaging' },
];

const INITIAL_PRODUCT = {
  id: null,
  name: '',
  slug: '',
  reference_sku: '',
  product_type: 'extrait_de_parfum',
  category_id: '',
  scent_family_id: '',
  concentration: '',
  scent_profile: '',
  short_description: '',
  description: '',
  ingredients_info: '',
  usage_info: '',
  status: 'draft',
  is_featured: false,
  seo_title: '',
  seo_description: '',
  tax_category_id: '',
};

const INITIAL_VARIANT = {
  id: null,
  sku: '',
  variant_name: '',
  concentration: '',
  volume_ml: '',
  packaging_type: '',
  colour: '',
  mrp: '',
  selling_price: '',
  weight_grams: '',
  dimensions_cm: '',
  tax_category_id: '',
  hsn_code_override: '',
  is_active: true,
};

function getVariantAvailableStock(variant) {
  const inv = Array.isArray(variant.inventory) ? variant.inventory[0] : variant.inventory;
  return inv?.available_stock ?? 0;
}

export function ProductsPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [families, setFamilies] = useState([]);
  const [allNotes, setAllNotes] = useState([]);
  const [taxCategories, setTaxCategories] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [productForm, setProductForm] = useState(INITIAL_PRODUCT);
  const [productErrors, setProductErrors] = useState({});
  const [savingProduct, setSavingProduct] = useState(false);
  const productImageInputRef = useRef(null);
  const [productImageFile, setProductImageFile] = useState(null);
  const [productImagePreview, setProductImagePreview] = useState('');

  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiving, setArchiving] = useState(false);

  const [detailProductId, setDetailProductId] = useState(null);
  const detailProduct = products.find((p) => p.id === detailProductId) ?? null;
  const [variantForm, setVariantForm] = useState(INITIAL_VARIANT);
  const [variantError, setVariantError] = useState(null);
  const [savingVariant, setSavingVariant] = useState(false);

  const [noteTier, setNoteTier] = useState('top');
  const [selectedNoteId, setSelectedNoteId] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const fileInputRef = useRef(null);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageType, setImageType] = useState('gallery');
  const [imageIsMain, setImageIsMain] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const canCreate = can('products', 'create');
  const canEdit = can('products', 'edit');
  const canDelete = can('products', 'delete');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prods, cats, fams, notes, taxes] = await Promise.all([
        listProducts(),
        listCategories(),
        listScentFamilies(),
        listScentNotes(),
        listTaxCategories().catch(() => []),
      ]);
      setProducts(prods);
      setCategories(cats);
      setFamilies(fams);
      setAllNotes(notes);
      setTaxCategories(taxes);
    } catch (err) {
      setError(err.message || 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function openNewProduct() {
    setProductForm(INITIAL_PRODUCT);
    setProductErrors({});
    setProductImageFile(null);
    setProductImagePreview('');
    if (productImageInputRef.current) productImageInputRef.current.value = '';
    setProductModalOpen(true);
  }

  function openEditProduct(product) {
    setProductForm({
      id: product.id,
      name: product.name ?? '',
      slug: product.slug ?? '',
      reference_sku: product.reference_sku ?? '',
      product_type: product.product_type ?? 'extrait_de_parfum',
      category_id: product.category_id ?? '',
      scent_family_id: product.scent_family_id ?? '',
      concentration: product.concentration ?? '',
      scent_profile: product.scent_profile ?? '',
      short_description: product.short_description ?? '',
      description: product.description ?? '',
      ingredients_info: product.ingredients_info ?? '',
      usage_info: product.usage_info ?? '',
      status: product.status ?? 'draft',
      is_featured: Boolean(product.is_featured),
      seo_title: product.seo_title ?? '',
      seo_description: product.seo_description ?? '',
      tax_category_id:
        (Array.isArray(product.tax_assignment)
          ? product.tax_assignment[0]?.tax_category_id
          : product.tax_assignment?.tax_category_id) ?? '',
    });
    setProductErrors({});
    setProductImageFile(null);
    setProductImagePreview('');
    if (productImageInputRef.current) productImageInputRef.current.value = '';
    setProductModalOpen(true);
  }

  function handleSelectProductModalImage(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const errMsg = validateImageFile(file);
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    setProductImageFile(file);
    setProductImagePreview(URL.createObjectURL(file));
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    const errs = {};
    const nameErr = validateRequired(productForm.name, 'Product name');
    if (nameErr) errs.name = nameErr;
    const slugErr = validateRequired(productForm.slug || slugify(productForm.name), 'Slug');
    if (slugErr) errs.slug = slugErr;

    if (Object.keys(errs).length > 0) {
      setProductErrors(errs);
      return;
    }

    setSavingProduct(true);
    try {
      const { tax_category_id: selectedTaxCategoryId, ...restForm } = productForm;
      const payload = {
        ...restForm,
        slug: productForm.slug.trim() || slugify(productForm.name),
        reference_sku: productForm.reference_sku.trim() || null,
        category_id: productForm.category_id || null,
        scent_family_id: productForm.scent_family_id || null,
      };
      if (!payload.id) delete payload.id;
      const saved = await saveProduct(payload);
      if (saved?.id) {
        await saveProductTaxAssignment({
          productId: saved.id,
          taxCategoryId: selectedTaxCategoryId || null,
        });
      }
      if (productImageFile && saved?.id) {
        await uploadProductImage({
          productId: saved.id,
          file: productImageFile,
          altText: saved.name,
          imageType: 'main',
          isMain: true,
          displayOrder: 1,
        });
      }
      pushToast(
        productImageFile
          ? 'Product and main image saved to Supabase.'
          : 'Product saved to Supabase.',
        'success',
      );
      setProductImageFile(null);
      setProductImagePreview('');
      setProductModalOpen(false);
      await loadAll();
    } catch (err) {
      pushToast(err.message || 'Failed to save product.', 'error');
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await archiveProduct(archiveTarget.id);
      pushToast(`Archived ${archiveTarget.name}.`, 'success');
      setArchiveTarget(null);
      await loadAll();
    } catch (err) {
      pushToast(err.message || 'Unable to archive product.', 'error');
    } finally {
      setArchiving(false);
    }
  }

  async function handleSaveVariant(e) {
    e.preventDefault();
    if (!detailProduct) return;
    setVariantError(null);
    const skuErr = validateRequired(variantForm.sku, 'SKU');
    const nameErr = validateRequired(variantForm.variant_name, 'Variant name');
    const priceErr = validatePricePair(variantForm.mrp, variantForm.selling_price);
    const hsnErr = validateHsnCode(variantForm.hsn_code_override);
    const firstErr = skuErr || nameErr || priceErr || hsnErr;
    if (firstErr) {
      setVariantError(firstErr);
      return;
    }

    setSavingVariant(true);
    try {
      const payload = {
        sku: variantForm.sku.trim().toUpperCase(),
        variant_name: variantForm.variant_name.trim(),
        concentration: variantForm.concentration.trim() || null,
        volume_ml:
          variantForm.volume_ml !== '' && variantForm.volume_ml !== null
            ? Number(variantForm.volume_ml)
            : null,
        packaging_type: variantForm.packaging_type.trim() || null,
        colour: variantForm.colour.trim() || null,
        mrp: Number(variantForm.mrp),
        selling_price: Number(variantForm.selling_price),
        weight_grams:
          variantForm.weight_grams !== '' && variantForm.weight_grams !== null
            ? Number(variantForm.weight_grams)
            : null,
        dimensions_cm: variantForm.dimensions_cm.trim() || null,
        is_active: Boolean(variantForm.is_active),
      };
      if (variantForm.tax_category_id) payload.tax_category_id = variantForm.tax_category_id;
      if (variantForm.hsn_code_override?.trim()) {
        payload.hsn_code_override = variantForm.hsn_code_override.trim();
      }
      if (variantForm.id) {
        payload.id = variantForm.id;
      } else {
        payload.product_id = detailProduct.id;
      }
      await saveVariant(payload);
      pushToast('Variant saved.', 'success');
      setVariantForm(INITIAL_VARIANT);
      await loadAll();
    } catch (err) {
      setVariantError(err.message || 'Failed to save variant.');
    } finally {
      setSavingVariant(false);
    }
  }

  async function handleAddNote(e) {
    e.preventDefault();
    if (!detailProduct || !selectedNoteId) return;
    setSavingNote(true);
    try {
      await addProductScentNote({
        productId: detailProduct.id,
        scentNoteId: selectedNoteId,
        tier: noteTier,
        sortOrder: (detailProduct.scent_notes ?? []).filter((n) => n.tier === noteTier).length + 1,
      });
      pushToast('Olfactory note added.', 'success');
      setSelectedNoteId('');
      await loadAll();
    } catch (err) {
      pushToast(err.message || 'Unable to add scent note.', 'error');
    } finally {
      setSavingNote(false);
    }
  }

  async function handleRemoveNote(scentNoteId, tier) {
    if (!detailProduct) return;
    try {
      await removeProductScentNote({ productId: detailProduct.id, scentNoteId, tier });
      pushToast('Olfactory note removed.', 'success');
      await loadAll();
    } catch (err) {
      pushToast(err.message || 'Unable to remove scent note.', 'error');
    }
  }

  function handleSelectImageFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const errMsg = validateImageFile(file);
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  }

  async function handleUploadImage(e) {
    e.preventDefault();
    if (!detailProduct || !imageFile) return;
    setUploadingImage(true);
    try {
      await uploadProductImage({
        productId: detailProduct.id,
        file: imageFile,
        altText: imageAlt || detailProduct.name,
        imageType,
        isMain: imageIsMain,
        displayOrder: (detailProduct.images?.length ?? 0) + 1,
      });
      pushToast('Image uploaded to Supabase Storage.', 'success');
      setImageFile(null);
      setImagePreviewUrl('');
      setImageAlt('');
      setImageIsMain(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadAll();
    } catch (err) {
      pushToast(err.message || 'Image upload failed.', 'error');
    } finally {
      setUploadingImage(false);
    }
  }

  const visibleProducts = products.filter(
    (p) => statusFilter === 'all' || p.status === statusFilter,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Products & Variants' }]}
        title="Product Catalogue"
        description="Manage fragrances, travel atomizers, discovery kits, duo sets, variants, and Storage imagery."
        actions={
          canCreate && (
            <Button variant="primary" onClick={openNewProduct}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Product
            </Button>
          )
        }
      />

      <SectionCard>
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void loadAll()}
          rows={visibleProducts}
          searchPlaceholder="Search by product name or SKU..."
          searchFields={['name', 'reference_sku', 'slug']}
          emptyTitle="No products in catalogue"
          emptyDescription="Add your first confirmed Vespera product to begin building variants and inventory."
          filters={
            <div className="w-44">
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </Select>
            </div>
          }
          columns={[
            {
              key: 'name',
              header: 'Product',
              render: (row) => (
                <div>
                  <p className="font-medium text-ink">{row.name}</p>
                  <p className="text-xs text-ink-muted">
                    {row.category?.name ?? 'Uncategorized'} · {row.scent_family?.name ?? 'No family'}
                  </p>
                </div>
              ),
            },
            {
              key: 'product_type',
              header: 'Type',
              render: (row) => <span className="capitalize">{row.product_type.replace(/_/g, ' ')}</span>,
            },
            {
              key: 'variants',
              header: 'Variants',
              render: (row) => <span>{row.variants?.length ?? 0}</span>,
            },
            {
              key: 'gst',
              header: 'GST / HSN',
              render: (row) => {
                const ta = Array.isArray(row.tax_assignment)
                  ? row.tax_assignment[0]
                  : row.tax_assignment;
                const tc = ta?.tax_category;
                if (!tc) return <Badge tone="warning">Unassigned</Badge>;
                return (
                  <span className="text-xs text-ink">
                    {tc.name} {tc.hsn_code ? `(${tc.hsn_code})` : ''}
                  </span>
                );
              },
            },
            {
              key: 'status',
              header: 'Status',
              render: (row) => <Badge tone={statusTone(row.status)}>{row.status}</Badge>,
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (row) => (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setDetailProductId(row.id);
                      setVariantForm(INITIAL_VARIANT);
                      setVariantError(null);
                    }}
                  >
                    Variants &amp; Media
                  </Button>
                  {canEdit && (
                    <Button variant="ghost" size="sm" onClick={() => openEditProduct(row)}>
                      Edit
                    </Button>
                  )}
                  {canDelete && row.status !== 'archived' && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setArchiveTarget(row)}
                      aria-label={`Archive ${row.name}`}
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </SectionCard>

      {/* Product Create / Edit Modal */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={productForm.id ? 'Edit Product' : 'New Product'}
        subtitle="Enter only confirmed formulation and catalogue information."
        footer={
          <>
            <Button variant="ghost" onClick={() => setProductModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="product-form" loading={savingProduct}>
              Save Product
            </Button>
          </>
        }
      >
        <form id="product-form" onSubmit={handleSaveProduct} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Product Name"
              required
              value={productForm.name}
              onChange={(e) =>
                setProductForm((prev) => ({
                  ...prev,
                  name: e.target.value,
                  slug: prev.id ? prev.slug : slugify(e.target.value),
                }))
              }
              error={productErrors.name}
            />
            <Input
              label="Slug"
              required
              value={productForm.slug}
              onChange={(e) => setProductForm((prev) => ({ ...prev, slug: e.target.value }))}
              error={productErrors.slug}
            />
            <Select
              label="Product Type"
              value={productForm.product_type}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, product_type: e.target.value }))
              }
            >
              {PRODUCT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
            <Select
              label="Status"
              value={productForm.status}
              onChange={(e) => setProductForm((prev) => ({ ...prev, status: e.target.value }))}
            >
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </Select>
            <Select
              label="Category"
              value={productForm.category_id}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, category_id: e.target.value }))
              }
            >
              <option value="">Select category…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select
              label="Fragrance Family"
              value={productForm.scent_family_id}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, scent_family_id: e.target.value }))
              }
            >
              <option value="">Select fragrance family…</option>
              {families.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
            <Input
              label="Reference SKU"
              value={productForm.reference_sku}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, reference_sku: e.target.value }))
              }
            />
            <Input
              label="Concentration"
              placeholder="e.g. Extrait de Parfum"
              value={productForm.concentration}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, concentration: e.target.value }))
              }
            />
            <Select
              label="GST Tax Category & HSN"
              value={productForm.tax_category_id}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, tax_category_id: e.target.value }))
              }
            >
              <option value="">Unassigned (blocks tax invoice until mapped)</option>
              {taxCategories.map((tc) => (
                <option key={tc.id} value={tc.id}>
                  {tc.name} {tc.hsn_code ? `· HSN ${tc.hsn_code}` : ''}
                </option>
              ))}
            </Select>
          </div>
          <Input
            label="Short Description"
            value={productForm.short_description}
            onChange={(e) =>
              setProductForm((prev) => ({ ...prev, short_description: e.target.value }))
            }
          />
          <Textarea
            label="Full Description"
            value={productForm.description}
            onChange={(e) => setProductForm((prev) => ({ ...prev, description: e.target.value }))}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Textarea
              label="Ingredients / Allergens (when supplied)"
              rows={2}
              value={productForm.ingredients_info}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, ingredients_info: e.target.value }))
              }
            />
            <Textarea
              label="Usage Information (when supplied)"
              rows={2}
              value={productForm.usage_info}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, usage_info: e.target.value }))
              }
            />
          </div>
          <Input
            label="Scent Profile Summary"
            placeholder="e.g. Smoky agarwood, saffron & Mysore sandalwood"
            value={productForm.scent_profile}
            onChange={(e) =>
              setProductForm((prev) => ({ ...prev, scent_profile: e.target.value }))
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="SEO Title"
              value={productForm.seo_title}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, seo_title: e.target.value }))
              }
            />
            <Input
              label="SEO Description"
              value={productForm.seo_description}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, seo_description: e.target.value }))
              }
            />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={Boolean(productForm.is_featured)}
              onChange={(e) =>
                setProductForm((prev) => ({ ...prev, is_featured: e.target.checked }))
              }
            />
            Feature on editorial showcase
          </label>
          <div className="rounded border border-champagne bg-ivory-secondary/50 p-3.5 space-y-2">
            <label className="block text-sm font-medium text-ink">
              Main Product Image (optional — JPEG/PNG/WebP/AVIF, max 5 MB)
            </label>
            <input
              ref={productImageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={handleSelectProductModalImage}
              className="block text-xs text-ink"
            />
            <p className="text-xs text-ink-muted">
              You can upload the main photo here, or add more gallery/bottle images anytime under{' '}
              <strong>Variants &amp; Media</strong>.
            </p>
            {productImagePreview && (
              <img
                src={productImagePreview}
                alt="Selected product preview"
                className="h-24 w-24 rounded border border-sand object-cover"
              />
            )}
          </div>
        </form>
      </Modal>

      {/* Variants & Multiple Images Modal */}
      <Modal
        open={Boolean(detailProduct)}
        onClose={() => setDetailProductId(null)}
        title={detailProduct ? `${detailProduct.name} — Variants, Notes & Media` : ''}
        maxWidth="max-w-4xl"
      >
        {detailProduct && (
          <div className="space-y-8">
            {/* Variants List + Form */}
            <div className="space-y-4">
              <h3 className="font-serif text-xl font-semibold text-ink">Sellable Variants</h3>
              {detailProduct.variants?.length ? (
                <div className="overflow-x-auto rounded border border-champagne">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-ivory-secondary text-taupe uppercase">
                      <tr>
                        <th className="px-3 py-2">SKU</th>
                        <th className="px-3 py-2">Variant</th>
                        <th className="px-3 py-2">MRP</th>
                        <th className="px-3 py-2">Selling</th>
                        <th className="px-3 py-2">Stock</th>
                        <th className="px-3 py-2">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-champagne">
                      {detailProduct.variants.map((v) => (
                        <tr key={v.id}>
                          <td className="px-3 py-2 font-mono">{v.sku}</td>
                          <td className="px-3 py-2">
                            {v.variant_name} {v.volume_ml ? `(${v.volume_ml}ml)` : ''}
                          </td>
                          <td className="px-3 py-2 tabular-nums">{formatINR(v.mrp)}</td>
                          <td className="px-3 py-2 tabular-nums">{formatINR(v.selling_price)}</td>
                          <td className="px-3 py-2 tabular-nums">
                            {getVariantAvailableStock(v)}
                          </td>
                          <td className="px-3 py-2">
                            {canEdit && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setVariantForm({
                                    id: v.id,
                                    sku: v.sku ?? '',
                                    variant_name: v.variant_name ?? '',
                                    concentration: v.concentration ?? '',
                                    volume_ml: v.volume_ml ?? '',
                                    packaging_type: v.packaging_type ?? '',
                                    colour: v.colour ?? '',
                                    mrp: v.mrp ?? '',
                                    selling_price: v.selling_price ?? '',
                                    weight_grams: v.weight_grams ?? '',
                                    dimensions_cm: v.dimensions_cm ?? '',
                                    tax_category_id: v.tax_category_id ?? '',
                                    hsn_code_override: v.hsn_code_override ?? '',
                                    is_active: v.is_active !== false,
                                  })
                                }
                              >
                                Edit
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-ink-muted">No variants added yet.</p>
              )}

              {canEdit && (
                <form
                  onSubmit={handleSaveVariant}
                  className="rounded border border-champagne bg-ivory-secondary/50 p-4 space-y-3"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-taupe">
                    {variantForm.id ? 'Edit Variant' : 'Add Variant'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Input
                      label="SKU"
                      required
                      value={variantForm.sku}
                      onChange={(e) => setVariantForm((p) => ({ ...p, sku: e.target.value }))}
                    />
                    <Input
                      label="Variant Name"
                      required
                      placeholder="e.g. 50ml Extrait"
                      value={variantForm.variant_name}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, variant_name: e.target.value }))
                      }
                    />
                    <Input
                      label="Volume (ml)"
                      type="number"
                      value={variantForm.volume_ml}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, volume_ml: e.target.value }))
                      }
                    />
                    <Input
                      label="MRP (INR)"
                      type="number"
                      step="0.01"
                      required
                      value={variantForm.mrp}
                      onChange={(e) => setVariantForm((p) => ({ ...p, mrp: e.target.value }))}
                    />
                    <Input
                      label="Selling Price (INR)"
                      type="number"
                      step="0.01"
                      required
                      value={variantForm.selling_price}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, selling_price: e.target.value }))
                      }
                    />
                    <Input
                      label="Packaging Type"
                      value={variantForm.packaging_type}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, packaging_type: e.target.value }))
                      }
                    />
                    <Input
                      label="Concentration"
                      placeholder="e.g. 28% Extrait"
                      value={variantForm.concentration}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, concentration: e.target.value }))
                      }
                    />
                    <Input
                      label="Weight (grams)"
                      type="number"
                      step="0.01"
                      value={variantForm.weight_grams}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, weight_grams: e.target.value }))
                      }
                    />
                    <Input
                      label="Dimensions (cm)"
                      placeholder="e.g. 12x6x6"
                      value={variantForm.dimensions_cm}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, dimensions_cm: e.target.value }))
                      }
                    />
                    <Select
                      label="Variant Tax Override (Optional)"
                      value={variantForm.tax_category_id}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, tax_category_id: e.target.value }))
                      }
                    >
                      <option value="">Inherit from product</option>
                      {taxCategories.map((tc) => (
                        <option key={tc.id} value={tc.id}>
                          {tc.name} {tc.hsn_code ? `(HSN ${tc.hsn_code})` : ''}
                        </option>
                      ))}
                    </Select>
                    <Input
                      label="Variant HSN Override (Optional)"
                      placeholder="e.g. 33030090"
                      value={variantForm.hsn_code_override}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, hsn_code_override: e.target.value }))
                      }
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={Boolean(variantForm.is_active)}
                      onChange={(e) =>
                        setVariantForm((p) => ({ ...p, is_active: e.target.checked }))
                      }
                    />
                    Active variant
                  </label>
                  {variantError && (
                    <p role="alert" className="text-xs text-semantic-error">
                      {variantError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" loading={savingVariant}>
                      {variantForm.id ? 'Update Variant' : 'Add Variant'}
                    </Button>
                    {variantForm.id && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setVariantForm(INITIAL_VARIANT)}
                      >
                        Cancel Edit
                      </Button>
                    )}
                  </div>
                </form>
              )}
            </div>

            {/* Olfactory Pyramid (Top / Heart / Base Notes) */}
            <div className="space-y-4 border-t border-champagne pt-6">
              <h3 className="font-serif text-xl font-semibold text-ink">Olfactory Note Pyramid</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {['top', 'heart', 'base'].map((tier) => {
                  const tierNotes = (detailProduct.scent_notes ?? [])
                    .filter((n) => n.tier === tier)
                    .sort((a, b) => a.sort_order - b.sort_order);
                  return (
                    <div
                      key={tier}
                      className="rounded border border-champagne bg-white p-3 space-y-2"
                    >
                      <p className="text-xs font-semibold uppercase tracking-wider text-taupe">
                        {tier} Notes
                      </p>
                      {tierNotes.length === 0 ? (
                        <p className="text-xs text-ink-muted">None assigned</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {tierNotes.map((entry) => (
                            <span
                              key={`${tier}-${entry.scent_note?.id}`}
                              className="inline-flex items-center gap-1 rounded-pill border border-sand bg-ivory-secondary px-2.5 py-0.5 text-xs text-ink"
                            >
                              {entry.scent_note?.name}
                              {canEdit && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${entry.scent_note?.name}`}
                                  onClick={() => void handleRemoveNote(entry.scent_note?.id, tier)}
                                  className="text-taupe hover:text-semantic-error"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {canEdit && allNotes.length > 0 && (
                <form
                  onSubmit={handleAddNote}
                  className="flex flex-wrap items-end gap-3 rounded border border-champagne bg-ivory-secondary/50 p-3"
                >
                  <div className="w-36">
                    <Select
                      label="Tier"
                      value={noteTier}
                      onChange={(e) => setNoteTier(e.target.value)}
                    >
                      <option value="top">Top Note</option>
                      <option value="heart">Heart Note</option>
                      <option value="base">Base Note</option>
                    </Select>
                  </div>
                  <div className="flex-1 min-w-[180px]">
                    <Select
                      label="Scent Note"
                      value={selectedNoteId}
                      onChange={(e) => setSelectedNoteId(e.target.value)}
                    >
                      <option value="">Select note…</option>
                      {allNotes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button type="submit" size="sm" disabled={!selectedNoteId} loading={savingNote}>
                    Add Note
                  </Button>
                </form>
              )}
            </div>

            {/* Supabase Storage Multi-Image Manager */}
            <div className="space-y-4 border-t border-champagne pt-6">
              <h3 className="font-serif text-xl font-semibold text-ink">
                Product Images (Supabase Storage)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(detailProduct.images ?? [])
                  .slice()
                  .sort((a, b) => a.display_order - b.display_order)
                  .map((img) => (
                    <div
                      key={img.id}
                      className="rounded border border-champagne bg-white p-2 space-y-2"
                    >
                      <img
                        src={getStoragePublicUrl('product-images', img.storage_path)}
                        alt={img.alt_text || detailProduct.name}
                        className="h-28 w-full rounded object-cover bg-ivory-secondary"
                      />
                      <div className="flex items-center justify-between text-[11px]">
                        <Badge tone={img.is_main ? 'gold' : 'neutral'}>{img.image_type}</Badge>
                        <div className="flex items-center gap-1">
                          {!img.is_main && canEdit && (
                            <button
                              type="button"
                              title="Set as main image"
                              onClick={async () => {
                                try {
                                  await setMainProductImage(detailProduct.id, img.id);
                                  pushToast('Main product image updated.', 'success');
                                  await loadAll();
                                } catch (err) {
                                  pushToast(err.message || 'Unable to set main image.', 'error');
                                }
                              }}
                              className="p-1 text-taupe hover:text-gold"
                            >
                              <Star className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              title="Remove image"
                              onClick={async () => {
                                try {
                                  await deleteProductImage(img);
                                  pushToast('Image removed.', 'success');
                                  await loadAll();
                                } catch (err) {
                                  pushToast(err.message || 'Unable to remove image.', 'error');
                                }
                              }}
                              className="p-1 text-taupe hover:text-semantic-error"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>

              {canEdit && (
                <form
                  onSubmit={handleUploadImage}
                  className="rounded border border-champagne bg-ivory-secondary/50 p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-ink">
                        Image File (JPEG/PNG/WebP/AVIF, max 5 MB)
                      </label>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        onChange={handleSelectImageFile}
                        className="text-xs text-ink"
                      />
                    </div>
                    <Select
                      label="Image Role"
                      value={imageType}
                      onChange={(e) => setImageType(e.target.value)}
                    >
                      <option value="main">Main</option>
                      <option value="gallery">Gallery</option>
                      <option value="bottle">Bottle</option>
                      <option value="packaging">Packaging</option>
                      <option value="lifestyle">Lifestyle</option>
                    </Select>
                    <Input
                      label="Alt Text"
                      value={imageAlt}
                      onChange={(e) => setImageAlt(e.target.value)}
                    />
                  </div>
                  {imagePreviewUrl && (
                    <img
                      src={imagePreviewUrl}
                      alt="Upload preview"
                      className="h-24 w-24 rounded border border-sand object-cover"
                    />
                  )}
                  <label className="inline-flex items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={imageIsMain}
                      onChange={(e) => setImageIsMain(e.target.checked)}
                    />
                    Mark as main product image
                  </label>
                  <div>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!imageFile}
                      loading={uploadingImage}
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      Upload to Storage
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
        title="Archive Product"
        message={`Archive "${archiveTarget?.name}"? Historical orders referencing this product remain intact.`}
        confirmLabel="Archive"
        loading={archiving}
      />
    </div>
  );
}
