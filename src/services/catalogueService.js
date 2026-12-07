import {
  requireSupabase,
  uploadStorageObject,
  removeStorageObject,
  getStoragePublicUrl,
} from '@/lib/supabase';
import { validateImageFile } from '@/utils/validation';

export async function logAdminAction(action, resourceType, resourceId = null, metadata = {}) {
  const client = requireSupabase();
  await client.rpc('record_activity_log', {
    p_action: action,
    p_resource_type: resourceType,
    p_resource_id: resourceId ? String(resourceId) : null,
    p_metadata: metadata,
  });
}

// ============================================================================
// CATEGORIES, SCENT FAMILIES & NOTES
// ============================================================================
export async function listCategories() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('product_categories')
    .select('*')
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function upsertCategory(payload) {
  const client = requireSupabase();
  if (payload.id) {
    const { data, error } = await client
      .from('product_categories')
      .update(payload)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    await logAdminAction('category_updated', 'product_category', data.id, { name: data.name });
    return data;
  }
  const { data, error } = await client.from('product_categories').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('category_created', 'product_category', data.id, { name: data.name });
  return data;
}

export async function listScentFamilies() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('scent_families')
    .select('*')
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function upsertScentFamily(payload) {
  const client = requireSupabase();
  if (payload.id) {
    const { data, error } = await client
      .from('scent_families')
      .update(payload)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    await logAdminAction('scent_family_updated', 'scent_family', data.id, { name: data.name });
    return data;
  }
  const { data, error } = await client.from('scent_families').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('scent_family_created', 'scent_family', data.id, { name: data.name });
  return data;
}

