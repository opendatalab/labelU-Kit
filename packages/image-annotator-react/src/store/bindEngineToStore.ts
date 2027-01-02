import type { AnnotationData, Annotator as ImageAnnotatorClass, ToolName } from '@labelu/image';
import type { ILabel } from '@labelu/interface';

import { addToolNameToAnnotationData } from './createAnnotatorStore';
import type { AnnotatorStoreApi } from './createAnnotatorStore';
import { getSortedImageAnnotations, selectCurrentLabels } from './selectors';
import type { AnnotatorCallbacks } from './types';

/**
 * 将命令式图像标注引擎的事件一次性绑定到实例级 Zustand Store。
 *
 * 所有监听器在引擎创建时注册一次、销毁时一次性解绑，通过 store.getState() 读取最新状态，
 * 彻底消除 React useEffect 闭包过期与频繁 off/on 重绑。
 */
export function bindEngineToStore(
  engine: ImageAnnotatorClass,
  store: AnnotatorStoreApi,
  getCallbacks: () => AnnotatorCallbacks,
): () => void {
  const handleToolChange = (toolName: ToolName) => {
    store.getState().setCurrentTool(toolName);
    getCallbacks().onToolChange?.(toolName);
  };

  const handleLabelChange = (labelValue: string) => {
    const state = store.getState();
    const activeTool = engine.activeToolName;

    if (labelValue === state.selectedLabel?.value && activeTool === state.currentTool) {
      return;
    }

    if (!state.suppressLabelHistory) {
      state.syncImageAnnotationsFromEngine(addToolNameToAnnotationData(engine.getDataByTool()));
    }
    const nextLabel = activeTool ? state.labelMapping[activeTool]?.[labelValue] : undefined;

    store.getState().setSelectedLabel(nextLabel);
    getCallbacks().onLabelChange?.(activeTool ?? undefined, nextLabel);
  };

  const handleAdd = (annotations: AnnotationData[], e?: MouseEvent) => {
    const state = store.getState();
    const activeTool = engine.activeToolName!;

    state.syncImageAnnotationsFromEngine(addToolNameToAnnotationData(engine.getDataByTool()));

    if (annotations?.[0]) {
      state.setSelectedAnnotation({
        ...annotations[0],
        tool: activeTool,
      });
    }

    // 标记完成后自动弹出带属性的标签编辑框
    const latest = store.getState();
    if (latest.selectedLabel) {
      latest.openAttributeModal({
        labelValue: latest.selectedLabel.value,
        e,
        labelConfig: latest.selectedLabel,
      });
    }
  };

  const handleChange = () => {
    store.getState().syncImageAnnotationsFromEngine(addToolNameToAnnotationData(engine.getDataByTool()));
  };

  const handleDelete = (annotation: AnnotationData) => {
    store.getState().removeAnnotation({ id: annotation.id });
  };

  const handleRelationDelete = (relations: AnnotationData[]) => {
    store.getState().removeAnnotations(relations.map((item) => ({ id: item.id })));
  };

  const handleAttributesChange = (annotation: AnnotationData) => {
    const activeTool = engine.activeToolName!;
    const updated = {
      ...annotation,
      tool: activeTool,
    };

    store.getState().upsertAnnotation(updated, true);
    store.getState().setSelectedAnnotation(updated);
  };

  const handleSelect = (annotation: AnnotationData, toolName: ToolName) => {
    engine.toggleAnnotationsVisibility(toolName, [annotation.id], true);
    if (annotation.label) {
      engine.setLabel(annotation.label);
    }

    const newAnnotation = {
      ...annotation,
      tool: toolName,
      visible: true,
    };

    const state = store.getState();
    state.upsertAnnotation(newAnnotation, true);
    state.setSelectedAnnotation(newAnnotation);

    const sorted = getSortedImageAnnotations(store.getState().annotationsWithGlobal);
    const idx = sorted.findIndex((item) => item.id === annotation.id);
    store.getState().setSelectedIndex(idx);
  };

  const handleUnselect = () => {
    store.getState().setSelectedAnnotation(undefined);
  };

  const handleRightClick = (e: MouseEvent, selectedId: string) => {
    if (!selectedId) {
      return;
    }

    const state = store.getState();
    const sorted = getSortedImageAnnotations(state.annotationsWithGlobal);
    const annotation = sorted.find((item) => item.id === selectedId);

    if (engine.keyboard?.Shift && annotation) {
      e.preventDefault();
      e.stopPropagation();
      const labels = selectCurrentLabels(state);
      const labelConfig: ILabel | undefined = labels.find((item) => item.value === annotation.label);

      state.openAttributeModal({
        labelValue: annotation.label,
        e,
        openModalAnyway: true,
        labelConfig,
      });
    }
  };

  const handleError = (error: { type: string; message: string; value?: any }) => {
    getCallbacks().onError?.(error);
  };

  const handleBackgroundImageLoaded = () => {
    getCallbacks().onLoad?.(engine);
  };

  engine.on('toolChange', handleToolChange);
  engine.on('labelChange', handleLabelChange);
  engine.on('add', handleAdd);
  engine.on('change', handleChange);
  engine.on('delete', handleDelete);
  engine.on('relatedRelationDelete', handleRelationDelete);
  engine.on('attributesChange', handleAttributesChange);
  engine.on('select', handleSelect);
  engine.on('unselect', handleUnselect);
  engine.on('rightClick', handleRightClick);
  engine.on('error', handleError);
  engine.on('backgroundImageLoaded', handleBackgroundImageLoaded);

  return () => {
    engine.off('toolChange', handleToolChange);
    engine.off('labelChange', handleLabelChange);
    engine.off('add', handleAdd);
    engine.off('change', handleChange);
    engine.off('delete', handleDelete);
    engine.off('relatedRelationDelete', handleRelationDelete);
    engine.off('attributesChange', handleAttributesChange);
    engine.off('select', handleSelect);
    engine.off('unselect', handleUnselect);
    engine.off('rightClick', handleRightClick);
    engine.off('error', handleError);
    engine.off('backgroundImageLoaded', handleBackgroundImageLoaded);
  };
}
