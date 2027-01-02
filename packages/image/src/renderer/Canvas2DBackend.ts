import { DEFAULT_BACKGROUND_COLOR } from '../constant';
import { computeArrowTriangle } from './geometry.util';
import { TextAtlas } from './TextAtlas';
import type {
  ActiveBackendType,
  BackgroundRenderState,
  CrossCursorRenderItem,
  DrawCommand,
  IRenderBackend,
  PointRenderItem,
  PolygonFillRenderItem,
  PolylineRenderItem,
  RectRenderItem,
  RenderFrameData,
  TextLabelSpec,
} from './types';

function rgbaToCss(rgba: [number, number, number, number]): string {
  const r = Math.round(rgba[0] * 255);
  const g = Math.round(rgba[1] * 255);
  const b = Math.round(rgba[2] * 255);
  const a = rgba[3];
  if (a <= 0.0001) {
    return 'transparent';
  }
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export interface Canvas2DBackendOptions {
  container: HTMLElement;
  width: number;
  height: number;
  zIndex?: number;
}

/**
 * Canvas 2D 渲染后端（WebGL2 不可用、软件渲染或图片无 CORS 时的自动降级实现）。
 * 同样使用 TextAtlas 离屏位图缓存绘制所有只读标签，彻底消除 DomPortal 强制同步回流。
 */
export class Canvas2DBackend implements IRenderBackend {
  public readonly type: ActiveBackendType = 'canvas2d';

  public readonly canvas: HTMLCanvasElement;

  public readonly ctx: CanvasRenderingContext2D | null;

  public ratio: number;

  private _width: number;

  private _height: number;

  private _textAtlas: TextAtlas;

  private _image: HTMLImageElement | null = null;

  constructor(options: Canvas2DBackendOptions) {
    this.canvas = document.createElement('canvas');
    this.ratio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this._width = options.width || options.container.clientWidth || 1;
    this._height = options.height || options.container.clientHeight || 1;
    this.ctx = this.canvas.getContext('2d');
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = false;
    }

    this._textAtlas = new TextAtlas({ dpr: this.ratio });

    this.canvas.style.position = 'absolute';
    this.canvas.style.left = '0';
    this.canvas.style.top = '0';
    this.canvas.style.zIndex = String(options.zIndex ?? 1);
    options.container.appendChild(this.canvas);

    this.resize(this._width, this._height);
  }

  public resize(width: number, height: number) {
    this.ratio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this._width = Math.max(1, width);
    this._height = Math.max(1, height);

    this.canvas.width = Math.round(this._width * this.ratio);
    this.canvas.height = Math.round(this._height * this.ratio);
    this.canvas.style.width = `${this._width}px`;
    this.canvas.style.height = `${this._height}px`;

    if (this.ctx) {
      this.ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      this.ctx.imageSmoothingEnabled = false;
    }

    this._textAtlas.setDpr(this.ratio);
  }

  public setImage(image: HTMLImageElement | null): boolean {
    this._image = image;
    return true;
  }

  public clear() {
    if (!this.ctx) {
      return;
    }
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }

  public renderFrame(frame: RenderFrameData) {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }

    this._textAtlas.beginFrame();
    this._textAtlas.setDpr(frame.dpr);

    ctx.save();
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);

    // 1. 背景色与底图
    this._renderBackground(ctx, frame.background, frame.width, frame.height);

    // 2. 静态标注命令
    for (let i = 0; i < frame.staticCommands.length; i++) {
      this._renderCommand(ctx, frame.staticCommands[i]);
    }

    // 3. 草稿 / 绘制中草图 / 吸附点
    for (let i = 0; i < frame.overlayCommands.length; i++) {
      this._renderCommand(ctx, frame.overlayCommands[i]);
    }

    // 4. 只读标签与属性文本（基于 TextAtlas，零 DOM 回流）
    this._renderTextLabels(ctx, frame.textLabels, frame.width, frame.height);

    // 5. 光标
    if (frame.customCursorRender) {
      frame.customCursorRender(ctx);
    } else if (frame.cursor) {
      this._renderCrossCursor(ctx, frame.cursor, frame.width, frame.height);
    }

    ctx.restore();
  }

  public destroy() {
    this.clear();
    this._textAtlas.destroy();
    this._image = null;
    this.canvas.remove();
  }

  private _renderBackground(
    ctx: CanvasRenderingContext2D,
    bg: BackgroundRenderState | null,
    width: number,
    height: number,
  ) {
    ctx.fillStyle = bg?.backgroundColor ?? DEFAULT_BACKGROUND_COLOR;
    ctx.fillRect(0, 0, width, height);

    const img = bg?.image ?? this._image;
    if (!bg || !img) {
      return;
    }

    ctx.save();
    ctx.translate(bg.centerX, bg.centerY);
    if (bg.rotate) {
      ctx.rotate((bg.rotate * Math.PI) / 180);
    }

    if (bg.brightness !== 0 || bg.contrast !== 0 || bg.saturation !== 0) {
      ctx.filter = `brightness(${bg.brightness + 100}%) contrast(${bg.contrast + 100}%) saturate(${
        bg.saturation + 100
      }%)`;
    }

    ctx.imageSmoothingEnabled = bg.effectiveScale < 1;
    ctx.drawImage(img, -bg.drawWidth / 2, -bg.drawHeight / 2, bg.drawWidth, bg.drawHeight);
    ctx.restore();
  }

  private _renderCommand(ctx: CanvasRenderingContext2D, cmd: DrawCommand) {
    switch (cmd.kind) {
      case 'rect':
        this._renderRect(ctx, cmd.item);
        break;
      case 'point':
        this._renderPoint(ctx, cmd.item);
        break;
      case 'polygonFill':
        this._renderPolygonFill(ctx, cmd.item);
        break;
      case 'polyline':
        this._renderPolyline(ctx, cmd.item);
        break;
    }
  }

  private _renderRect(ctx: CanvasRenderingContext2D, item: RectRenderItem) {
    if (item.opacity <= 0) {
      return;
    }
    ctx.save();
    ctx.globalAlpha = item.opacity;
    ctx.strokeStyle = rgbaToCss(item.stroke);
    ctx.fillStyle = rgbaToCss(item.fill);
    ctx.lineWidth = item.strokeWidth;
    ctx.beginPath();
    ctx.rect(item.x, item.y, item.width, item.height);
    if (item.strokeWidth > 0 && item.stroke[3] > 0) {
      ctx.stroke();
    }
    if (item.fill[3] > 0) {
      ctx.fill();
    }
    ctx.restore();
  }

  private _renderPoint(ctx: CanvasRenderingContext2D, item: PointRenderItem) {
    if (item.opacity <= 0) {
      return;
    }
    ctx.save();
    ctx.globalAlpha = item.opacity;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgbaToCss(item.stroke);
    ctx.fillStyle = rgbaToCss(item.fill);
    ctx.lineWidth = item.strokeWidth;
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2, false);
    if (item.strokeWidth > 0 && item.stroke[3] > 0) {
      ctx.stroke();
    }
    if (item.fill[3] > 0) {
      ctx.fill();
    }
    ctx.restore();
  }

  private _renderPolygonFill(ctx: CanvasRenderingContext2D, item: PolygonFillRenderItem) {
    if (item.opacity <= 0 || item.fill[3] <= 0 || item.points.length < 3) {
      return;
    }
    ctx.save();
    ctx.globalAlpha = item.opacity;
    ctx.fillStyle = rgbaToCss(item.fill);
    ctx.beginPath();
    ctx.moveTo(item.points[0].x, item.points[0].y);
    for (let i = 1; i < item.points.length; i++) {
      ctx.lineTo(item.points[i].x, item.points[i].y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private _renderPolyline(ctx: CanvasRenderingContext2D, item: PolylineRenderItem) {
    if (item.opacity <= 0 || item.points.length < 2) {
      return;
    }
    const strokeCss = rgbaToCss(item.stroke);
    ctx.save();
    ctx.globalAlpha = item.opacity;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = strokeCss;
    ctx.lineWidth = item.strokeWidth;

    if (item.lineStyle === 'dashed') {
      ctx.setLineDash(item.dashPattern && item.dashPattern.length > 0 ? item.dashPattern : [5, 5]);
    } else if (item.lineStyle === 'dotted') {
      ctx.setLineDash([2, 2]);
    } else {
      ctx.setLineDash([]);
    }

    if (item.strokeWidth > 0 && item.stroke[3] > 0) {
      ctx.beginPath();
      ctx.moveTo(item.points[0].x, item.points[0].y);
      for (let i = 1; i < item.points.length; i++) {
        ctx.lineTo(item.points[i].x, item.points[i].y);
      }
      if (item.closed) {
        ctx.closePath();
      }
      ctx.stroke();
    }

    if ((item.arrowType === 'single' || item.arrowType === 'double') && item.points.length >= 2) {
      const headLen = item.headLength ?? 15;
      const headAngle = item.headAngle ?? Math.PI / 6;
      const pStart = item.points[0];
      const pEnd = item.points[item.points.length - 1];

      ctx.fillStyle = strokeCss;
      const drawArrow = (a: { x: number; y: number }, b: { x: number; y: number }) => {
        const tri = computeArrowTriangle(a, b, headLen, headAngle);
        if (!tri) {
          return;
        }
        ctx.beginPath();
        ctx.moveTo(tri[0].x, tri[0].y);
        ctx.lineTo(tri[1].x, tri[1].y);
        ctx.lineTo(tri[2].x, tri[2].y);
        ctx.closePath();
        ctx.fill();
      };

      drawArrow(pStart, pEnd);
      if (item.arrowType === 'double') {
        drawArrow(pEnd, pStart);
      }
    }

    ctx.restore();
  }

  private _renderTextLabels(
    ctx: CanvasRenderingContext2D,
    labels: TextLabelSpec[],
    viewWidth: number,
    viewHeight: number,
  ) {
    for (let i = 0; i < labels.length; i++) {
      const spec = labels[i];
      if (!spec.visible || spec.opacity <= 0 || !spec.text) {
        continue;
      }

      const entry = this._textAtlas.getOrCreate({
        text: spec.text,
        backgroundColor: spec.backgroundColor,
        textColor: spec.textColor,
        fontSize: spec.fontSize,
        fontFamily: spec.fontFamily,
        maxWidth: spec.maxWidth,
        paddingX: spec.paddingX,
        paddingY: spec.paddingY,
      });

      if (!entry) {
        continue;
      }

      const page = this._textAtlas.getPage(entry.pageIndex);
      if (!page) {
        continue;
      }

      const pos = spec.getPosition(spec.bindShape, {
        width: entry.logicalWidth,
        height: entry.logicalHeight,
      });

      // 视口剔除（考虑旋转余量）
      const diag = Math.hypot(entry.logicalWidth, entry.logicalHeight);
      if (pos.x + diag < 0 || pos.y + diag < 0 || pos.x - diag > viewWidth || pos.y - diag > viewHeight) {
        continue;
      }

      ctx.save();
      ctx.globalAlpha = spec.opacity;
      if (pos.rotate) {
        const cx = pos.x + entry.logicalWidth / 2;
        const cy = pos.y + entry.logicalHeight / 2;
        ctx.translate(cx, cy);
        ctx.rotate((pos.rotate * Math.PI) / 180);
        ctx.drawImage(
          page.canvas,
          entry.atlasX,
          entry.atlasY,
          entry.atlasW,
          entry.atlasH,
          -entry.logicalWidth / 2,
          -entry.logicalHeight / 2,
          entry.logicalWidth,
          entry.logicalHeight,
        );
      } else {
        ctx.drawImage(
          page.canvas,
          entry.atlasX,
          entry.atlasY,
          entry.atlasW,
          entry.atlasH,
          Math.round(pos.x),
          Math.round(pos.y),
          entry.logicalWidth,
          entry.logicalHeight,
        );
      }
      ctx.restore();
    }
  }

  private _renderCrossCursor(
    ctx: CanvasRenderingContext2D,
    cursor: CrossCursorRenderItem,
    width: number,
    height: number,
  ) {
    if (!cursor.x && !cursor.y) {
      return;
    }

    const dpr = this.ratio || 1;
    const halfW = cursor.strokeWidth * 0.5;
    const snapEdge = (v: number) => Math.round(v * dpr) / dpr;
    const vx0 = snapEdge(cursor.x - halfW);
    const vx1 = Math.max(vx0 + 1 / dpr, snapEdge(cursor.x + halfW));
    const hy0 = snapEdge(cursor.y - halfW);
    const hy1 = Math.max(hy0 + 1 / dpr, snapEdge(cursor.y + halfW));

    ctx.save();
    ctx.globalAlpha = cursor.opacity;
    ctx.fillStyle = rgbaToCss(cursor.stroke);
    ctx.fillRect(vx0, 0, vx1 - vx0, height);
    ctx.fillRect(0, hy0, width, hy1 - hy0);

    ctx.fillStyle = rgbaToCss(cursor.fill);
    ctx.beginPath();
    ctx.arc((vx0 + vx1) * 0.5, (hy0 + hy1) * 0.5, cursor.dotRadius, 0, Math.PI * 2, false);
    ctx.fill();
    ctx.restore();
  }
}