export async function listScentNotes() {
  const client = requireSupabase();
  const { data, error } = await client.from('scent_notes').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function createScentNote(payload) {
  const client = requireSupabase();
  const { data, error } = await client.from('scent_notes').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function addProductScentNote({ productId, scentNoteId, tier, sortOrder = 0 }) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('product_scent_notes')
    .upsert(
      { product_id: productId, scent_note_id: scentNoteId, tier, sort_order: sortOrder },
      { onConflict: 'product_id,scent_note_id,tier' },
    )
    .select('tier, sort_order, scent_note:scent_notes(id, name, note_group)')
    .single();
  if (error) throw error;
  await logAdminAction('product_note_added', 'product', productId, { scentNoteId, tier });
  return data;
}

export async function removeProductScentNote({ productId, scentNoteId, tier }) {
  const client = requireSupabase();
  const { error } = await client
    .from('product_scent_notes')
    .delete()
    .eq('product_id', productId)
    .eq('scent_note_id', scentNoteId)
    .eq('tier', tier);
  if (error) throw error;
  await logAdminAction('product_note_removed', 'product', productId, { scentNoteId, tier });
}

// ============================================================================
// PRODUCTS, VARIANTS & MULTI-IMAGE STORAGE
// ============================================================================
export async function listProducts() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('products')
    .select(
      `
      *,
      category:product_categories(id, name),
      scent_family:scent_families(id, name),
      variants:product_variants(
        *,
        inventory(current_stock, reserved_stock, available_stock, low_stock_threshold)
      ),
      scent_notes:product_scent_notes(
        tier,
        sort_order,
        scent_note:scent_notes(id, name, slug, note_group)
      ),
      tax_assignment:product_tax_assignments(
        tax_category_id,
        tax_category:tax_categories(id, name, hsn_code)
      ),
      images:product_images(*)
    `,
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function saveProduct(payload) {
  const client = requireSupabase();
  if (payload.id) {
    const { data, error } = await client
      .from('products')
      .update(payload)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    await logAdminAction('product_updated', 'product', data.id, {
      name: data.name,
      status: data.status,
    });
    return data;
  }
  const { data, error } = await client.from('products').insert(payload).select().single();
  if (error) throw error;
  await logAdminAction('product_created', 'product', data.id, { name: data.name });
  return data;
}

export async function saveProductTaxAssignment({ productId, taxCategoryId }) {
  const client = requireSupabase();
  if (!taxCategoryId) {
    const { error } = await client
      .from('product_tax_assignments')
      .delete()
      .eq('product_id', productId);
    if (error) throw error;
    await logAdminAction('product_tax_unassigned', 'product', productId, {});
    return null;
  }
  const { data, error } = await client
    .from('product_tax_assignments')
    .upsert(
      { product_id: productId, tax_category_id: taxCategoryId },
      { onConflict: 'product_id' },
    )
    .select('*, tax_category:tax_categories(id, name, hsn_code)')
    .single();
  if (error) throw error;
  await logAdminAction('product_tax_assigned', 'product', productId, {
    taxCategoryId,
    taxCategoryName: data?.tax_category?.name,
    hsnCode: data?.tax_category?.hsn_code,
  });
  return data;
}

export async function archiveProduct(productId) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('products')
    .update({ status: 'archived' })
    .eq('id', productId)
    .select()
    .single();
  if (error) throw error;
  await logAdminAction('product_archived', 'product', productId, { name: data.name });
  return data;
}

export async function saveVariant(payload) {
  const client = requireSupabase();
  if (payload.id) {
    const { data, error } = await client
      .from('product_variants')
      .update(payload)
      .eq('id', payload.id)
      .select()
      .single();
    if (error) throw error;
    await logAdminAction('variant_updated', 'product_variant', data.id, {
      sku: data.sku,
      mrp: data.mrp,
      selling_price: data.selling_price,
    });
    return data;
  }

  const { data, error } = await client.from('product_variants').insert(payload).select().single();
  if (error) throw error;
  // Ensure inventory row exists
  await client
    .from('inventory')
    .upsert({ variant_id: data.id, current_stock: 0, reserved_stock: 0 }, { onConflict: 'variant_id' });
  await logAdminAction('variant_created', 'product_variant', data.id, { sku: data.sku });
  return data;
}

export async function uploadProductImage({
  productId,
  variantId = null,
  file,
  altText = '',
  imageType = 'gallery',
  isMain = false,
  displayOrder = 0,
}) {
  const errMsg = validateImageFile(file);
  if (errMsg) throw new Error(errMsg);

  const client = requireSupabase();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `products/${productId}/${Date.now()}-${safeName}`;

  await uploadStorageObject('product-images', storagePath, file);

  try {
    if (isMain) {
      await client.from('product_images').update({ is_main: false }).eq('product_id', productId);
    }

    const { data, error } = await client
      .from('product_images')
      .insert({
        product_id: productId,
        variant_id: variantId || null,
        storage_path: storagePath,
        alt_text: altText,
        image_type: imageType,
        is_main: isMain,
        display_order: displayOrder,
      })
      .select()
      .single();

    if (error) throw error;
    await logAdminAction('product_image_uploaded', 'product_image', data.id, {
      productId,
      storagePath,
    });
    return { ...data, publicUrl: getStoragePublicUrl('product-images', data.storage_path) };
  } catch (dbErr) {
    // Cleanup orphaned uploaded file on DB failure
    await removeStorageObject('product-images', storagePath).catch(() => {});
    throw dbErr;
  }
}

export async function setMainProductImage(productId, imageId) {
  const client = requireSupabase();
  await client.from('product_images').update({ is_main: false }).eq('product_id', productId);
  const { error } = await client
    .from('product_images')
    .update({ is_main: true })
    .eq('id', imageId);
  if (error) throw error;
}

export async function updateProductImageOrder(imageId, displayOrder) {
  const client = requireSupabase();
  const { error } = await client
    .from('product_images')
    .update({ display_order: displayOrder })
    .eq('id', imageId);
  if (error) throw error;
}

export async function deleteProductImage(image) {
  const client = requireSupabase();
  const { error } = await client.from('product_images').delete().eq('id', image.id);
  if (error) throw error;
  await removeStorageObject('product-images', image.storage_path).catch(() => {});
  await logAdminAction('product_image_deleted', 'product_image', image.id, {
    storagePath: image.storage_path,
  });
}
