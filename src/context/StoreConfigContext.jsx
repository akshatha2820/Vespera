import { useCallback, useEffect, useState } from 'react';
import { StoreConfigContext } from '@/hooks/storefrontContexts';
import { fetchPublicStoreConfig } from '@/services/storefrontService';

export function StoreConfigProvider({ children }) {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadConfig = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPublicStoreConfig({ forceRefresh });
      setConfig(data);
    } catch (err) {
      setError(err.message || 'Unable to load store configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig(false);
  }, [loadConfig]);

  return (
    <StoreConfigContext.Provider
      value={{
        config,
        brand: config?.brand ?? { brand_name: 'Vespera' },
        store: config?.store ?? { store_name: 'Vespera', currency: 'INR' },
        taxConfigured: Boolean(config?.tax_configured),
        gstRegistrationMode: config?.gst_registration_mode ?? 'unregistered',
        paymentOptions: config?.payment_options ?? {
          online_payments_enabled: false,
          gateway_mode: 'test',
          enabled_methods: { upi: true, card: true, netbanking: true, wallet: true },
        },
        shippingRules: config?.shipping_rules ?? [],
        banners: config?.banners ?? [],
        contentSections: config?.content_sections ?? [],
        categories: config?.categories ?? [],
        scentFamilies: config?.scent_families ?? [],
        indianStates: config?.indian_states ?? [],
        sqlReady: Boolean(config?.sqlReady),
        loading,
        error,
        refreshConfig: () => loadConfig(true),
      }}
    >
      {children}
    </StoreConfigContext.Provider>
  );
}
