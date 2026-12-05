import { useContext } from 'react';
import { StoreConfigContext } from './storefrontContexts';

export function useStoreConfig() {
  const ctx = useContext(StoreConfigContext);
  if (!ctx) throw new Error('useStoreConfig must be used inside StoreConfigProvider');
  return ctx;
}
