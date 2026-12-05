import { useCallback, useEffect, useMemo, useState } from 'react';
import { CartContext } from '@/hooks/storefrontContexts';

const STORAGE_KEY = 'vespera_cart_v1';

function readStoredCart() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && item.variant_id && Number(item.quantity) > 0)
      : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(() =>
    typeof window !== 'undefined' ? readStoredCart() : [],
  );
  const [couponCode, setCouponCode] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [items]);

  const totalCount = useMemo(
    () => items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    [items],
  );

  const addItem = useCallback((item, quantity = 1, { openDrawer = true } = {}) => {
    const qty = Math.max(1, Math.min(20, Number(quantity) || 1));
    setItems((prev) => {
      const idx = prev.findIndex((x) => x.variant_id === item.variant_id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...item, quantity: Math.min(20, next[idx].quantity + qty) };
        return next;
      }
      return [...prev, { ...item, quantity: qty }];
    });
    setAnnouncement(`${item.product_name || 'Item'} added to bag.`);
    if (openDrawer) setDrawerOpen(true);
  }, []);

  const updateQuantity = useCallback((variantId, quantity) => {
    const qty = Number(quantity);
    setItems((prev) => {
      if (!Number.isFinite(qty) || qty <= 0) {
        return prev.filter((x) => x.variant_id !== variantId);
      }
      return prev.map((x) =>
        x.variant_id === variantId ? { ...x, quantity: Math.min(20, Math.floor(qty)) } : x,
      );
    });
  }, []);

  const removeItem = useCallback((variantId) => {
    setItems((prev) => prev.filter((x) => x.variant_id !== variantId));
    setAnnouncement('Item removed from bag.');
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setCouponCode('');
    setAnnouncement('Shopping bag cleared.');
  }, []);

  return (
    <CartContext.Provider
      value={{
        items,
        totalCount,
        couponCode,
        setCouponCode,
        drawerOpen,
        setDrawerOpen,
        announcement,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
