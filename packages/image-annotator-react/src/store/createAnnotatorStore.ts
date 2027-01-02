import { createStore } from 'zustand/vanilla';
import { TOOL_NAMES } from '@labelu/image';
import type { AnnotationData, AnnotationToolData, ToolName } from '@labelu/image';
import type { Attribute, EnumerableAttribute, ILabel, TextAttribute } from '@labelu/interface';

import type { AllAnnotationMapping, AllAnnotationType, AnnotationDataInUI } from '../context/annotation.context';
import type { ImageSample } from '../context/sample.context';
import type { GlobalToolConfig } from '../context/tool.context';
import type { ImageAnnotatorOptions } from '../hooks/useImageAnnotator';
import type {
  AnnotatorStore,
  AnnotatorStoreState,
  PreAnnotationLabels,
  PreAnnotations,
  SyncPropsPayload,
} from './types';

function omitKeys<T extends Record<string, any>>(obj: T, keys: string[]): T {
  const result = { ...obj };
  for (const key of keys) {
    delete result[key];
  }
  return result;
}

export function addToolNameToAnnotationData(
  annotationData: Partial<Record<ToolName, AnnotationData[]>>,
): AnnotationDataInUI[] {
  const result: AnnotationDataInUI[] = [];

  for (const key of Object.keys(annotationData)) {
    const toolName = key as ToolName;
    const list = annotationData[toolName];
    if (!list) {
      continue;
    }

    for (const item of list) {
      result.push({
        ...item,
        tool: toolName,
      });
    }
  }

  return result;
}

export function computeTools(config?: ImageAnnotatorOptions & Partial<GlobalToolConfig>): ToolName[] {
  const result: ToolName[] = [];
  for (const tool of TOOL_NAMES) {
    if (config?.[tool]) {
      result.push(tool);
    }
  }
  return result;
}

export function computeLabelMapping(
  config?: ImageAnnotatorOptions & Partial<GlobalToolConfig>,
): Record<ToolName, Record<string, ILabel>> {
  const mapping = {} as Record<ToolName, Record<string, ILabel>>;

  for (const key of TOOL_NAMES) {
    const labels: ILabel[] = (config?.[key]?.labels as ILabel[] | undefined) ?? [];
    const inner: Record<string, ILabel> = {};
    for (const item of labels) {
      inner[item.value] = item;
    }
    mapping[key] = inner;
  }

  return mapping;
}

export function computePreLabelMapping(
  preAnnotationLabels?: PreAnnotationLabels,
): Record<ToolName | 'text' | 'tag', Record<string, ILabel | TextAttribute | EnumerableAttribute>> {
  const mapping = {} as Record<ToolName | 'text' | 'tag', Record<string, ILabel | TextAttribute | EnumerableAttribute>>;

  for (const key of [...TOOL_NAMES, 'tag' as const, 'text' as const]) {
    const labels = (preAnnotationLabels?.[key] as (ILabel | TextAttribute | EnumerableAttribute)[] | undefined) ?? [];
    const inner: Record<string, ILabel | TextAttribute | EnumerableAttribute> = {};
    for (const item of labels) {
      inner[item.value] = item;
    }
    mapping[key] = inner;
  }

  return mapping;
}

export function isPreAnnotationEmpty(preAnnotations?: PreAnnotations): boolean {
  if (typeof preAnnotations === 'undefined') {
    return true;
  }
  return Object.values(preAnnotations).every((item) => !item || item.length === 0);
}

export function buildAnnotationsMapping(sample?: ImageSample, preAnnotations?: PreAnnotations): AllAnnotationMapping {
  const mapping: AllAnnotationMapping = {};
  const data = sample?.data ?? {};
  const preData = preAnnotations ?? {};

  if (!isPreAnnotationEmpty(preAnnotations)) {
    for (const key of Object.keys(preData)) {
      const list = preData[key as AllAnnotationType];
      if (!list) {
        continue;
      }
      for (const item of list) {
        mapping[item.id] = {
          ...item,
          tool: key as AllAnnotationType,
        };
      }
    }
  }

  for (const key of Object.keys(data)) {
    const list = data[key as AllAnnotationType];
    if (!list) {
      continue;
    }
    for (const item of list) {
      mapping[item.id] = {
        ...item,
        tool: key as AllAnnotationType,
      };
    }
  }

  return mapping;
}

function areValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }

  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }

  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (!areValuesEqual(a[i], b[i])) {
        return false;
      }
    }
    return true;
  }

  if (Array.isArray(b)) {
    return false;
  }

  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);

  let definedCountA = 0;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    const valA = objA[key];
    if (valA === undefined) {
      continue;
    }
    definedCountA += 1;
    if (!areValuesEqual(valA, objB[key])) {
      return false;
    }
  }

  let definedCountB = 0;
  for (let i = 0; i < keysB.length; i++) {
    if (objB[keysB[i]] !== undefined) {
      definedCountB += 1;
    }
  }

  return definedCountA === definedCountB;
}

function isAnnotationItemEqual(a: any, b: any): boolean {
  if (a === b) {
    return true;
  }

  if (!a || !b) {
    return false;
  }

  // 快速短路常见高频标量字段，避免不必要的 Object.keys 遍历与 JSON.stringify 分配
  if (
    a.id !== b.id ||
    a.tool !== b.tool ||
    a.order !== b.order ||
    a.label !== b.label ||
    a.visible !== b.visible ||
    a.valid !== b.valid ||
    a.x !== b.x ||
    a.y !== b.y ||
    a.width !== b.width ||
    a.height !== b.height ||
    a.type !== b.type ||
    a.sourceId !== b.sourceId ||
    a.targetId !== b.targetId ||
    a.direction !== b.direction
  ) {
    return false;
  }

  return areValuesEqual(a, b);
}

function areAnnotationMappingsEqual(a: AllAnnotationMapping, b: AllAnnotationMapping): boolean {
  if (a === b) {
    return true;
  }

  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);

  if (aKeys.length !== bKeys.length) {
    return false;
  }

  for (let i = 0; i < aKeys.length; i++) {
    const key = aKeys[i];
    if (!(key in b)) {
      return false;
    }
    if (!isAnnotationItemEqual(a[key], b[key])) {
      return false;
    }
  }

  return true;
}

function syncEngineFromMapping(engine: AnnotatorStoreState['engine'], mapping: AllAnnotationMapping) {
  if (!engine) {
    return;
  }

  engine.clearData();
  const imageAnnotations: Partial<Record<ToolName, AnnotationDataInUI[]>> = {};

  for (const item of Object.values(mapping)) {
    if (TOOL_NAMES.includes(item.tool as ToolName)) {
      const toolName = item.tool as ToolName;
      if (!imageAnnotations[toolName]) {
        imageAnnotations[toolName] = [];
      }
      imageAnnotations[toolName]!.push(item as AnnotationDataInUI);
    }
  }

  for (const key of Object.keys(imageAnnotations)) {
    engine.loadData(key as ToolName, imageAnnotations[key as ToolName] as AnnotationToolData<ToolName>);
  }
}

function resolveSelectedLabel(
  config: SyncPropsPayload['config'],
  currentTool: ToolName | undefined,
  selectedLabelValue?: string,
  fallbackLabel?: ILabel,
): ILabel | undefined {
  if (!currentTool) {
    return undefined;
  }

  const labels = (config?.[currentTool]?.labels as ILabel[] | undefined) ?? [];

  if (selectedLabelValue !== undefined) {
    return labels.find((item) => item.value === selectedLabelValue);
  }

  if (fallbackLabel && labels.some((item) => item.value === fallbackLabel.value)) {
    return labels.find((item) => item.value === fallbackLabel.value);
  }

  return labels[0];
}

