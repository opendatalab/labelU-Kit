import type { AnnotationData, Annotator as ImageAnnotatorClass, EditType, ToolName } from '@labelu/image';
import type {
  Attribute,
  EnumerableAttribute,
  ILabel,
  TagAnnotationType,
  TextAnnotationType,
  TextAttribute,
} from '@labelu/interface';
import type { DraggableModalRef } from '@labelu/components-react';

import type {
  AllAnnotationMapping,
  AllAnnotationType,
  AnnotationDataInUI,
  AnnotationWithTool,
  GlobalAnnotation,
} from '../context/annotation.context';
import type { ImageSample } from '../context/sample.context';
import type { GlobalToolConfig } from '../context/tool.context';
import type { ImageAnnotatorOptions } from '../hooks/useImageAnnotator';

export type PreAnnotationLabels = Partial<
  Record<ToolName | TextAnnotationType | TagAnnotationType, ILabel[] | TextAttribute[] | EnumerableAttribute[]>
>;

export type PreAnnotations = Partial<
  Record<ToolName | TextAnnotationType | TagAnnotationType, AnnotationData[] | GlobalAnnotation[]>
>;

export type RequestEditFn = (
  type: EditType,
  payload: { toolName: ToolName; label?: string; modifiedProperty?: string },
) => boolean;

export interface OpenAttributeModalParams {
  labelValue: string | undefined;
  e?: MouseEvent | React.MouseEvent;
  labelConfig?: ILabel;
  /** 无论是否有标签属性，都打开编辑弹框 */
  openModalAnyway?: boolean;
}

export interface AnnotatorCallbacks {
  onError?: (error: { type: string; message: string; value?: any }) => void;
  onLoad?: (engine: ImageAnnotatorClass) => void;
  onLabelChange?: (toolName: ToolName | undefined, label: ILabel | undefined) => void;
  onToolChange?: (toolName: ToolName) => void;
}

export interface SyncPropsPayload {
  samples: ImageSample[];
  editingSample?: ImageSample;
  config?: ImageAnnotatorOptions & Partial<GlobalToolConfig>;
  preAnnotationLabels?: PreAnnotationLabels;
  preAnnotations?: PreAnnotations;
  disabled?: boolean;
  maxHistoryCount: number;
  selectedTool?: ToolName;
  selectedLabel?: string;
  requestEdit?: RequestEditFn;
  onLabelChange?: (toolName: ToolName | undefined, label: ILabel | undefined) => void;
  smartSelectEnabled?: boolean;
}

export interface AnnotatorStoreState {
  // ---- engine ----
  engine: ImageAnnotatorClass | null;

  // ---- sample ----
  samples: ImageSample[];
  currentSample: ImageSample | undefined;

  // ---- tool & config ----
  config: (ImageAnnotatorOptions & Partial<GlobalToolConfig>) | undefined;
  preAnnotationLabels: PreAnnotationLabels | undefined;
  preAnnotations: PreAnnotations | undefined;
  tools: ToolName[];
  globalToolConfig: GlobalToolConfig;
  labelMapping: Record<ToolName, Record<string, ILabel>>;
  preLabelMapping: Record<ToolName | 'text' | 'tag', Record<string, ILabel | TextAttribute | EnumerableAttribute>>;
  currentTool: ToolName | undefined;
  selectedLabel: ILabel | undefined;
  memorizeToolLabel: Partial<Record<ToolName, Attribute>>;
  requestEdit: RequestEditFn | undefined;
  onLabelChangeCallback: ((toolName: ToolName | undefined, label: ILabel | undefined) => void) | undefined;
  disabled: boolean;

  // ---- annotation ----
  annotationsWithGlobal: AllAnnotationMapping;
  allAnnotationsMapping: AllAnnotationMapping;
  selectedAnnotationId: string | undefined;
  selectedAnnotationFallback: AnnotationDataInUI | undefined;
  selectedIndex: number;
  orderVisible: boolean;

  // ---- history ----
  past: AllAnnotationMapping[];
  future: AllAnnotationMapping[];
  maxHistory: number;
  canUndo: boolean;
  canRedo: boolean;

  // ---- ui ----
  attributeModalOpen: boolean;
  attributePanelCollapsed: boolean;
  attributeModalRef: DraggableModalRef | null;
  smartSelectEnabled: boolean;
  smartSelectActive: boolean;
  suppressLabelHistory: boolean;
}

export interface AnnotatorStoreActions {
  // ---- lifecycle & prop sync ----
  setEngine: (engine: ImageAnnotatorClass | null) => void;
  syncFromProps: (payload: SyncPropsPayload) => void;

  // ---- sample ----
  selectSample: (sample: ImageSample) => void;

  // ---- tool & label ----
  setCurrentTool: (tool: ToolName | undefined) => void;
  setSelectedLabel: (label: ILabel | undefined) => void;
  selectLabel: (label: ILabel) => void;
  memorizeLabelForTool: (tool: ToolName, label: Attribute) => void;

  // ---- annotation mutations ----
  upsertAnnotation: (annotation: AnnotationWithTool, skipHistory?: boolean) => void;
  upsertAnnotations: (annotations: AnnotationWithTool[], skipHistory?: boolean) => void;
  syncImageAnnotationsFromEngine: (annotations: AnnotationDataInUI[], skipHistory?: boolean) => void;
  removeAnnotation: (annotation: AnnotationWithTool | { id: string; tool?: AllAnnotationType }) => void;
  removeAnnotations: (annotations: (AnnotationWithTool | { id: string })[]) => void;
  clearAnnotations: () => void;
  setSelectedAnnotation: (annotation: AnnotationDataInUI | undefined) => void;
  setSelectedIndex: (index: number) => void;
  setOrderVisible: (visible: boolean) => void;

  // ---- history ----
  undo: () => void;
  redo: () => void;
  resetHistory: (initial?: AllAnnotationMapping) => void;

  // ---- ui ----
  setAttributeModalOpen: (open: boolean) => void;
  setAttributePanelCollapsed: (collapsed: boolean) => void;
  toggleAttributePanelCollapsed: () => void;
  setAttributeModalRef: (ref: DraggableModalRef | null) => void;
  openAttributeModal: (params: OpenAttributeModalParams) => void;
  setSmartSelectActive: (active: boolean) => void;
  toggleSmartSelect: () => void;
  setSuppressLabelHistory: (suppress: boolean) => void;
}

export type AnnotatorStore = AnnotatorStoreState & AnnotatorStoreActions;
