import type { ToolName, AnnotationData } from '@labelu/image';
import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import type { GlobalAnnotationPayload } from './annotation.context';
import { AnnotatorStoreContext, createAnnotatorStore } from '../store';

const FALLBACK_STORE = createAnnotatorStore();

export interface ImageSample {
  id: string | number;
  name?: string;
  url: string;
  meta?: {
    width: number;
    height: number;
    rotate: number;
  };
  data: Partial<GlobalAnnotationPayload> & Partial<Record<ToolName, AnnotationData[]>>;
}

export interface SampleContextType {
  currentSample: ImageSample | undefined;

  samples: ImageSample[];

  onSampleSelect: (sample: ImageSample) => void;
}

export const SampleContext = createContext<SampleContextType>({} as SampleContextType);

/**
 * @deprecated 请优先使用 `useAnnotatorStore` / `useAnnotatorStoreShallow` 按需订阅状态
 */
export function useSample(): SampleContextType {
  const storeApi = useContext(AnnotatorStoreContext);
  const legacyContext = useContext(SampleContext);

  const fromStore = useStore(
    storeApi ?? FALLBACK_STORE,
    useShallow((s) => ({
      currentSample: s.currentSample,
      samples: s.samples,
      onSampleSelect: s.selectSample,
    })),
  );

  if (!storeApi) {
    if (Object.keys(legacyContext).length === 0) {
      throw new Error('useSample must be used within a AnnotatorProvider');
    }
    return legacyContext;
  }

  return fromStore;
}
