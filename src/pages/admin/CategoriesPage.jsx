import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import {
  listCategories,
  listScentFamilies,
  upsertCategory,
  upsertScentFamily,
} from '@/services/catalogueService';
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

export function CategoriesPage() {
  const { can } = useAuth();
  const { pushToast } = useToast();
  const canEdit = can('categories', 'edit');

  const [categories, setCategories] = useState([]);
  const [families, setFamilies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [catModal, setCatModal] = useState(false);
  const [catForm, setCatForm] = useState({
    id: null,
    name: '',
    slug: '',
    parent_id: '',
    display_order: 0,
    description: '',
    is_archived: false,
  });

  const [famModal, setFamModal] = useState(false);
  const [famForm, setFamForm] = useState({
    id: null,
    name: '',
    slug: '',
    display_order: 0,
    description: '',
    is_archived: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cats, fams] = await Promise.all([listCategories(), listScentFamilies()]);
      setCategories(cats);
      setFamilies(fams);
    } catch (err) {
      setError(err.message || 'Unable to load categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveCategory(e) {
    e.preventDefault();
    const errMsg = validateRequired(catForm.name, 'Category name');
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    try {
      const payload = {
        ...catForm,
        slug: catForm.slug.trim() || slugify(catForm.name),
        parent_id: catForm.parent_id || null,
        display_order: Number(catForm.display_order || 0),
      };
      if (!payload.id) delete payload.id;
      await upsertCategory(payload);
      pushToast('Category saved.', 'success');
      setCatModal(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save category.', 'error');
    }
  }

  async function handleSaveFamily(e) {
    e.preventDefault();
    const errMsg = validateRequired(famForm.name, 'Fragrance family name');
    if (errMsg) {
      pushToast(errMsg, 'error');
      return;
    }
    try {
      const payload = {
        ...famForm,
        slug: famForm.slug.trim() || slugify(famForm.name),
        display_order: Number(famForm.display_order || 0),
      };
      if (!payload.id) delete payload.id;
      await upsertScentFamily(payload);
      pushToast('Fragrance family saved.', 'success');
      setFamModal(false);
      await load();
    } catch (err) {
      pushToast(err.message || 'Failed to save fragrance family.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Categories & Scents' }]}
        title="Categories & Fragrance Families"
        description="Product categories remain strictly separate from fragrance families."
      />

      <SectionCard
        title="Product Categories"
        subtitle="Supports parent-child hierarchy with database-enforced circular protection."
        actions={
          canEdit && (
            <Button
              size="sm"
              onClick={() => {
                setCatForm({
                  id: null,
                  name: '',
                  slug: '',
                  parent_id: '',
                  display_order: 0,
                  description: '',
                  is_archived: false,
                });
                setCatModal(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Category
            </Button>
          )
        }
      >
        <DataTable
          loading={loading}
          error={error}
          onRetry={() => void load()}
          rows={categories}
          searchFields={['name', 'slug']}
          emptyTitle="No categories configured"
          emptyDescription="Create product categories such as Fragrances, Travel Atomizers, Discovery Sets, Duo Sets, or Gift Packaging."
          columns={[
            { key: 'name', header: 'Name' },
            { key: 'slug', header: 'Slug' },
            {
              key: 'parent',
              header: 'Parent',
              render: (r) => categories.find((c) => c.id === r.parent_id)?.name ?? 'Root',
            },
            { key: 'display_order', header: 'Order' },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <Badge tone={r.is_archived ? 'error' : 'success'}>
                  {r.is_archived ? 'Archived' : 'Active'}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (r) =>
                canEdit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setCatForm({
                        id: r.id,
                        name: r.name,
                        slug: r.slug,
                        parent_id: r.parent_id ?? '',
                        display_order: r.display_order,
                        description: r.description ?? '',
                        is_archived: r.is_archived,
                      });
                      setCatModal(true);
                    }}
                  >
                    Edit
                  </Button>
                ),
            },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="Fragrance Families"
        subtitle="Olfactory classifications (e.g., Woody & Oud, Fresh & Citrus, Amber & Spicy, Floral & Musky)."
        actions={
          canEdit && (
            <Button
              size="sm"
              onClick={() => {
                setFamForm({
                  id: null,
                  name: '',
                  slug: '',
                  display_order: 0,
                  description: '',
                  is_archived: false,
                });
                setFamModal(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Family
            </Button>
          )
        }
      >
        <DataTable
          loading={loading}
          error={error}
          rows={families}
          searchFields={['name', 'slug']}
          emptyTitle="No fragrance families configured"
          emptyDescription="Add olfactory families separately from product categories."
          columns={[
            { key: 'name', header: 'Family Name' },
            { key: 'slug', header: 'Slug' },
            { key: 'display_order', header: 'Order' },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <Badge tone={r.is_archived ? 'error' : 'success'}>
                  {r.is_archived ? 'Archived' : 'Active'}
                </Badge>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (r) =>
                canEdit && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFamForm({
                        id: r.id,
                        name: r.name,
                        slug: r.slug,
                        display_order: r.display_order,
                        description: r.description ?? '',
                        is_archived: r.is_archived,
                      });
                      setFamModal(true);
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
        open={catModal}
        onClose={() => setCatModal(false)}
        title={catForm.id ? 'Edit Category' : 'New Category'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCatModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="cat-form">
              Save
            </Button>
          </>
        }
      >
        <form id="cat-form" onSubmit={handleSaveCategory} className="space-y-4">
          <Input
            label="Category Name"
            required
            value={catForm.name}
            onChange={(e) =>
              setCatForm((p) => ({
                ...p,
                name: e.target.value,
                slug: p.id ? p.slug : slugify(e.target.value),
              }))
            }
          />
          <Input
            label="Slug"
            required
            value={catForm.slug}
            onChange={(e) => setCatForm((p) => ({ ...p, slug: e.target.value }))}
          />
          <Select
            label="Parent Category"
            value={catForm.parent_id}
            onChange={(e) => setCatForm((p) => ({ ...p, parent_id: e.target.value }))}
          >
            <option value="">None (Top-level)</option>
            {categories
              .filter((c) => c.id !== catForm.id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
          <Input
            label="Display Order"
            type="number"
            value={catForm.display_order}
            onChange={(e) => setCatForm((p) => ({ ...p, display_order: e.target.value }))}
          />
          <Textarea
            label="Description"
            value={catForm.description}
            onChange={(e) => setCatForm((p) => ({ ...p, description: e.target.value }))}
          />
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={catForm.is_archived}
              onChange={(e) => setCatForm((p) => ({ ...p, is_archived: e.target.checked }))}
            />
            Archive category
          </label>
        </form>
      </Modal>

      <Modal
        open={famModal}
        onClose={() => setFamModal(false)}
        title="Fragrance Family"
        footer={
          <>
            <Button variant="ghost" onClick={() => setFamModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="fam-form">
              Save
            </Button>
          </>
        }
      >
        <form id="fam-form" onSubmit={handleSaveFamily} className="space-y-4">
          <Input
            label="Family Name"
            required
            value={famForm.name}
            onChange={(e) =>
              setFamForm((p) => ({
                ...p,
                name: e.target.value,
                slug: p.id ? p.slug : slugify(e.target.value),
              }))
            }
          />
          <Input
            label="Slug"
            required
            value={famForm.slug}
            onChange={(e) => setFamForm((p) => ({ ...p, slug: e.target.value }))}
          />
          <Input
            label="Display Order"
            type="number"
            value={famForm.display_order}
            onChange={(e) => setFamForm((p) => ({ ...p, display_order: e.target.value }))}
          />
          <Textarea
            label="Description"
            value={famForm.description}
            onChange={(e) => setFamForm((p) => ({ ...p, description: e.target.value }))}
          />
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={famForm.is_archived}
              onChange={(e) => setFamForm((p) => ({ ...p, is_archived: e.target.checked }))}
            />
            Archive family
          </label>
        </form>
      </Modal>
    </div>
  );
}
