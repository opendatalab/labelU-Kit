import React, { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import type { AnnotatorStoreApi } from './createAnnotatorStore';
import type { AnnotatorStore } from './types';

export const AnnotatorStoreContext = createContext<AnnotatorStoreApi | null>(null);

export interface AnnotatorStoreProviderProps {
  store: AnnotatorStoreApi;
  children: React.ReactNode;
}

export function AnnotatorStoreProvider({ store, children }: AnnotatorStoreProviderProps) {
  return <AnnotatorStoreContext.Provider value={store}>{children}</AnnotatorStoreContext.Provider>;
}

export function useAnnotatorStoreApi(): AnnotatorStoreApi {
  const store = useContext(AnnotatorStoreContext);

  if (!store) {
    throw new Error('useAnnotatorStore must be used within an AnnotatorStoreProvider');
  }

  return store;
}

export function useAnnotatorStore<T>(selector: (state: AnnotatorStore) => T): T {
  const store = useAnnotatorStoreApi();
  return useStore(store, selector);
}

export function useAnnotatorStoreShallow<T>(selector: (state: AnnotatorStore) => T): T {
  const store = useAnnotatorStoreApi();
  return useStore(store, useShallow(selector));
}
