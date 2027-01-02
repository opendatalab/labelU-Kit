import type { AxisPoint } from '../shapes/Point.shape';
import type { AllShape } from '../shapes/types';

export type RenderBackendMode = 'auto' | 'webgl' | 'canvas2d';

export type ActiveBackendType = 'webgl2' | 'canvas2d';

export type ColorRGBA = [number, number, number, number];

export interface RenderDirtyFlags {
  view: boolean;
  static: boolean;
  draft: boolean;
  cursor: boolean;
}

export interface BackgroundRenderState {
  image: HTMLImageElement | null;
  backgroundColor: string;
  /** 中心坐标（逻辑屏幕坐标） */
  centerX: number;
  centerY: number;
  /** 未旋转时的屏幕绘制宽高 */
  drawWidth: number;
  drawHeight: number;
  /** 旋转角度（度） */
  rotate: number;
  /** -100 ~ 100 */
  brightness: number;
  /** -100 ~ 100 */
  contrast: number;
  /** -100 ~ 100 */
  saturation: number;
  /** 当前有效缩放比（用于 NEAREST vs LINEAR 过滤切换） */
  effectiveScale: number;
}

export interface RectRenderItem {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: ColorRGBA;
  stroke: ColorRGBA;
  strokeWidth: number;
  opacity: number;
}

export interface PointRenderItem {
  x: number;
  y: number;
  radius: number;
  fill: ColorRGBA;
  stroke: ColorRGBA;
  strokeWidth: number;
  opacity: number;
}

export interface PolylineRenderItem {
  points: AxisPoint[];
  closed?: boolean;
  stroke: ColorRGBA;
  strokeWidth: number;
  opacity: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  dashPattern?: number[];
  arrowType?: 'single' | 'double' | 'none';
  headLength?: number;
  headAngle?: number;
}

export interface PolygonFillRenderItem {
  points: AxisPoint[];
  fill: ColorRGBA;
  opacity: number;
  /** 用于缓存 earcut 三角剖分结果的稳定 key */
  cacheKey?: string;
  /** 预计算或缓存的三角形索引 */
  indices?: number[];
}

export interface TextLabelSpec {
  id: string;
  /**
   * 序号前缀（如 "123 "），与 text 拆开以复用 TextAtlas 中的标签主体与数字字形，
   * 避免海量有序标注撑爆图集引发每帧 LRU 抖动。
   */
  orderPrefix?: string;
  text: string;
  backgroundColor: string;
  textColor?: string;
  fontSize?: number;
  fontFamily?: string;
  /** 逻辑像素最大宽度（0 表示不折行） */
  maxWidth?: number;
  paddingX?: number;
  paddingY?: number;
  opacity: number;
  visible: boolean;
  order: number;
  onTop?: boolean;
  bindShape: AllShape;
  /**
   * 宿主图形原始画布尺寸，用于高密度海量标注时的屏幕尺寸 LOD 裁剪
   */
  hostOriginSize?: { width: number; height: number };
  /**
   * 快速原始坐标锚点计算（优先于 getPosition，零 dynamicCoordinate 分配）
   */
  getScreenPosition?: (
    shape: AllShape,
    size: { width: number; height: number },
    viewOffset: { x: number; y: number },
    viewScale: number,
  ) => {
    x: number;
    y: number;
    rotate?: number;
  };
  /**
   * 给定当前绑定图形和缓存的逻辑宽高 (width, height)，返回左上角 (x, y) 与旋转角度（度）
   */
  getPosition: (
    shape: AllShape,
    size: { width: number; height: number },
  ) => {
    x: number;
    y: number;
    rotate?: number;
  };
}

export interface ResolvedTextQuad {
  /** 左上角 x（逻辑坐标） */
  x: number;
  /** 左上角 y（逻辑坐标） */
  y: number;
  /** 逻辑宽度 */
  width: number;
  /** 逻辑高度 */
  height: number;
  /** 绕中心旋转角度（弧度） */
  rotateRad: number;
  opacity: number;
  /** TextAtlas 缓存条目的 key */
  cacheKey: string;
  text: string;
  backgroundColor: string;
  textColor: string;
  fontSize: number;
  fontFamily: string;
  maxWidth: number;
  paddingX: number;
  paddingY: number;
}

export interface CrossCursorRenderItem {
  x: number;
  y: number;
  stroke: ColorRGBA;
  strokeWidth: number;
  fill: ColorRGBA;
  dotRadius: number;
  opacity: number;
}

/**
 * 按渲染顺序组织的矢量批次（保证与原有 annotation.data.order 严格一致）
 */
export type DrawCommand =
  | { kind: 'rect'; item: RectRenderItem }
  | { kind: 'point'; item: PointRenderItem }
  | { kind: 'polygonFill'; item: PolygonFillRenderItem }
  | { kind: 'polyline'; item: PolylineRenderItem };

export interface RenderFrameData {
  width: number;
  height: number;
  dpr: number;
  /** 当前视图仿射变换：screen = origin * viewScale + viewOffset */
  viewOffset?: { x: number; y: number };
  viewScale?: number;
  /** 静态标注几何/样式版本号；仅在静态标注增删改或样式变化时递增，平移/缩放/光标移动保持不变 */
  staticVersion?: number;
  /** 静态命令坐标系：默认 'origin'（平移/缩放零重构与零 VBO 重传），传 'screen' 兼容直接屏幕坐标输入 */
  staticCoordinateSpace?: 'origin' | 'screen';
  /** 单帧非置顶标签最大渲染数量（默认 500，0 表示不限） */
  maxVisibleLabels?: number;
  background: BackgroundRenderState | null;
  /** 静态标注命令（按 order 排好序） */
  staticCommands: DrawCommand[];
  /** 草稿/绘制中草图/吸附点命令（位于静态层上方，屏幕坐标） */
  overlayCommands: DrawCommand[];
  /** 所有只读标签与属性文本（按 onTop、order 排序） */
  textLabels: TextLabelSpec[];
  /** 十字光标 */
  cursor: CrossCursorRenderItem | null;
  /** 如果注册了自定义 Canvas2D Cursor，提供回调兜底 */
  customCursorRender?: ((ctx: CanvasRenderingContext2D) => void) | null;
}

export interface IRenderBackend {
  readonly type: ActiveBackendType;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D | null;
  ratio: number;

  resize: (width: number, height: number) => void;
  setImage: (image: HTMLImageElement | null) => boolean;
  renderFrame: (frame: RenderFrameData) => void;
  clear: () => void;
  destroy: () => void;
}
