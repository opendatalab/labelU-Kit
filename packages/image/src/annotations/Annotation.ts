import type { Line } from '../shapes';
import type { BasicImageAnnotation, ToolName } from '../interface';
import { Group } from '../shapes/Group';
import { monitor } from '../singletons';
import { DEFAULT_LABEL_COLOR } from '../constant';
import { DomPortal } from '../core/DomPortal';
import { EInternalEvent } from '../enums/internalEvent.enum';
import type { EngineContext } from '../core/EngineContext';
import { getActiveEngineContext } from '../core/EngineContext';
import type { TextLabelSpec } from '../renderer/types';

// TODO: 去除本类的any
export interface AnnotationParams<Data extends BasicImageAnnotation, Style> {
  id: string;
  data: Data;
  name: ToolName;
  style: Style;
  hoveredStyle?: Style | ((style: Style) => Style);

  /**
   * 是否显示标注顺序
   *
   * @default false
   */
  showOrder: boolean;
  onMove?: (e: MouseEvent, annotation: any) => void;
  onMoveEnd?: (e: MouseEvent, annotation: any) => void;
  onPick?: (e: MouseEvent, annotation: any) => void;
}

export interface TextPositionParams {
  shape: Line;
  container: HTMLElement;
  isAboveLine: boolean;
}

export interface TextPositionSizeParams {
  shape: Line;
  size: { width: number; height: number };
  isAboveLine: boolean;
}

export interface TextPosition {
  x: number;
  y: number;
  rotate: number;
}

export class Annotation<Data extends BasicImageAnnotation, Style> {
  protected _context: EngineContext | null = getActiveEngineContext();

  public id: string;

  public doms: DomPortal[] = [];

  /**
   * 声明式只读标签与属性文本描述（由 WebGL2 TextAtlasPass / Canvas2DBackend 统一渲染，零 DOM 回流）
   */
  public textLabels: TextLabelSpec[] = [];

  public data: Data;

  public name: ToolName;

  public style: Style;

  public group: Group;

  public hoveredStyle?: Style | ((style: Style) => Style);

  public showOrder: boolean = false;

  public labelColor: string = DEFAULT_LABEL_COLOR;

  public strokeColor: string = DEFAULT_LABEL_COLOR;

  private static _defaultStrokeOpacity = 0.9;

  private static _defaultFillOpacity = 0.7;

  private static _defaultStrokeWidth = 2;

  static get strokeOpacity() {
    return getActiveEngineContext()?.strokeOpacity ?? Annotation._defaultStrokeOpacity;
  }

  static set strokeOpacity(value: number) {
    const ctx = getActiveEngineContext();
    if (ctx) {
      ctx.strokeOpacity = value;
    } else {
      Annotation._defaultStrokeOpacity = value;
    }
  }

  static get fillOpacity() {
    return getActiveEngineContext()?.fillOpacity ?? Annotation._defaultFillOpacity;
  }

  static set fillOpacity(value: number) {
    const ctx = getActiveEngineContext();
    if (ctx) {
      ctx.fillOpacity = value;
    } else {
      Annotation._defaultFillOpacity = value;
    }
  }

  static get strokeWidth() {
    return getActiveEngineContext()?.strokeWidth ?? Annotation._defaultStrokeWidth;
  }

  static set strokeWidth(value: number) {
    const ctx = getActiveEngineContext();
    if (ctx) {
      ctx.strokeWidth = value;
    } else {
      Annotation._defaultStrokeWidth = value;
    }
  }

  static minOffsetDistance = 14;

  static rotationThreshold = 90;

  static calculateTextPositionByCoords(
    start: { x: number; y: number },
    end: { x: number; y: number },
    size: { width: number; height: number },
    isAboveLine: boolean,
  ): TextPosition {
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const rotate = angle * (180 / Math.PI);
    const centerX = (start.x + end.x) / 2;
    const centerY = (start.y + end.y) / 2;

    // 根据角度决定偏移方向
    let perpendicularAngle: number;
    if (Math.abs(rotate) <= Annotation.rotationThreshold) {
      perpendicularAngle = isAboveLine ? angle + Math.PI / 2 : angle - Math.PI / 2;
    } else {
      perpendicularAngle = isAboveLine ? angle - Math.PI / 2 : angle + Math.PI / 2;
    }

    const offsetDistance = Annotation.minOffsetDistance;
    const x = centerX + Math.cos(perpendicularAngle) * offsetDistance - size.width / 2;
    const y = centerY + Math.sin(perpendicularAngle) * offsetDistance - size.height / 2;

    // 根据角度调整旋转，确保文字始终可读
    let finalRotate = rotate;
    if (Math.abs(rotate) > Annotation.rotationThreshold) {
      finalRotate = rotate + 180;
    }

    return { x, y, rotate: finalRotate };
  }

  static calculateTextPositionBySize({ shape, size, isAboveLine }: TextPositionSizeParams): TextPosition {
    return Annotation.calculateTextPositionByCoords(
      shape.dynamicCoordinate[0],
      shape.dynamicCoordinate[1],
      size,
      isAboveLine,
    );
  }

  static calculateTextPosition({ shape, container, isAboveLine }: TextPositionParams): TextPosition {
    return Annotation.calculateTextPositionBySize({
      shape,
      size: { width: container.clientWidth, height: container.clientHeight },
      isAboveLine,
    });
  }

