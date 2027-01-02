import type { ToolName, Annotator as ImageAnnotator, EditType } from '@labelu/image';
import type { EnumerableAttribute, TextAttribute, ILabel, Attribute } from '@labelu/interface';
import type { RefObject } from 'react';
import { createContext, useContext, useMemo } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import type { ImageAnnotatorOptions } from '../hooks/useImageAnnotator';
import { AnnotatorStoreContext, createAnnotatorStore, selectCurrentLabels } from '../store';

const FALLBACK_STORE = createAnnotatorStore();

export interface GlobalToolConfig {
  tag?: EnumerableAttribute[];
  // 文本描述
  text?: TextAttribute[];
}

export interface ToolContextType {
  engine: ImageAnnotator;

  currentTool: ToolName | undefined;

  memorizeToolLabel: RefObject<Record<ToolName, Attribute>>;

  config?: ImageAnnotatorOptions;

  tools: ToolName[];

  selectedLabel: ILabel | undefined;

  onLabelChange: (label: ILabel) => void;

  globalToolConfig: GlobalToolConfig;

  labelMapping: Record<ToolName, Record<string, ILabel>>;

  requestEdit?: (type: EditType, payload: { toolName: ToolName; label?: string; modifiedProperty?: string }) => boolean;

  preLabelMapping: Record<ToolName | 'text' | 'tag', Record<string, ILabel | TextAttribute | EnumerableAttribute>>;

  labels: ILabel[];

  attributeModalOpen?: boolean;

  setAttributeModalOpen: (open: boolean) => void;

  smartSelectEnabled?: boolean;

  smartSelectActive?: boolean;

  onToggleSmartSelect?: () => void;
}

export const ToolContext = createContext<ToolContextType>({} as ToolContextType);

/**
 * @deprecated 请优先使用 `useAnnotatorStore` / `useAnnotatorStoreShallow` 按需订阅状态
 */
export function useTool(): ToolContextType {
  const storeApi = useContext(AnnotatorStoreContext);
  const legacyContext = useContext(ToolContext);

  const state = useStore(
    storeApi ?? FALLBACK_STORE,
    useShallow((s) => ({
      engine: s.engine!,
      currentTool: s.currentTool,
      memorizeToolLabelMap: s.memorizeToolLabel,
      config: s.config,
      tools: s.tools,
      selectedLabel: s.selectedLabel,
      onLabelChange: s.selectLabel,
      globalToolConfig: s.globalToolConfig,
      labelMapping: s.labelMapping,
      requestEdit: s.requestEdit,
      preLabelMapping: s.preLabelMapping,
      labels: selectCurrentLabels(s),
      attributeModalOpen: s.attributeModalOpen,
      setAttributeModalOpen: s.setAttributeModalOpen,
      smartSelectEnabled: s.smartSelectEnabled,
      smartSelectActive: s.smartSelectActive,
      onToggleSmartSelect: s.toggleSmartSelect,
    })),
  );

  const memorizeToolLabel = useMemo(
    () => ({ current: state.memorizeToolLabelMap as Record<ToolName, Attribute> }),
    [state.memorizeToolLabelMap],
  );

  if (!storeApi) {
    if (Object.keys(legacyContext).length === 0) {
      throw new Error('useTool must be used within a ToolContext.Provider');
    }
    return legacyContext;
  }

  return {
    engine: state.engine,
    currentTool: state.currentTool,
    memorizeToolLabel,
    config: state.config,
    tools: state.tools,
    selectedLabel: state.selectedLabel,
    onLabelChange: state.onLabelChange,
    globalToolConfig: state.globalToolConfig,
    labelMapping: state.labelMapping,
    requestEdit: state.requestEdit,
    preLabelMapping: state.preLabelMapping,
    labels: state.labels,
    attributeModalOpen: state.attributeModalOpen,
    setAttributeModalOpen: state.setAttributeModalOpen,
    smartSelectEnabled: state.smartSelectEnabled,
    smartSelectActive: state.smartSelectActive,
    onToggleSmartSelect: state.onToggleSmartSelect,
  };
}
