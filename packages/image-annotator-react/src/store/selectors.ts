import { TOOL_NAMES } from '@labelu/image';
import type { ToolName } from '@labelu/image';
import type { ILabel } from '@labelu/interface';

import type { AllAnnotationMapping, AnnotationDataInUI, GlobalAnnotation } from '../context/annotation.context';
import type { AnnotatorStoreState } from './types';

const EMPTY_LABELS: ILabel[] = [];

export function getSortedImageAnnotations(annotationsWithGlobal: AllAnnotationMapping): AnnotationDataInUI[] {
  const result = Object.values(annotationsWithGlobal).filter((item) =>
    TOOL_NAMES.includes(item.tool as ToolName),
  ) as AnnotationDataInUI[];

  result.sort((a, b) => a.order - b.order);

  return result;
}

export function getGlobalAnnotations(annotationsWithGlobal: AllAnnotationMapping): GlobalAnnotation[] {
  return Object.values(annotationsWithGlobal).filter((item) =>
    ['text', 'tag'].includes((item as GlobalAnnotation).type),
  ) as GlobalAnnotation[];
}

export function selectSelectedAnnotation(state: AnnotatorStoreState): AnnotationDataInUI | undefined {
  if (!state.selectedAnnotationId) {
    return undefined;
  }

  const found = state.annotationsWithGlobal[state.selectedAnnotationId];
  if (found && TOOL_NAMES.includes(found.tool as ToolName)) {
    return found as AnnotationDataInUI;
  }

  return state.selectedAnnotationFallback;
}

export function selectCurrentLabels(state: AnnotatorStoreState): ILabel[] {
  if (!state.currentTool) {
    return EMPTY_LABELS;
  }

  return (state.config?.[state.currentTool]?.labels as ILabel[] | undefined) ?? EMPTY_LABELS;
}
