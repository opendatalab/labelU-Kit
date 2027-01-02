import { createContext, useContext, useMemo } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import type { AllAnnotationMapping } from './annotation.context';
import { AnnotatorStoreContext, createAnnotatorStore } from '../store';

const FALLBACK_STORE = createAnnotatorStore();

export interface HistoryContextType {
  redo: () => void;
  undo: () => void;
  pastRef: React.RefObject<AllAnnotationMapping[]>;
  futureRef: React.RefObject<AllAnnotationMapping[]>;
  canUndo?: boolean;
  canRedo?: boolean;
}

export const HistoryContext = createContext<HistoryContextType>({} as HistoryContextType);

/**
 * @deprecated 请优先使用 `useAnnotatorStore` / `useAnnotatorStoreShallow` 按需订阅状态
 */
export function useHistoryCtx(): HistoryContextType {
  const storeApi = useContext(AnnotatorStoreContext);
  const legacyContext = useContext(HistoryContext);

  const { redo, undo, past, future, canUndo, canRedo } = useStore(
    storeApi ?? FALLBACK_STORE,
    useShallow((s) => ({
      redo: s.redo,
      undo: s.undo,
      past: s.past,
      future: s.future,
      canUndo: s.canUndo,
      canRedo: s.canRedo,
    })),
  );

  const pastRef = useMemo(() => ({ current: past }), [past]);
  const futureRef = useMemo(() => ({ current: future }), [future]);

  if (!storeApi) {
    if (Object.keys(legacyContext).length === 0) {
      throw new Error('useHistoryCtx must be used within a HistoryContext.Provider');
    }
    return legacyContext;
  }

  return {
    redo,
    undo,
    pastRef,
    futureRef,
    canUndo,
    canRedo,
  };
}