  static createLineTextLabel(params: {
    id: string;
    orderPrefix?: string;
    text: string;
    backgroundColor: string;
    isAboveLine: boolean;
    order: number;
    visible: boolean;
    bindShape: Line;
    maxWidth?: number;
  }): TextLabelSpec {
    return {
      id: params.id,
      orderPrefix: params.orderPrefix,
      text: params.text,
      backgroundColor: params.backgroundColor,
      textColor: '#fff',
      fontSize: 12,
      maxWidth: params.maxWidth ?? 0,
      paddingX: 3,
      paddingY: 1,
      opacity: params.visible ? 1 : 0,
      visible: params.visible,
      order: params.order,
      onTop: false,
      bindShape: params.bindShape,
      getScreenPosition: (shape, size, viewOffset, viewScale) => {
        const raw = shape.rawCoordinate;
        return Annotation.calculateTextPositionByCoords(
          { x: viewOffset.x + raw[0].x * viewScale, y: viewOffset.y + raw[0].y * viewScale },
          { x: viewOffset.x + raw[1].x * viewScale, y: viewOffset.y + raw[1].y * viewScale },
          size,
          params.isAboveLine,
        );
      },
      getPosition: (shape, size) =>
        Annotation.calculateTextPositionBySize({
          shape: shape as Line,
          size,
          isAboveLine: params.isAboveLine,
        }),
    };
  }

  static createTextDomPortal(
    content: string,
    isAboveLine: boolean,
    order: number,
    bindShape: Line,
    style?: Record<string, string>,
  ): DomPortal {
    return new DomPortal({
      content,
      getPosition: (shape, container) =>
        Annotation.calculateTextPosition({ shape: shape as Line, container, isAboveLine }),
      order,
      preventPointerEvents: true,
      bindShape,
      style,
    });
  }

  protected _isHovered = false;

  public get isHovered() {
    return this._isHovered;
  }

  constructor({ id, data, style, hoveredStyle, showOrder, name }: AnnotationParams<Data, Style>) {
    this.id = id;
    this.data = data;
    this.style = style;
    this.hoveredStyle = hoveredStyle;
    this.showOrder = showOrder;
    this.name = name;
    this.group = new Group(id, data.order, false, false);

    // 建立order和id的映射关系
    (this._context?.monitor ?? monitor)?.setOrderIndexedAnnotationIds(data.order, id);

    this.group.on(EInternalEvent.MouseOver, this.__handleMouseOver);
    this.group.on(EInternalEvent.MouseOut, this.__handleMouseOut);
  }

  private __handleMouseOver = () => {
    if (this._isHovered) {
      return;
    }
    this._isHovered = true;
    this.doms.forEach((dom) => dom.toTop());
    if (this.textLabels.length > 0) {
      this.textLabels.forEach((label) => {
        label.onTop = true;
      });
      this._context?.markDirty({ static: true });
    }
  };

  private __handleMouseOut = () => {
    if (!this._isHovered) {
      return;
    }
    this._isHovered = false;
    this.doms.forEach((dom) => dom.resetZIndex());
    if (this.textLabels.length > 0) {
      let changed = false;
      this.textLabels.forEach((label) => {
        if (label.onTop) {
          label.onTop = false;
          changed = true;
        }
      });
      if (changed) {
        this._context?.markDirty({ static: true });
      }
    }
  };

  public get bbox() {
    return this.group.bbox;
  }

  public getCenter() {
    const width = this.bbox.maxX - this.bbox.minX;
    const height = this.bbox.maxY - this.bbox.minY;

    return {
      x: this.bbox.minX + width / 2,
      y: this.bbox.minY + height / 2,
    };
  }

  public render(_ctx: CanvasRenderingContext2D) {
    this.group.render(_ctx);
  }

  public destroy() {
    this.doms.forEach((dom) => dom.destroy());
    this.doms = [];
    this.textLabels = [];
    this.data = null as any;
    this.group.destroy();
    this.group.off(EInternalEvent.MouseOver, this.__handleMouseOver);
    this.group.off(EInternalEvent.MouseOut, this.__handleMouseOut);
    this._context?.markDirty({ static: true });
  }

  protected getOrderPrefix(): string | undefined {
    return this.showOrder ? `${this.data.order} ` : undefined;
  }

  protected formatLabelText(text: string) {
    return `${this.showOrder ? `${this.data.order} ` : ''}${text}`;
  }

  protected generateLabelDom(text: string, style?: string, extra?: string) {
    return `
      <div style="color: #fff; font-size: 12px; background-color: ${this.labelColor}; padding: 1px 2px; ${
      style ?? ''
    };">
      ${this.showOrder ? this.data.order + ' ' : ''}${text}
      ${extra ?? ''}
      </div>
    `;
  }

  protected generateAttributeDom(text: string, style?: string, extra?: string) {
    return `
      <div style="color: #fff; font-size: 12px; max-width: 16em; background-color: ${
        this.labelColor
      }; padding: 1px 2px; ${style ?? ''};">
      ${text
        .split('\n')
        .map((line) => `<div>${line}</div>`)
        .join('')}
      ${extra ?? ''}
      </div>
    `;
  }
}
