import styled from 'styled-components';
import { useHotkeys } from 'react-hotkeys-hook';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useStore } from 'zustand';
import type {
  ILabel,
  TextAnnotationType,
  TagAnnotationType,
  TextAttribute,
  EnumerableAttribute,
} from '@labelu/interface';
import { uid } from '@labelu/components-react';
import { TOOL_NAMES } from '@labelu/image';
import type {
  AnnotationData,
  ToolName,
  Annotator as ImageAnnotatorClass,
  AnnotationToolData,
  EditType,
} from '@labelu/image';
import cloneDeep from 'lodash.clonedeep';

import Sidebar from './Sidebar';
import { AnnotatorToolbar } from './Toolbar';
import { LabelSection } from './LabelSection';
import { AttributePanel } from './AttributePanel';
import { InteractivePromptOverlay } from './InteractivePromptOverlay';
import type {
  InteractivePromptBox,
  InteractivePromptCandidate,
  InteractivePromptHandler,
  InteractivePromptPoint,
  InteractivePromptRequest,
} from './InteractivePromptOverlay';
import type { ImageAnnotatorOptions } from './hooks/useImageAnnotator';
import { useImageAnnotator } from './hooks/useImageAnnotator';
import Footer from './Footer';
import type { AllAnnotationType, GlobalAnnotation } from './context/annotation.context';
import type { GlobalToolConfig } from './context/tool.context';
import type { ImageSample } from './context/sample.context';
import {
  addToolNameToAnnotationData,
  AnnotatorStoreProvider,
  bindEngineToStore,
  createAnnotatorStore,
  getSortedImageAnnotations,
  isPreAnnotationEmpty,
  selectCurrentLabels,
} from './store';
import type { AnnotatorCallbacks, AnnotatorStoreApi } from './store';

const Wrapper = styled.div.attrs((props) => {
  return {
    ...props,
    className: 'labelu-image-annotator',
  };
})`
  display: flex;
  flex-direction: column;
  width: 100%;
  flex-grow: 1;
  background-color: #fff;

  .labelu-video-wrapper {
    flex: 1;
  }
`;

const Content = styled.div`
  flex: 1;
  display: flex;
`;

const ContentMid = styled.div`
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
`;

const AnnotationContainer = styled.div`
  flex: 1;
  width: auto !important;
  height: auto !important;
`;

export type { ImageAnnotatorOptions } from './hooks/useImageAnnotator';
export type {
  InteractivePromptPoint,
  InteractivePromptBox,
  InteractivePromptRequest,
  InteractivePromptCandidate,
  InteractivePromptHandler,
};

export interface AnnotatorRef {
  getAnnotations: () => Partial<Record<AllAnnotationType, AnnotationData[] | GlobalAnnotation[]>> | undefined;
  getSample: () => ImageSample | undefined;
  getEngine: () => ImageAnnotatorClass | null;
  /**
   * 增量追加标注并写入撤销/重做历史
   */
  addAnnotations: <T extends ToolName>(toolName: T, items: AnnotationToolData<T>) => void;
}

export interface ImageAnnotatorProps {
  samples?: ImageSample[];
  config?: ImageAnnotatorOptions & Partial<GlobalToolConfig>;

  /**
   * 预标注的标签配置
   */
  preAnnotationLabels?: Partial<
    Record<ToolName | TextAnnotationType | TagAnnotationType, ILabel[] | TextAttribute[] | EnumerableAttribute[]>
  >;

  preAnnotations?: Partial<
    Record<ToolName | TextAnnotationType | TagAnnotationType, AnnotationData[] | GlobalAnnotation[]>
  >;

  renderSidebar?: null | (() => React.ReactNode);
  renderAttributes?: () => React.ReactNode;
  editingSample?: ImageSample;

  maxHistoryCount?: number;
  primaryColor?: string;
  toolbarExtra?: React.ReactNode;
  toolbarRight?: React.ReactNode;

  onError?: (error: { type: string; message: string; value?: any }) => void;

  onLoad?: (engine: ImageAnnotatorClass) => void;

  onLabelChange?: (toolName: ToolName | undefined, label: ILabel | undefined) => void;

  onToolChange?: (toolName: ToolName) => void;

  selectedLabel?: string;

  selectedTool?: ToolName;

  /**
   * 是否禁用
   */
  disabled?: boolean;

