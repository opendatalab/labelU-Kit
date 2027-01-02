import type { AnnotationData, ToolName } from '@labelu/image';
import type {
  TextAnnotationEntity,
  TagAnnotationEntity,
  TextAnnotationType,
  TagAnnotationType,
} from '@labelu/interface';
import { createContext, useContext, useMemo } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import {
  AnnotatorStoreContext,
  createAnnotatorStore,
  getSortedImageAnnotations,
  selectSelectedAnnotation,
} from '../store';

const FALLBACK_STORE = createAnnotatorStore();

export type GlobalAnnotation = TextAnnotationEntity | TagAnnotationEntity;

export type GlobalAnnotationPayload = Record<TextAnnotationType | TagAnnotationType, GlobalAnnotation[]>;

export type AnnotationDataInUI = AnnotationData & {
  tool: ToolName;
};

export type AllAnnotationType = TextAnnotationType | TagAnnotationType | ToolName;

export type AnnotationWithTool = (GlobalAnnotation | AnnotationData) & { tool: AllAnnotationType };

export type AllAnnotationMapping = Record<
  string,
  (GlobalAnnotation | AnnotationData) & {
    tool: TextAnnotationType | TagAnnotationType | ToolName;
  }
>;

export interface AnnotationContextType {
  annotationsWithGlobal: AllAnnotationMapping;

  sortedImageAnnotations: AnnotationDataInUI[];

  selectedAnnotation: AnnotationDataInUI | undefined;

  preAnnotationsWithGlobal?: Partial<Record<AllAnnotationType, AnnotationData[] | GlobalAnnotation[]>>;

  allAnnotationsMapping: AllAnnotationMapping;

  onAnnotationRemove: (annotation: AnnotationDataInUI) => void;

  onAnnotationsChange: (annotations: AnnotationWithTool[]) => void;

  onAnnotationChange: (annotation: AnnotationWithTool, skipHistory?: boolean) => void;

  onAnnotationsRemove: (annotations: AnnotationDataInUI[]) => void;

  onAnnotationClear: () => void;

  disabled?: boolean;

  orderVisible: boolean;

  onOrderVisibleChange: (visible: boolean) => void;
}

export const AnnotationContext = createContext<AnnotationContextType>({} as AnnotationContextType);

/**
 * @deprecated 请优先使用 `useAnnotatorStore` / `useAnnotatorStoreShallow` 按需订阅状态
 */
export function useAnnotationCtx(): AnnotationContextType {
  const storeApi = useContext(AnnotatorStoreContext);
  const legacyContext = useContext(AnnotationContext);

  const state = useStore(
    storeApi ?? FALLBACK_STORE,
    useShallow((s) => ({
      annotationsWithGlobal: s.annotationsWithGlobal,
      selectedAnnotation: selectSelectedAnnotation(s),
      preAnnotationsWithGlobal: s.preAnnotations,
      allAnnotationsMapping: s.allAnnotationsMapping,
      onAnnotationRemove: s.removeAnnotation,
      onAnnotationsChange: s.upsertAnnotations,
      onAnnotationChange: s.upsertAnnotation,
      onAnnotationsRemove: s.removeAnnotations,
      onAnnotationClear: s.clearAnnotations,
      disabled: s.disabled,
      orderVisible: s.orderVisible,
      onOrderVisibleChange: s.setOrderVisible,
    })),
  );

  const sortedImageAnnotations = useMemo(
    () => getSortedImageAnnotations(state.annotationsWithGlobal),
    [state.annotationsWithGlobal],
  );

  if (!storeApi) {
    if (Object.keys(legacyContext).length === 0) {
      throw new Error('useAnnotationCtx must be used within a AnnotationContext.Provider');
    }
    return legacyContext;
  }

  return {
    ...state,
    sortedImageAnnotations,
  };
}