export function createAnnotatorStore(initial?: Partial<SyncPropsPayload>) {
  const initialSamples = initial?.samples ?? [];
  const initialSample = initial?.editingSample ?? initialSamples[0];
  const initialMapping = buildAnnotationsMapping(initialSample, initial?.preAnnotations);
  const initialTool = initial?.selectedTool;
  const initialConfig = initial?.config;

  const initialState: AnnotatorStoreState = {
    engine: null,

    samples: initialSamples,
    currentSample: initialSample,

    config: initialConfig,
    preAnnotationLabels: initial?.preAnnotationLabels,
    preAnnotations: initial?.preAnnotations,
    tools: computeTools(initialConfig),
    globalToolConfig: {
      text: initialConfig?.text,
      tag: initialConfig?.tag,
    },
    labelMapping: computeLabelMapping(initialConfig),
    preLabelMapping: computePreLabelMapping(initial?.preAnnotationLabels),
    currentTool: initialTool,
    selectedLabel: resolveSelectedLabel(initialConfig, initialTool, initial?.selectedLabel),
    memorizeToolLabel: {},
    requestEdit: initial?.requestEdit,
    onLabelChangeCallback: initial?.onLabelChange,
    disabled: Boolean(initial?.disabled),

    annotationsWithGlobal: initialMapping,
    allAnnotationsMapping: initialMapping,
    selectedAnnotationId: undefined,
    selectedAnnotationFallback: undefined,
    selectedIndex: -1,
    orderVisible: true,

    past: [],
    future: [],
    maxHistory: initial?.maxHistoryCount ?? 20,
    canUndo: false,
    canRedo: false,

    attributeModalOpen: false,
    attributePanelCollapsed: false,
    attributeModalRef: null,
    smartSelectEnabled: Boolean(initial?.smartSelectEnabled),
    smartSelectActive: false,
    suppressLabelHistory: false,
  };

  return createStore<AnnotatorStore>((set, get) => {
    const commitAnnotations = (
      updater: (prev: AllAnnotationMapping) => AllAnnotationMapping,
      skipHistory = false,
      extraPatch?: Partial<AnnotatorStoreState>,
    ) => {
      set((state) => {
        const next = updater(state.annotationsWithGlobal);

        if (skipHistory) {
          return {
            ...extraPatch,
            annotationsWithGlobal: next,
          };
        }

        if (areAnnotationMappingsEqual(state.annotationsWithGlobal, next)) {
          return extraPatch ? { ...extraPatch } : state;
        }

        const nextPast = [...state.past, state.annotationsWithGlobal].slice(-state.maxHistory);

        return {
          ...extraPatch,
          annotationsWithGlobal: next,
          past: nextPast,
          future: [],
          canUndo: nextPast.length > 0,
          canRedo: false,
        };
      });
    };

    return {
      ...initialState,

      setEngine: (engine) => set({ engine }),

      syncFromProps: (payload) => {
        set((state) => {
          const nextSamples = payload.samples;
          const nextSample = payload.editingSample ?? nextSamples[0];
          const sampleChanged =
            nextSample !== state.currentSample &&
            (nextSample?.id !== state.currentSample?.id || nextSample?.data !== state.currentSample?.data);
          const preAnnotationsChanged = payload.preAnnotations !== state.preAnnotations;
          const configChanged = payload.config !== state.config;
          const preLabelsChanged = payload.preAnnotationLabels !== state.preAnnotationLabels;

          const nextDisabled = Boolean(payload.disabled);
          const nextSmartSelectEnabled = Boolean(payload.smartSelectEnabled);
          const patch: Partial<AnnotatorStoreState> = {
            samples: nextSamples,
            requestEdit: payload.requestEdit,
            onLabelChangeCallback: payload.onLabelChange,
            disabled: nextDisabled,
            maxHistory: payload.maxHistoryCount,
            smartSelectEnabled: nextSmartSelectEnabled,
          };

          if (nextDisabled || !nextSmartSelectEnabled) {
            patch.smartSelectActive = false;
          }

          if (configChanged) {
            patch.config = payload.config;
            patch.tools = computeTools(payload.config);
            patch.globalToolConfig = {
              text: payload.config?.text,
              tag: payload.config?.tag,
            };
            patch.labelMapping = computeLabelMapping(payload.config);
          }

          if (preLabelsChanged) {
            patch.preAnnotationLabels = payload.preAnnotationLabels;
            patch.preLabelMapping = computePreLabelMapping(payload.preAnnotationLabels);
          }

          if (preAnnotationsChanged) {
            patch.preAnnotations = payload.preAnnotations;
          }

          const nextTool = payload.selectedTool !== undefined ? payload.selectedTool : state.currentTool;
          if (payload.selectedTool !== undefined && payload.selectedTool !== state.currentTool) {
            patch.currentTool = payload.selectedTool;
          }

          if (payload.selectedLabel !== undefined) {
            patch.selectedLabel = resolveSelectedLabel(payload.config, nextTool, payload.selectedLabel);
          } else if (configChanged && nextTool) {
            patch.selectedLabel = resolveSelectedLabel(payload.config, nextTool, undefined, state.selectedLabel);
          }

          if (sampleChanged || preAnnotationsChanged) {
            const nextMapping = buildAnnotationsMapping(nextSample, payload.preAnnotations);
            patch.currentSample = nextSample;
            patch.allAnnotationsMapping = nextMapping;
            patch.annotationsWithGlobal = nextMapping;
            patch.past = [];
            patch.future = [];
            patch.canUndo = false;
            patch.canRedo = false;
            if (sampleChanged) {
              patch.selectedAnnotationId = undefined;
              patch.selectedAnnotationFallback = undefined;
              patch.selectedIndex = -1;
            }
          }

          return patch;
        });
      },

      selectSample: (sample) => {
        set((state) => {
          const nextMapping = buildAnnotationsMapping(sample, state.preAnnotations);
          return {
            currentSample: sample,
            allAnnotationsMapping: nextMapping,
            annotationsWithGlobal: nextMapping,
            selectedAnnotationId: undefined,
            selectedAnnotationFallback: undefined,
            selectedIndex: -1,
            past: [],
            future: [],
            canUndo: false,
            canRedo: false,
          };
        });
      },

      setCurrentTool: (tool) => set({ currentTool: tool }),

      setSelectedLabel: (label) => set({ selectedLabel: label }),

      selectLabel: (label) => {
        const { engine, currentTool, onLabelChangeCallback } = get();
        engine?.setLabel(label.value);
        engine?.setAttributes({});
        set((state) => ({
          selectedLabel: label,
          memorizeToolLabel: currentTool
            ? {
                ...state.memorizeToolLabel,
                [currentTool]: label as Attribute,
              }
            : state.memorizeToolLabel,
        }));
        onLabelChangeCallback?.(currentTool, label);
      },

      memorizeLabelForTool: (tool, label) => {
        set((state) => ({
          memorizeToolLabel: {
            ...state.memorizeToolLabel,
            [tool]: label,
          },
        }));
      },

      upsertAnnotation: (annotation, skipHistory = false) => {
        commitAnnotations(
          (prev) => ({
            ...prev,
            [annotation.id]: annotation,
          }),
          skipHistory,
        );
      },

      upsertAnnotations: (annotations, skipHistory = false) => {
        commitAnnotations((prev) => {
          const next = { ...prev };
          for (const item of annotations) {
            next[item.id] = item;
          }
          return next;
        }, skipHistory);
      },

      syncImageAnnotationsFromEngine: (annotations, skipHistory = false) => {
        commitAnnotations((prev) => {
          const next: AllAnnotationMapping = {};
          // 保留全局标注（tag / text）
          for (const [id, item] of Object.entries(prev)) {
            if (!TOOL_NAMES.includes(item.tool as ToolName)) {
              next[id] = item;
            }
          }
          for (const item of annotations) {
            next[item.id] = item;
          }
          return next;
        }, skipHistory);
      },

      removeAnnotation: (annotation) => {
        if (!annotation?.id) {
          return;
        }
        const { selectedAnnotationId } = get();
        commitAnnotations(
          (prev) => omitKeys(prev, [annotation.id]),
          false,
          selectedAnnotationId === annotation.id
            ? { selectedAnnotationId: undefined, selectedAnnotationFallback: undefined }
            : undefined,
        );
      },

      removeAnnotations: (annotations) => {
        const ids = annotations.map((item) => item.id).filter(Boolean);
        if (ids.length === 0) {
          return;
        }
        const idSet = new Set(ids);
        const { selectedAnnotationId } = get();
        commitAnnotations(
          (prev) => omitKeys(prev, ids),
          false,
          selectedAnnotationId && idSet.has(selectedAnnotationId)
            ? { selectedAnnotationId: undefined, selectedAnnotationFallback: undefined }
            : undefined,
        );
      },

      clearAnnotations: () => {
        const { engine } = get();
        engine?.clearData();
        commitAnnotations(() => ({}), false, {
          selectedAnnotationId: undefined,
          selectedAnnotationFallback: undefined,
          selectedIndex: -1,
        });
      },

      setSelectedAnnotation: (annotation) => {
        set({
          selectedAnnotationId: annotation?.id,
          selectedAnnotationFallback: annotation,
        });
      },

      setSelectedIndex: (index) => set({ selectedIndex: index }),

      setOrderVisible: (visible) => {
        const { engine } = get();
        if (engine) {
          engine.showOrder = visible;
        }
        set({ orderVisible: visible });
      },

      undo: () => {
        const { past, future, annotationsWithGlobal, maxHistory, engine } = get();
        if (past.length === 0) {
          return;
        }

        const newPresent = past[past.length - 1];
        const newPast = past.slice(0, -1);
        const newFuture = [annotationsWithGlobal, ...future].slice(0, maxHistory);

        set({
          annotationsWithGlobal: newPresent,
          past: newPast,
          future: newFuture,
          canUndo: newPast.length > 0,
          canRedo: newFuture.length > 0,
          selectedAnnotationId: undefined,
          selectedAnnotationFallback: undefined,
        });

        syncEngineFromMapping(engine, newPresent);
      },

      redo: () => {
        const { past, future, annotationsWithGlobal, maxHistory, engine } = get();
        if (future.length === 0) {
          return;
        }

        const newPresent = future[0];
        const newFuture = future.slice(1);
        const newPast = [...past, annotationsWithGlobal].slice(-maxHistory);

        set({
          annotationsWithGlobal: newPresent,
          past: newPast,
          future: newFuture,
          canUndo: newPast.length > 0,
          canRedo: newFuture.length > 0,
          selectedAnnotationId: undefined,
          selectedAnnotationFallback: undefined,
        });

        syncEngineFromMapping(engine, newPresent);
      },

      resetHistory: (initialMappingOverride) => {
        set((state) => {
          const nextValue = initialMappingOverride ?? state.allAnnotationsMapping;
          return {
            annotationsWithGlobal: nextValue,
            past: [],
            future: [],
            canUndo: false,
            canRedo: false,
          };
        });
      },

      setAttributeModalOpen: (open) => set({ attributeModalOpen: open }),

      setAttributePanelCollapsed: (collapsed) => set({ attributePanelCollapsed: collapsed }),

      toggleAttributePanelCollapsed: () =>
        set((state) => ({ attributePanelCollapsed: !state.attributePanelCollapsed })),

      setAttributeModalRef: (ref) => set({ attributeModalRef: ref }),

      setSmartSelectActive: (active) => {
        const { disabled, smartSelectEnabled, engine } = get();
        if (active && (disabled || !smartSelectEnabled)) {
          return;
        }
        if (active) {
          engine?.selectAnnotation(undefined, undefined);
        }
        set({ smartSelectActive: active });
      },

      toggleSmartSelect: () => {
        const { disabled, smartSelectEnabled, smartSelectActive, engine } = get();
        if (disabled || !smartSelectEnabled) {
          return;
        }
        const next = !smartSelectActive;
        if (next) {
          engine?.selectAnnotation(undefined, undefined);
        }
        set({ smartSelectActive: next });
      },

      setSuppressLabelHistory: (suppress) => set({ suppressLabelHistory: suppress }),

      openAttributeModal: ({ labelValue, e, labelConfig, openModalAnyway }) => {
        const { engine, attributeModalRef } = get();
        const selectedAnnotation = engine?.getSelectedAnnotation();

        if (!attributeModalRef || !selectedAnnotation || !labelValue || !labelConfig) {
          return;
        }

        // 点击编辑属性时，不管有没有标签属性，都打开编辑框，用来编辑标签
        if (!openModalAnyway && !labelConfig.attributes) {
          return;
        }

        attributeModalRef.toggleVisibility(true);

        if (e) {
          attributeModalRef.setPosition({
            x: e.pageX + 10 + 330,
            y: e.pageY + 10,
          });
        } else {
          attributeModalRef.setPosition({
            x: window.innerWidth / 2 - 330 / 2,
            y: 160,
          });
        }
      },
    };
  });
}

export type AnnotatorStoreApi = ReturnType<typeof createAnnotatorStore>;