  /**
   * 标注是否可编辑，权重低于全局的disabled，粒度更细
   */
  requestEdit?: (type: EditType, payload: { toolName: ToolName; label?: string; modifiedProperty?: string }) => boolean;

  /**
   * 交互式智能点选 / 框选（如 SAM）回调；传入时自动在工具栏显示 Smart Select 模式
   */
  onInteractivePrompt?: InteractivePromptHandler;

  /**
   * 顶部距离
   *
   * @default 0
   */
  offsetTop?: number;
}

const EMPTY_SAMPLES: ImageSample[] = [];

function ForwardAnnotator(
  {
    samples: propsSamples,
    renderSidebar,
    config,
    renderAttributes,
    disabled,
    offsetTop = 0,
    editingSample,
    maxHistoryCount = 20,
    primaryColor = '#007aff',
    toolbarExtra,
    toolbarRight,
    preAnnotationLabels,
    preAnnotations,
    requestEdit,
    onLabelChange: propsOnLabelChange,
    selectedLabel: propsSelectedLabel,
    onToolChange: propsOnToolChange,
    selectedTool: propsSelectedTool,
    onInteractivePrompt,
    onError,
    onLoad,
  }: ImageAnnotatorProps,
  ref: React.Ref<AnnotatorRef>,
) {
  const samples = propsSamples ?? EMPTY_SAMPLES;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const clipboardRef = useRef<{ tool: ToolName; data: AnnotationData; pasteCount: number } | null>(null);

  // 实例级 Store（支持同屏多个 <Annotator /> 互不干扰）
  const storeRef = useRef<AnnotatorStoreApi | null>(null);
  if (!storeRef.current) {
    storeRef.current = createAnnotatorStore({
      samples,
      editingSample,
      config,
      preAnnotationLabels,
      preAnnotations,
      disabled,
      maxHistoryCount,
      selectedTool: propsSelectedTool,
      selectedLabel: propsSelectedLabel,
      requestEdit,
      onLabelChange: propsOnLabelChange,
      smartSelectEnabled: Boolean(onInteractivePrompt),
    });
  }
  const store = storeRef.current;

  // 保存最新外部回调，避免事件桥接重复解绑/重绑
  const callbacksRef = useRef<AnnotatorCallbacks>({});
  callbacksRef.current = {
    onError,
    onLoad,
    onLabelChange: propsOnLabelChange,
    onToolChange: propsOnToolChange,
  };

  // 将受控 Props 单向同步到实例 Store
  useEffect(() => {
    store.getState().syncFromProps({
      samples,
      editingSample,
      config,
      preAnnotationLabels,
      preAnnotations,
      disabled,
      maxHistoryCount,
      selectedTool: propsSelectedTool,
      selectedLabel: propsSelectedLabel,
      requestEdit,
      onLabelChange: propsOnLabelChange,
      smartSelectEnabled: Boolean(onInteractivePrompt),
    });
  }, [
    store,
    samples,
    editingSample,
    config,
    preAnnotationLabels,
    preAnnotations,
    disabled,
    maxHistoryCount,
    propsSelectedTool,
    propsSelectedLabel,
    requestEdit,
    propsOnLabelChange,
    onInteractivePrompt,
  ]);

  const currentSample = useStore(store, (s) => s.currentSample);
  const attributeModalOpen = useStore(store, (s) => s.attributeModalOpen);
  const smartSelectActive = useStore(store, (s) => s.smartSelectActive);
  const selectedLabel = useStore(store, (s) => s.selectedLabel);
  const currentTool = useStore(store, (s) => s.currentTool);

  const annotationOptions = useMemo(() => {
    const configWithPreAnnotationLabels = cloneDeep(config ?? {}) as ImageAnnotatorOptions & Partial<GlobalToolConfig>;

    TOOL_NAMES.forEach((tool) => {
      const preLabels = preAnnotationLabels?.[tool];
      const mergedLabels = [...(configWithPreAnnotationLabels?.[tool]?.labels ?? [])];

      for (const preLabel of preLabels ?? []) {
        if (!mergedLabels.find((label) => label.value === preLabel.value)) {
          mergedLabels.push(preLabel as ILabel);
        }
      }

      if (preLabels) {
        if (!configWithPreAnnotationLabels[tool]) {
          configWithPreAnnotationLabels[tool] = {};
        }

        configWithPreAnnotationLabels[tool]!.labels = mergedLabels;
      }
    });

    return {
      showOrder: true,
      requestEdit,
      ...configWithPreAnnotationLabels,
      image: {
        url: currentSample?.url ?? '',
        rotate: currentSample?.meta?.rotate ?? 0,
      },
    };
  }, [config, requestEdit, currentSample?.url, currentSample?.meta?.rotate, preAnnotationLabels]);

  const engine = useImageAnnotator(containerRef, annotationOptions);

  // 同步 engine 实例到 Store，并一次性绑定所有引擎事件
  useEffect(() => {
    store.getState().setEngine(engine);

    if (!engine) {
      return;
    }

    const unbind = bindEngineToStore(engine, store, () => callbacksRef.current);

    return () => {
      unbind();
    };
  }, [engine, store]);

  useEffect(() => {
    if (engine?.config) {
      engine.setEditable(!disabled);
    }
  }, [engine, disabled]);

  // 加载当前样本图片及标注数据
  useEffect(() => {
    if (!engine || !engine.renderer) {
      return;
    }

    let cancelled = false;
    const sampleData = currentSample?.data ?? {};
    const preEmpty = isPreAnnotationEmpty(preAnnotations);

    engine
      .loadImage(currentSample?.url ?? '', {
        rotate: currentSample?.meta?.rotate ?? 0,
      })
      .then(() => {
        if (cancelled) {
          return;
        }

        // 避免重复添加
        engine.clearData();

        Object.keys(sampleData).forEach((key) => {
          if (TOOL_NAMES.includes(key as ToolName)) {
            engine.loadData(key as ToolName, sampleData[key as ToolName] as AnnotationToolData<ToolName>);
          }
        });

        if (!preEmpty) {
          Object.keys(preAnnotations ?? {}).forEach((key) => {
            if (TOOL_NAMES.includes(key as ToolName)) {
              engine.loadData(
                key as ToolName,
                preAnnotations![key as ToolName] as unknown as AnnotationToolData<ToolName>,
              );
            }
          });
        }

        const { tools } = store.getState();
        if (tools[0] && config?.[tools[0]]?.labels?.length) {
          engine.switch(propsSelectedTool || tools[0], propsSelectedLabel);
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, currentSample, preAnnotations, config, store]);

  const addAnnotations = useCallback(
    <T extends ToolName>(toolName: T, items: AnnotationToolData<T>) => {
      const state = store.getState();
      const activeEngine = state.engine;
      if (!activeEngine || !Array.isArray(items) || items.length === 0) {
        return;
      }

      const added = activeEngine.addAnnotations(toolName, items, { silent: true }) as unknown as AnnotationData[];
      if (added.length > 0 && !state.disabled) {
        state.setSuppressLabelHistory(true);
        try {
          activeEngine.selectAnnotation(toolName, added[0].id);
        } finally {
          store.getState().setSuppressLabelHistory(false);
        }
      }

      store.getState().syncImageAnnotationsFromEngine(addToolNameToAnnotationData(activeEngine.getDataByTool()));
    },
    [store],
  );

  const handleAcceptPromptCandidates = useCallback(
    (candidates: InteractivePromptCandidate[]) => {
      const state = store.getState();
      if (!state.engine || state.disabled || candidates.length === 0) {
        return;
      }

      const grouped: Partial<Record<'polygon' | 'rect', any[]>> = {};

      candidates.forEach((cand) => {
        const targetTool: 'polygon' | 'rect' =
          cand.tool === 'rect' && state.config?.rect ? 'rect' : state.config?.polygon ? 'polygon' : cand.tool;
        const toolLabels = state.config?.[targetTool]?.labels ?? [];
        const resolvedLabel =
          cand.label && toolLabels.some((item: ILabel) => item.value === cand.label)
            ? cand.label
            : state.selectedLabel && toolLabels.some((item: ILabel) => item.value === state.selectedLabel!.value)
            ? state.selectedLabel.value
            : toolLabels[0]?.value || cand.label || 'noneAttribute';

        if (targetTool === 'polygon' && Array.isArray(cand.points) && cand.points.length >= 3) {
          if (!grouped.polygon) {
            grouped.polygon = [];
          }
          grouped.polygon.push({
            id: uid(),
            type: 'line',
            points: cand.points.map((pt) => ({ id: uid(), x: pt.x, y: pt.y })),
            label: resolvedLabel,
            visible: true,
            attributes: cand.attributes,
          });
        } else if (
          targetTool === 'rect' &&
          typeof cand.x === 'number' &&
          typeof cand.y === 'number' &&
          typeof cand.width === 'number' &&
          typeof cand.height === 'number'
        ) {
          if (!grouped.rect) {
            grouped.rect = [];
          }
          grouped.rect.push({
            id: uid(),
            x: cand.x,
            y: cand.y,
            width: cand.width,
            height: cand.height,
            label: resolvedLabel,
            visible: true,
            attributes: cand.attributes,
          });
        }
      });

      if (grouped.polygon?.length) {
        addAnnotations('polygon', grouped.polygon);
      }
      if (grouped.rect?.length) {
        addAnnotations('rect', grouped.rect);
      }
    },
    [addAnnotations, store],
  );

  // ================== 快捷键 ==================
  useHotkeys(
    'escape',
    () => {
      store.getState().engine?.selectAnnotation(undefined, undefined);
    },
    {
      enabled: !smartSelectActive,
      preventDefault: true,
    },
    [store, smartSelectActive],
  );

  // 上一个标记
  useHotkeys(
    'ArrowUp',
    () => {
      const state = store.getState();
      const sorted = getSortedImageAnnotations(state.annotationsWithGlobal);
      if (sorted.length === 0) {
        return;
      }
      const nextIndex = Math.max(state.selectedIndex - 1, 0);
      const target = sorted[nextIndex];
      if (!target) {
        return;
      }
      state.setSelectedIndex(nextIndex);
      state.engine?.selectAnnotation(target.tool, target.id);
    },
    {
      keyup: true,
      keydown: false,
      enabled: !disabled && !attributeModalOpen,
    },
    [store, disabled, attributeModalOpen],
  );

  // 下一个标记
  useHotkeys(
    'ArrowDown',
    () => {
      const state = store.getState();
      const sorted = getSortedImageAnnotations(state.annotationsWithGlobal);
      if (sorted.length === 0) {
        return;
      }
      const nextIndex = Math.min(state.selectedIndex + 1, sorted.length - 1);
      const target = sorted[nextIndex];
      if (!target) {
        return;
      }
      state.setSelectedIndex(nextIndex);
      state.engine?.selectAnnotation(target.tool, target.id);
    },
    {
      keyup: true,
      keydown: false,
      enabled: !disabled && !attributeModalOpen,
    },
    [store, disabled, attributeModalOpen],
  );

  // 1 ~ 9 设置标签
  useHotkeys(
    '1,2,3,4,5,6,7,8,9',
    (e) => {
      const state = store.getState();
      const labels = selectCurrentLabels(state);
      const index = Number(e.key) - 1;

      if (index < labels.length) {
        state.engine?.setAttributes({});
        state.engine?.setLabel(labels[index].value);
        state.openAttributeModal({
          labelValue: labels[index].value,
          labelConfig: labels[index],
        });
      }
    },
    {
      enabled: !disabled && !attributeModalOpen,
    },
    [store, disabled, attributeModalOpen],
  );

  // Copy selected annotation (Ctrl+C / Cmd+C)
  useHotkeys(
    'ctrl+c, meta+c',
    (e) => {
      if (window.getSelection()?.toString()) {
        return;
      }

      const activeEngine = store.getState().engine;
      const selected = activeEngine?.getSelectedAnnotation();
      const activeToolName = activeEngine?.activeToolName;
      if (!selected || !activeToolName || activeToolName === 'relation') {
        return;
      }

      e.preventDefault();
      clipboardRef.current = {
        tool: activeToolName,
        data: cloneDeep(selected),
        pasteCount: 0,
      };
    },
    {
      enabled: !disabled && !attributeModalOpen && !smartSelectActive,
    },
    [store, disabled, attributeModalOpen, smartSelectActive],
  );

  // Paste copied annotation with subtle offset (Ctrl+V / Cmd+V)
  useHotkeys(
    'ctrl+v, meta+v',
    (e) => {
      const clip = clipboardRef.current;
      const state = store.getState();
      const activeEngine = state.engine;
      if (!clip || !activeEngine) {
        return;
      }

      if (
        typeof state.requestEdit === 'function' &&
        !state.requestEdit('create', { toolName: clip.tool, label: (clip.data as any).label })
      ) {
        return;
      }

      e.preventDefault();
      clip.pasteCount += 1;
      const offset = 16 * clip.pasteCount;
      const meta = activeEngine.getImageMeta();
      const clampX = (x: number) => (meta.width > 0 ? Math.min(Math.max(0, x), meta.width) : x);
      const clampY = (y: number) => (meta.height > 0 ? Math.min(Math.max(0, y), meta.height) : y);
      const cloned: any = cloneDeep(clip.data);
      cloned.id = uid();
      delete cloned.order;

      if (clip.tool === 'rect') {
        cloned.x =
          meta.width > 0 ? Math.min(cloned.x + offset, Math.max(0, meta.width - cloned.width)) : cloned.x + offset;
        cloned.y =
          meta.height > 0 ? Math.min(cloned.y + offset, Math.max(0, meta.height - cloned.height)) : cloned.y + offset;
      } else if (clip.tool === 'point') {
        cloned.x = clampX(cloned.x + offset);
        cloned.y = clampY(cloned.y + offset);
      } else if (clip.tool === 'polygon' || clip.tool === 'line') {
        if (Array.isArray(cloned.points)) {
          cloned.points = cloned.points.map((pt: any) => ({
            ...pt,
            id: uid(),
            x: clampX(pt.x + offset),
            y: clampY(pt.y + offset),
          }));
        }
        if (Array.isArray(cloned.controlPoints)) {
          cloned.controlPoints = cloned.controlPoints.map((pt: any) => ({
            ...pt,
            x: clampX(pt.x + offset),
            y: clampY(pt.y + offset),
          }));
        }
      } else if (clip.tool === 'cuboid') {
        (['front', 'back'] as const).forEach((face) => {
          if (!cloned[face]) {
            return;
          }
          (['tl', 'tr', 'br', 'bl'] as const).forEach((corner) => {
            if (cloned[face][corner]) {
              cloned[face][corner] = {
                x: clampX(cloned[face][corner].x + offset),
                y: clampY(cloned[face][corner].y + offset),
              };
            }
          });
        });
      }

      addAnnotations(clip.tool, [cloned] as AnnotationToolData<typeof clip.tool>);
    },
    {
      enabled: !disabled && !attributeModalOpen && !smartSelectActive,
    },
    [addAnnotations, store, disabled, attributeModalOpen, smartSelectActive],
  );

  useImperativeHandle(
    ref,
    () => ({
      getAnnotations: () => {
        const { annotationsWithGlobal } = store.getState();
        const result: Partial<Record<AllAnnotationType, AnnotationData[] | GlobalAnnotation[]>> = {};

        Object.values(annotationsWithGlobal).forEach((item) => {
          // @ts-ignore
          // eslint-disable-next-line no-unused-vars, @typescript-eslint/no-unused-vars
          const { visible, tool, ...rest } = item;
          const _toolName = tool || (item as GlobalAnnotation).type;

          if (!result[_toolName]) {
            result[_toolName] = [];
          }

          result[_toolName]!.push(rest as any);
        });

        return result;
      },
      getSample: () => store.getState().currentSample,
      getEngine: () => store.getState().engine,
      addAnnotations,
    }),
    [addAnnotations, store],
  );

  const attributeSide = useMemo(() => {
    return typeof renderAttributes === 'function' ? renderAttributes() : <AttributePanel />;
  }, [renderAttributes]);

  return (
    <AnnotatorStoreProvider store={store}>
      {/* @ts-ignore */}
      <Wrapper style={{ '--color-primary': primaryColor, '--offset-top': `${offsetTop}px` }}>
        <AnnotatorToolbar extra={toolbarExtra} right={toolbarRight} />
        <LabelSection />
        <Content>
          <Sidebar renderSidebar={renderSidebar} />
          <ContentMid>
            <AnnotationContainer ref={containerRef} />
            {onInteractivePrompt && (
              <InteractivePromptOverlay
                engine={engine}
                active={smartSelectActive && !disabled}
                sampleUrl={currentSample?.url}
                activeLabel={selectedLabel}
                activeTool={currentTool}
                onInteractivePrompt={onInteractivePrompt}
                onAccept={handleAcceptPromptCandidates}
                onExit={() => store.getState().setSmartSelectActive(false)}
              />
            )}
            <Footer />
          </ContentMid>
          {attributeSide}
        </Content>
      </Wrapper>
    </AnnotatorStoreProvider>
  );
}

export const Annotator = forwardRef<AnnotatorRef, ImageAnnotatorProps>(ForwardAnnotator);
