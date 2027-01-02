import styled from 'styled-components';
import { useHotkeys } from 'react-hotkeys-hook';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type {
  Attribute,
  ILabel,
  TextAnnotationType,
  TagAnnotationType,
  TextAttribute,
  EnumerableAttribute,
} from '@labelu/interface';
import { useRedoUndo, uid } from '@labelu/components-react';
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
import { LabelSection, openAttributeModal } from './LabelSection';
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
import type {
  AllAnnotationMapping,
  AllAnnotationType,
  AnnotationDataInUI,
  AnnotationWithTool,
  GlobalAnnotation,
} from './context/annotation.context';
import { AnnotationContext } from './context/annotation.context';
import type { GlobalToolConfig } from './context/tool.context';
import { ToolContext } from './context/tool.context';
import { HistoryContext } from './context/history.context';
import type { ImageSample } from './context/sample.context';
import { SampleContext } from './context/sample.context';

function omit<T, K extends keyof T>(obj: T, ...keys: K[]): Omit<T, K> {
  const result = { ...obj };
  keys.forEach((key) => {
    delete result[key];
  });
  return result;
}

function addToolNameToAnnotationData(annotationData: Partial<Record<ToolName, AnnotationData[]>>) {
  const result = [] as AnnotationDataInUI[];

  Object.keys(annotationData).forEach((key) => {
    const _toolName = key as ToolName;
    annotationData[_toolName]?.forEach((item) => {
      result.push({
        ...item,
        tool: _toolName,
      });
    });
  });

  return result;
}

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
  // ================== sample ==================
  const [currentSample, setCurrentSample] = useState<ImageSample | undefined>(editingSample);
  const samples = useMemo(() => propsSamples ?? [], [propsSamples]);
  // remember last tool
  const memorizeToolLabel = useRef<Record<ToolName, Attribute>>({} as Record<ToolName, Attribute>);
  const [attributeModalOpen, setAttributeModalOpen] = useState<boolean>(false);
  const [smartSelectActive, setSmartSelectActive] = useState<boolean>(false);
  const suppressLabelHistoryRef = useRef<boolean>(false);
  const clipboardRef = useRef<{ tool: ToolName; data: AnnotationData; pasteCount: number } | null>(null);
  const isPreAnnotationEmpty = useMemo(() => {
    if (typeof preAnnotations === 'undefined') {
      return true;
    }

    return Object.values(preAnnotations).every((item) => item.length === 0);
  }, [preAnnotations]);

  useEffect(() => {
    setCurrentSample(editingSample || samples?.[0]);
  }, [editingSample, samples, setCurrentSample]);

  // ================== tool ==================
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [currentTool, setCurrentTool] = useState<ToolName | undefined>(propsSelectedTool);

  useEffect(() => {
    setCurrentTool(propsSelectedTool);
  }, [propsSelectedTool]);

  const tools = useMemo(() => {
    const result: ToolName[] = [];

    TOOL_NAMES.forEach((tool) => {
      if (config?.[tool]) {
        result.push(tool);
      }
    });

    return result;
  }, [config]);

  const globalToolConfig = useMemo(() => {
    return {
      text: config?.text,
      tag: config?.tag,
    };
  }, [config?.tag, config?.text]);

  const annotationOptions = useMemo(() => {
    const configWithPreAnnotationLabels = cloneDeep(config ?? {}) as ImageAnnotatorOptions & Partial<GlobalToolConfig>;

    TOOL_NAMES.forEach((tool) => {
      const preLabels = preAnnotationLabels?.[tool];
      const _labels = [...(configWithPreAnnotationLabels?.[tool]?.labels ?? [])];

      for (const preLabel of preLabels ?? []) {
        if (!_labels?.find((label) => label.value === preLabel.value)) {
          _labels?.push(preLabel as ILabel);
        }
      }

      if (preLabels) {
        if (!configWithPreAnnotationLabels![tool]) {
          configWithPreAnnotationLabels![tool] = {};
        }

        configWithPreAnnotationLabels![tool]!.labels = _labels;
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

  useEffect(() => {
    if (engine?.config) {
      engine.setEditable(!disabled);
    }
  }, [engine, disabled]);

  const [orderVisible, setOrderVisible] = useState<boolean>(true);

  const onOrderVisibleChange = useCallback(
    (value: boolean) => {
      setOrderVisible(value);

      if (engine) {
        engine.showOrder = value;
      }
    },
    [engine],
  );

  const labels = useMemo(() => {
    if (!currentTool) {
      return [];
    }

    return config?.[currentTool]?.labels ?? [];
  }, [config, currentTool]);

  const selectedLabelFromProps = useMemo(() => {
    return labels.find((item: Attribute) => item.value === propsSelectedLabel);
  }, [labels, propsSelectedLabel]);

  const [selectedLabel, setSelectedLabel] = useState<Attribute | undefined>(
    propsSelectedLabel ? selectedLabelFromProps : labels[0],
  );

  useEffect(() => {
    setSelectedLabel(selectedLabelFromProps);
  }, [selectedLabelFromProps]);

  const onToolChange = useCallback(
    (toolName: ToolName) => {
      propsOnToolChange?.(toolName);
      setCurrentTool(toolName);
    },
    [propsOnToolChange],
  );

  useEffect(() => {
    engine?.on('toolChange', onToolChange);

    return () => {
      engine?.off('toolChange', onToolChange);
    };
  }, [engine, onToolChange]);

  const [selectedAnnotation, setSelectedAnnotation] = useState<AnnotationDataInUI | undefined>();
  const annotationsFromSample = useMemo(() => {
    return currentSample?.data ?? {};
  }, [currentSample]);

  useEffect(() => {
    if (!engine || !engine.renderer) {
      return;
    }

    engine
      .loadImage(currentSample?.url ?? '', {
        rotate: currentSample?.meta?.rotate ?? 0,
      })
      .then(() => {
        // 避免重复添加
        engine.clearData();

        Object.keys(annotationsFromSample).forEach((key) => {
          if (TOOL_NAMES.includes(key as ToolName)) {
            engine?.loadData(key as ToolName, annotationsFromSample[key as ToolName] as AnnotationToolData<ToolName>);
          }
        });

        if (!isPreAnnotationEmpty) {
          Object.keys(preAnnotations ?? {}).forEach((key) => {
            if (TOOL_NAMES.includes(key as ToolName)) {
              engine?.loadData(
                key as ToolName,
                preAnnotations![key as ToolName] as unknown as AnnotationToolData<ToolName>,
              );
            }
          });
        }

        if (tools[0] && config?.[tools[0]]?.labels?.length) {
          engine.switch(propsSelectedTool || tools[0], propsSelectedLabel);
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annotationsFromSample, config, currentSample, engine, preAnnotations, tools, isPreAnnotationEmpty]);

  const selectedIndexRef = useRef<number>(-1);

  const onRedoUndo = useCallback(
    (currentAnnotations: AllAnnotationMapping) => {
      engine?.clearData();
      const imageAnnotations: Partial<Record<ToolName, AnnotationDataInUI[]>> = {};

      Object.values(currentAnnotations).forEach((_item) => {
        if (TOOL_NAMES.includes(_item.tool as ToolName)) {
          const toolName = _item.tool as ToolName;
          if (!imageAnnotations[toolName]) {
            imageAnnotations[toolName] = [];
          }

          imageAnnotations![toolName]!.push(_item as AnnotationDataInUI);
        }
      });

      Object.keys(imageAnnotations).forEach((key) => {
        engine?.loadData(key as ToolName, imageAnnotations[key as ToolName] as AnnotationToolData<ToolName>);
      });
    },
    [engine],
  );

  const annotationsMapping = useMemo(() => {
    const mapping: AllAnnotationMapping = {};
    const _data = currentSample?.data ?? {};
    const _preData = preAnnotations ?? {};

    if (!isPreAnnotationEmpty) {
      Object.keys(_preData).forEach((key) => {
        _preData[key as AllAnnotationType]?.forEach((item) => {
          mapping[item.id] = {
            ...item,
            tool: key as AllAnnotationType,
          };
        });
      });
    }

    Object.keys(_data).forEach((key) => {
      _data[key as ToolName]?.forEach((item) => {
        mapping[item.id] = {
          ...item,
          tool: key as ToolName,
        };
      });
    });

    return mapping;
  }, [currentSample?.data, isPreAnnotationEmpty, preAnnotations]);

  const [annotationsWithGlobal, updateAnnotationsWithGlobal, redo, undo, pastRef, futureRef, reset] =
    useRedoUndo<AllAnnotationMapping>(annotationsMapping, {
      maxHistory: maxHistoryCount,
      onRedo: onRedoUndo,
      onUndo: onRedoUndo,
    });

  const onAnnotationClear = useCallback(() => {
    engine?.clearData();
    updateAnnotationsWithGlobal(() => {
      return {};
    });
  }, [engine, updateAnnotationsWithGlobal]);

  const onAnnotationRemove = useCallback(
    (_annotation: AnnotationWithTool) => {
      if (!_annotation?.tool) {
        return;
      }

      updateAnnotationsWithGlobal((pre) => (pre ? omit(pre, _annotation.id) : pre));
      setSelectedAnnotation(undefined);
    },
    [updateAnnotationsWithGlobal],
  );

  const onAnnotationsRemove = useCallback(
    (_annotations: AnnotationWithTool[]) => {
      updateAnnotationsWithGlobal((pre) => {
        let newAnnotationWithGlobal = pre;

        if (newAnnotationWithGlobal) {
          _annotations.forEach((item) => {
            newAnnotationWithGlobal = omit(newAnnotationWithGlobal!, item.id);
          });
        }

        return newAnnotationWithGlobal;
      });

      setSelectedAnnotation(undefined);
    },
    [updateAnnotationsWithGlobal],
  );

  const sortedImageAnnotations = useMemo(() => {
    const result = Object.values(annotationsWithGlobal).filter((item) => {
      return TOOL_NAMES.includes(item.tool as ToolName);
    }) as AnnotationDataInUI[];

    result.sort((a, b) => a.order - b.order);

    return result;
  }, [annotationsWithGlobal]);

  const onAnnotationsChange = useCallback(
    (_annotations: AnnotationWithTool[]) => {
      const annotationGroupByTool: AllAnnotationMapping = {};

      _annotations.forEach((item) => {
        annotationGroupByTool[item.id] = item;
      });

      updateAnnotationsWithGlobal((pre) => {
        return {
          ...pre!,
          ...annotationGroupByTool,
        };
      });
    },
    [updateAnnotationsWithGlobal],
  );

  const onAnnotationChange = useCallback(
    (_annotation: AnnotationWithTool, skipHistory?: boolean) => {
      updateAnnotationsWithGlobal((pre) => {
        return {
          ...pre!,
          [_annotation.id]: _annotation,
        };
      }, skipHistory);
    },
    [updateAnnotationsWithGlobal],
  );

  useEffect(() => {
    const handleOpenAttributePanel = (e: MouseEvent, selectedId: string) => {
      if (!selectedId) {
        return;
      }

      const annotation = sortedImageAnnotations.find((item) => item.id === selectedId);
      // 按住shift键时，调起属性框
      if (engine?.keyboard?.Shift && annotation) {
        e.preventDefault();
        e.stopPropagation();
        const labelConfig = labels.find((item: Attribute) => item.value === annotation?.label);
        openAttributeModal({
          labelValue: annotation.label,
          e,
          openModalAnyway: true,
          engine,
          labelConfig,
        });
      }
    };

    engine?.on('rightClick', handleOpenAttributePanel);

    return () => {
      engine?.off('rightClick', handleOpenAttributePanel);
    };
  }, [engine, labels, sortedImageAnnotations]);

  useEffect(() => {
    const handleUnSelect = () => {
      setSelectedAnnotation(undefined);
    };

    engine?.on('unselect', handleUnSelect);

    return () => {
      engine?.off('unselect', handleUnSelect);
    };
  }, [engine]);

  const labelMappingByTool = useMemo(() => {
    const mapping: Record<string, Record<string, Attribute>> = {};

    TOOL_NAMES.forEach((key) => {
      const _labels: Attribute[] = config?.[key]?.labels ?? [];
      mapping[key] = {};
      _labels.reduce((acc, cur) => {
        acc[cur.value] = cur;
        return acc;
      }, mapping[key]);
    });

    return mapping;
  }, [config]);

  const preLabelsMappingByTool = useMemo(() => {
    const mapping: Record<string, Record<string, Attribute>> = {};

    [...TOOL_NAMES, 'tag' as const, 'text' as const].forEach((key) => {
      const _labels: Attribute[] = (preAnnotationLabels?.[key] as unknown as Attribute[]) ?? [];
      mapping[key] = {};
      _labels.reduce((acc, cur) => {
        acc[cur.value] = cur;
        return acc;
      }, mapping[key]);
    });

    return mapping;
  }, [preAnnotationLabels]);

  const onLabelChange = useCallback(
    (label: ILabel) => {
      engine?.setLabel(label.value);
      engine?.setAttributes({});
      setSelectedLabel(label);
      propsOnLabelChange?.(currentTool, label);

      if (currentTool) {
        memorizeToolLabel.current[currentTool] = label;
      }
    },
    [currentTool, engine, propsOnLabelChange],
  );

  // effects
  useEffect(() => {
    // 删除标记
    const handleDelete = (annotation: AnnotationData) => {
      updateAnnotationsWithGlobal((pre) => {
        return omit(pre!, annotation.id);
      });
      setSelectedAnnotation((pre) => {
        if (pre?.id === annotation.id) {
          return undefined;
        }

        return pre;
      });
    };

    engine?.on('delete', handleDelete);

    return () => {
      engine?.off('delete', handleDelete);
    };
  }, [annotationsWithGlobal, engine, updateAnnotationsWithGlobal]);

  useEffect(() => {
    const handleRelationDelete = (relations: AnnotationData[]) => {
      updateAnnotationsWithGlobal((pre) => {
        return relations.reduce((acc, item) => {
          return omit(acc, item.id);
        }, pre!);
      });
    };

    engine?.on('relatedRelationDelete', handleRelationDelete);

    return () => {
      engine?.off('relatedRelationDelete', handleRelationDelete);
    };
  }, [annotationsWithGlobal, engine, updateAnnotationsWithGlobal]);

  useEffect(() => {
    const handleAttributesChange = (annotation: AnnotationData) => {
      if (!engine) {
        return;
      }

      setSelectedAnnotation({
        ...annotation,
        tool: engine.activeToolName!,
      });
    };

    engine?.on('attributesChange', handleAttributesChange);

    return () => {
      engine?.off('attributesChange', handleAttributesChange);
    };
  }, [engine, labelMappingByTool, onAnnotationsChange]);

  useEffect(() => {
    const handleAnnotationAdded = (annotations: AnnotationData[]) => {
      if (!engine) {
        return;
      }

      onAnnotationsChange(addToolNameToAnnotationData(engine!.getDataByTool()));
      setSelectedAnnotation({
        // 默认选中第一个
        ...annotations[0],
        tool: engine.activeToolName!,
      });
    };
    // 添加标记
    engine?.on('add', handleAnnotationAdded);

    return () => {
      engine?.off('add', handleAnnotationAdded);
    };
  }, [engine, onAnnotationsChange]);

  useEffect(() => {
    const _onAnnotationsChange = () => {
      onAnnotationsChange(addToolNameToAnnotationData(engine!.getDataByTool()));
    };

    // 标记变更，如移动，编辑等
    engine?.on('change', _onAnnotationsChange);

    return () => {
      engine?.off('change', _onAnnotationsChange);
    };
  }, [engine, onAnnotationsChange]);

  useEffect(() => {
    const handleLabelChange = (label: string) => {
      if (label === selectedLabel?.value && engine?.activeToolName === currentTool) {
        return;
      }

      if (!suppressLabelHistoryRef.current) {
        onAnnotationsChange(addToolNameToAnnotationData(engine!.getDataByTool()));
      }
      const _label = engine?.activeToolName ? labelMappingByTool[engine.activeToolName][label] : undefined;

      setSelectedLabel(_label);
      propsOnLabelChange?.(engine!.activeToolName!, _label);
    };
    // 改变标签
    engine?.on('labelChange', handleLabelChange);

    return () => {
      engine?.off('labelChange', handleLabelChange);
    };
  }, [currentTool, engine, labelMappingByTool, onAnnotationsChange, propsOnLabelChange, selectedLabel?.value]);

  useEffect(() => {
    const handleSelectAnnotation = (annotation: AnnotationData, toolName: ToolName) => {
      // 选中了隐藏的标记，需要显示
      engine?.toggleAnnotationsVisibility(toolName, [annotation.id], true);
      engine?.setLabel(annotation.label!);
      const newAnnotation = {
        ...annotation,
        tool: toolName,
        visible: true,
      };
      setSelectedAnnotation(newAnnotation);
      onAnnotationChange(newAnnotation, true);
      selectedIndexRef.current = sortedImageAnnotations.findIndex((item) => item.id === annotation.id);
    };

    engine?.on('select', handleSelectAnnotation);

    return () => {
      engine?.off('select', handleSelectAnnotation);
    };
  }, [engine, labels, onAnnotationChange, sortedImageAnnotations]);

  useEffect(() => {
    if (!onError) {
      return;
    }

    engine?.on('error', onError);

    return () => {
      engine?.off('error', onError);
    };
  }, [engine, onError]);

  useEffect(() => {
    if (!onLoad) {
      return;
    }

    const handleOnLoad = () => {
      onLoad(engine!);
    };

    engine?.on('backgroundImageLoaded', handleOnLoad);

    return () => {
      engine?.off('backgroundImageLoaded', handleOnLoad);
    };
  }, [engine, onLoad]);

  // 重置历史记录
  useEffect(() => {
    reset();
  }, [currentSample, reset]);

  // ================== sample ==================

  const onSampleSelect = useCallback(
    (sample: ImageSample) => {
      setCurrentSample(sample);
      setSelectedAnnotation(undefined);
      reset();
    },
    [reset, setCurrentSample],
  );

  // ================== 快捷键 ==================
  useHotkeys(
    'escape',
    () => {
      engine?.selectAnnotation(undefined, undefined);
    },
    {
      enabled: !smartSelectActive,
      preventDefault: true,
    },
    [engine, smartSelectActive],
  );

  // 上一个标记
  useHotkeys(
    'ArrowUp',
    () => {
      if (sortedImageAnnotations.length === 0) {
        return;
      }
      selectedIndexRef.current = Math.max(selectedIndexRef.current - 1, 0);
      const target = sortedImageAnnotations[selectedIndexRef.current];
      if (!target) {
        return;
      }
      engine?.selectAnnotation(target.tool, target.id);
    },
    {
      keyup: true,
      keydown: false,
      enabled: !disabled && !attributeModalOpen,
    },
    [sortedImageAnnotations, engine, disabled, attributeModalOpen],
  );

  // 下一个标记
  useHotkeys(
    'ArrowDown',
    () => {
      if (sortedImageAnnotations.length === 0) {
        return;
      }
      selectedIndexRef.current = Math.min(selectedIndexRef.current + 1, sortedImageAnnotations.length - 1);
      const target = sortedImageAnnotations[selectedIndexRef.current];
      if (!target) {
        return;
      }
      engine?.selectAnnotation(target.tool, target.id);
    },
    {
      keyup: true,
      keydown: false,
      enabled: !disabled && !attributeModalOpen,
    },
    [sortedImageAnnotations, engine, disabled, attributeModalOpen],
  );

  // 1 ~ 9 设置标签
  useHotkeys(
    '1,2,3,4,5,6,7,8,9',
    (e) => {
      const index = Number(e.key) - 1;

      if (index < labels.length) {
        engine?.setAttributes({});
        engine?.setLabel(labels[index].value);
        // 清空上一次的属性
        openAttributeModal({
          labelValue: labels[index].value,
          engine,
          labelConfig: labels[index],
        });
      }
    },
    {
      enabled: !disabled && !attributeModalOpen,
    },
    [attributeModalOpen, engine, labels, disabled],
  );

  useEffect(() => {
    if (disabled || !onInteractivePrompt) {
      setSmartSelectActive(false);
    }
  }, [disabled, onInteractivePrompt]);

  const addAnnotations = useCallback(
    <T extends ToolName>(toolName: T, items: AnnotationToolData<T>) => {
      if (!engine || !Array.isArray(items) || items.length === 0) {
        return;
      }

      const added = engine.addAnnotations(toolName, items, { silent: true }) as unknown as AnnotationData[];
      if (added.length > 0 && !disabled) {
        suppressLabelHistoryRef.current = true;
        try {
          engine.selectAnnotation(toolName, added[0].id);
        } finally {
          suppressLabelHistoryRef.current = false;
        }
      }

      onAnnotationsChange(addToolNameToAnnotationData(engine.getDataByTool()));
    },
    [disabled, engine, onAnnotationsChange],
  );

  const handleToggleSmartSelect = useCallback(() => {
    if (disabled || !onInteractivePrompt) {
      return;
    }

    setSmartSelectActive((prev) => {
      const next = !prev;
      if (next) {
        engine?.selectAnnotation(undefined, undefined);
      }
      return next;
    });
  }, [disabled, engine, onInteractivePrompt]);

  const handleAcceptPromptCandidates = useCallback(
    (candidates: InteractivePromptCandidate[]) => {
      if (!engine || disabled || candidates.length === 0) {
        return;
      }

      const grouped: Partial<Record<'polygon' | 'rect', any[]>> = {};

      candidates.forEach((cand) => {
        const targetTool: 'polygon' | 'rect' =
          cand.tool === 'rect' && config?.rect ? 'rect' : config?.polygon ? 'polygon' : cand.tool;
        const toolLabels = config?.[targetTool]?.labels ?? [];
        const resolvedLabel =
          cand.label && toolLabels.some((item: ILabel) => item.value === cand.label)
            ? cand.label
            : selectedLabel && toolLabels.some((item: ILabel) => item.value === selectedLabel.value)
            ? selectedLabel.value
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
    [addAnnotations, config, disabled, engine, selectedLabel],
  );

  // Copy selected annotation (Ctrl+C / Cmd+C)
  useHotkeys(
    'ctrl+c, meta+c',
    (e) => {
      if (window.getSelection()?.toString()) {
        return;
      }

      const selected = engine?.getSelectedAnnotation();
      const activeToolName = engine?.activeToolName;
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
    [engine, disabled, attributeModalOpen, smartSelectActive],
  );

  // Paste copied annotation with subtle offset (Ctrl+V / Cmd+V)
  useHotkeys(
    'ctrl+v, meta+v',
    (e) => {
      const clip = clipboardRef.current;
      if (!clip || !engine) {
        return;
      }

      if (
        typeof requestEdit === 'function' &&
        !requestEdit('create', { toolName: clip.tool, label: (clip.data as any).label })
      ) {
        return;
      }

      e.preventDefault();
      clip.pasteCount += 1;
      const offset = 16 * clip.pasteCount;
      const meta = engine.getImageMeta();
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
    [addAnnotations, engine, disabled, attributeModalOpen, smartSelectActive, requestEdit],
  );

  useImperativeHandle(ref, () => ({
    getAnnotations: () => {
      const result: Partial<Record<AllAnnotationType, AnnotationData[] | GlobalAnnotation[]>> = {};

      Object.values(annotationsWithGlobal).forEach((item) => {
        // @ts-ignore
        // eslint-disable-next-line no-unused-vars, @typescript-eslint/no-unused-vars
        const { visible, tool, ...rest } = item;
        const _toolName = tool || (item as GlobalAnnotation).type;

        if (!result[_toolName]) {
          result[_toolName] = [];
        }

        result![_toolName]!.push(rest as any);
      });

      return result;
    },
    getSample: () => currentSample,

    getEngine: () => engine,

    addAnnotations,
  }));

  const annotationContextValue = useMemo(
    () => ({
      annotationsWithGlobal,
      sortedImageAnnotations,
      selectedAnnotation,
      allAnnotationsMapping: annotationsMapping,
      onAnnotationChange,
      onAnnotationsChange,
      onAnnotationRemove,
      onAnnotationsRemove,
      onAnnotationClear,
      orderVisible,
      disabled,
      preAnnotationsWithGlobal: preAnnotations,
      onOrderVisibleChange,
    }),
    [
      annotationsWithGlobal,
      sortedImageAnnotations,
      selectedAnnotation,
      annotationsMapping,
      onAnnotationChange,
      onAnnotationsChange,
      onAnnotationRemove,
      onAnnotationsRemove,
      onAnnotationClear,
      orderVisible,
      preAnnotations,
      disabled,
      onOrderVisibleChange,
    ],
  );

  const toolContextValue = useMemo(
    () => ({
      engine: engine!,
      currentTool,
      config,
      selectedLabel,
      memorizeToolLabel,
      requestEdit,
      onLabelChange,
      tools,
      globalToolConfig,
      labelMapping: labelMappingByTool,
      preLabelMapping: preLabelsMappingByTool,
      labels,
      attributeModalOpen,
      setAttributeModalOpen,
      smartSelectEnabled: Boolean(onInteractivePrompt),
      smartSelectActive,
      onToggleSmartSelect: handleToggleSmartSelect,
    }),
    [
      engine,
      currentTool,
      config,
      selectedLabel,
      requestEdit,
      onLabelChange,
      tools,
      globalToolConfig,
      labelMappingByTool,
      preLabelsMappingByTool,
      labels,
      attributeModalOpen,
      setAttributeModalOpen,
      onInteractivePrompt,
      smartSelectActive,
      handleToggleSmartSelect,
    ],
  );

  const historyContextValue = useMemo(
    () => ({
      redo,
      undo,
      pastRef,
      futureRef,
    }),
    [futureRef, pastRef, redo, undo],
  );

  const sampleContextValue = useMemo(() => {
    return {
      currentSample,
      samples,
      onSampleSelect,
    };
  }, [currentSample, onSampleSelect, samples]);

  const attributeSide = useMemo(() => {
    return typeof renderAttributes === 'function' ? renderAttributes() : <AttributePanel />;
  }, [renderAttributes]);

  return (
    <SampleContext.Provider value={sampleContextValue}>
      <AnnotationContext.Provider value={annotationContextValue}>
        <ToolContext.Provider value={toolContextValue}>
          <HistoryContext.Provider value={historyContextValue}>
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
                      onExit={() => setSmartSelectActive(false)}
                    />
                  )}
                  <Footer />
                </ContentMid>
                {attributeSide}
              </Content>
            </Wrapper>
          </HistoryContext.Provider>
        </ToolContext.Provider>
      </AnnotationContext.Provider>
    </SampleContext.Provider>
  );
}

export const Annotator = forwardRef<AnnotatorRef, ImageAnnotatorProps>(ForwardAnnotator);
