import { useCallback, useEffect, useState } from 'react';
import { WishlistContext } from '@/hooks/storefrontContexts';
import { useAuth } from '@/hooks/useAuth';
import {
  addCustomerWishlistItem,
  fetchCustomerWishlist,
  mergeGuestWishlist,
  removeCustomerWishlistItem,
} from '@/services/storefrontService';

const STORAGE_KEY = 'vespera_wishlist_v1';

function readGuestWishlist() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => x && x.product_id) : [];
  } catch {
    return [];
  }
}

export function WishlistProvider({ children }) {
  const { user, customerProfile } = useAuth();
  const [items, setItems] = useState(() =>
    typeof window !== 'undefined' ? readGuestWishlist() : [],
  );
  const [syncing, setSyncing] = useState(false);

  // Persist guest wishlist when unauthenticated
  useEffect(() => {
    if (!user) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      } catch {
        // Ignore storage errors
      }
    }
  }, [items, user]);

  // Merge guest wishlist into Supabase upon customer login
  useEffect(() => {
    if (!user?.id || !customerProfile?.id) return;
    let active = true;
    (async () => {
      setSyncing(true);
      try {
        const guest = readGuestWishlist();
        if (guest.length > 0) {
          await mergeGuestWishlist(guest);
          window.localStorage.removeItem(STORAGE_KEY);
        }
        const remote = await fetchCustomerWishlist();
        if (active) setItems(remote);
      } catch {
        // Graceful fallback if Phase 2 SQL not yet executed
      } finally {
        if (active) setSyncing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.id, customerProfile?.id]);

  const isWishlisted = useCallback(
    (productId, variantId = null) =>
      items.some(
        (x) => x.product_id === productId && (variantId ? x.variant_id === variantId : true),
      ),
    [items],
  );

  const toggleWishlist = useCallback(
    async ({ product_id, variant_id = null }) => {
      const exists = items.some(
        (x) => x.product_id === product_id && (x.variant_id ?? null) === (variant_id ?? null),
      );
      if (exists) {
        setItems((prev) =>
          prev.filter(
            (x) =>
              !(x.product_id === product_id && (x.variant_id ?? null) === (variant_id ?? null)),
          ),
        );
        if (user && customerProfile?.id) {
          await removeCustomerWishlistItem({ productId: product_id, variantId: variant_id }).catch(
            () => {},
          );
        }
        return false;
      }

      setItems((prev) => [
        { product_id, variant_id, created_at: new Date().toISOString() },
        ...prev,
      ]);
      if (user && customerProfile?.id) {
        await addCustomerWishlistItem({
          customerId: customerProfile.id,
          productId: product_id,
          variantId: variant_id,
        }).catch(() => {});
      }
      return true;
    },
    [items, user, customerProfile?.id],
  );

  return (
    <WishlistContext.Provider
      value={{
        items,
        count: items.length,
        syncing,
        isWishlisted,
        toggleWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}
