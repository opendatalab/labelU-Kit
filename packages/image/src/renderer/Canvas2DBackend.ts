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

const ZERO_OFFSET = { x: 0, y: 0 };
const LABEL_LOD_DENSE_THRESHOLD = 200;
const LABEL_LOD_MIN_SCREEN_PX = 20;
const LABEL_COARSE_CULL_MARGIN = 256;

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

    const viewOffset = frame.viewOffset ?? ZERO_OFFSET;
    const viewScale = frame.viewScale ?? 1;
    const staticOrigin = (frame.staticCoordinateSpace ?? 'screen') === 'origin';
    const staticOx = staticOrigin ? viewOffset.x : 0;
    const staticOy = staticOrigin ? viewOffset.y : 0;
    const staticScale = staticOrigin ? viewScale : 1;

    // 2. 静态标注命令（支持 origin 坐标系变换与视口裁剪）
    for (let i = 0; i < frame.staticCommands.length; i++) {
      this._renderCommand(ctx, frame.staticCommands[i], staticOx, staticOy, staticScale, frame.width, frame.height);
    }

    // 3. 草稿 / 绘制中草图 / 吸附点（屏幕坐标）
    for (let i = 0; i < frame.overlayCommands.length; i++) {
      this._renderCommand(ctx, frame.overlayCommands[i], 0, 0, 1, frame.width, frame.height);
    }

    // 4. 只读标签与属性文本（基于 TextAtlas 序号拆分子图 + 视口/密度 LOD，零 DOM 回流）
    this._renderTextLabels(
      ctx,
      frame.textLabels,
      frame.width,
      frame.height,
      frame.dpr,
      viewOffset,
      viewScale,
      frame.maxVisibleLabels ?? 500,
    );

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

  private _renderCommand(
    ctx: CanvasRenderingContext2D,
    cmd: DrawCommand,
    ox: number,
    oy: number,
    scale: number,
    viewWidth: number,
    viewHeight: number,
  ) {
    switch (cmd.kind) {
      case 'rect':
        this._renderRect(ctx, cmd.item, ox, oy, scale, viewWidth, viewHeight);
        break;
      case 'point':
        this._renderPoint(ctx, cmd.item, ox, oy, scale, viewWidth, viewHeight);
        break;
      case 'polygonFill':
        this._renderPolygonFill(ctx, cmd.item, ox, oy, scale);
        break;
      case 'polyline':
        this._renderPolyline(ctx, cmd.item, ox, oy, scale);
        break;
    }
  }

  private _renderRect(
    ctx: CanvasRenderingContext2D,
    item: RectRenderItem,
    ox: number,
    oy: number,
    scale: number,
    viewWidth: number,
    viewHeight: number,
  ) {
    if (item.opacity <= 0) {
      return;
    }
    const sx = ox + item.x * scale;
    const sy = oy + item.y * scale;
    const sw = item.width * scale;
    const sh = item.height * scale;
    const pad = item.strokeWidth + 2;
    if (sx + sw + pad < 0 || sy + sh + pad < 0 || sx - pad > viewWidth || sy - pad > viewHeight) {
      return;
    }
    ctx.save();
    ctx.globalAlpha = item.opacity;
    ctx.strokeStyle = rgbaToCss(item.stroke);
    ctx.fillStyle = rgbaToCss(item.fill);
    ctx.lineWidth = item.strokeWidth;
    ctx.beginPath();
    ctx.rect(sx, sy, sw, sh);
    if (item.strokeWidth > 0 && item.stroke[3] > 0) {
      ctx.stroke();
    }
    if (item.fill[3] > 0) {
      ctx.fill();
    }
    ctx.restore();
  }

  private _renderPoint(
    ctx: CanvasRenderingContext2D,
    item: PointRenderItem,
    ox: number,
    oy: number,
    scale: number,
    viewWidth: number,
    viewHeight: number,
  ) {
    if (item.opacity <= 0) {
      return;
    }
    const sx = ox + item.x * scale;
    const sy = oy + item.y * scale;
    const pad = item.radius + item.strokeWidth + 2;
    if (sx + pad < 0 || sy + pad < 0 || sx - pad > viewWidth || sy - pad > viewHeight) {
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
    ctx.arc(sx, sy, item.radius, 0, Math.PI * 2, false);
    if (item.strokeWidth > 0 && item.stroke[3] > 0) {
      ctx.stroke();
    }
    if (item.fill[3] > 0) {
      ctx.fill();
    }
    ctx.restore();
  }

  private _renderPolygonFill(
    ctx: CanvasRenderingContext2D,
    item: PolygonFillRenderItem,
    ox: number,
    oy: number,
    scale: number,
  ) {
    if (item.opacity <= 0 || item.fill[3] <= 0 || item.points.length < 3) {
      return;
    }
    ctx.save();
    ctx.globalAlpha = item.opacity;
    ctx.fillStyle = rgbaToCss(item.fill);
    ctx.beginPath();
    ctx.moveTo(ox + item.points[0].x * scale, oy + item.points[0].y * scale);
    for (let i = 1; i < item.points.length; i++) {
      ctx.lineTo(ox + item.points[i].x * scale, oy + item.points[i].y * scale);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private _renderPolyline(
    ctx: CanvasRenderingContext2D,
    item: PolylineRenderItem,
    ox: number,
    oy: number,
    scale: number,
  ) {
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
      ctx.moveTo(ox + item.points[0].x * scale, oy + item.points[0].y * scale);
      for (let i = 1; i < item.points.length; i++) {
        ctx.lineTo(ox + item.points[i].x * scale, oy + item.points[i].y * scale);
      }
      if (item.closed) {
        ctx.closePath();
      }
      ctx.stroke();
    }

    if ((item.arrowType === 'single' || item.arrowType === 'double') && item.points.length >= 2) {
      const headLen = item.headLength ?? 15;
      const headAngle = item.headAngle ?? Math.PI / 6;
      const p0 = item.points[0];
      const pN = item.points[item.points.length - 1];
      const pStart = { x: ox + p0.x * scale, y: oy + p0.y * scale };
      const pEnd = { x: ox + pN.x * scale, y: oy + pN.y * scale };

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
    dpr: number,
    viewOffset: { x: number; y: number },
    viewScale: number,
    maxVisibleLabels: number,
  ) {
    const denseMode = labels.length > LABEL_LOD_DENSE_THRESHOLD;
    let renderedNormal = 0;

    for (let i = 0; i < labels.length; i++) {
      const spec = labels[i];
      if (!spec.visible || spec.opacity <= 0 || (!spec.text && !spec.orderPrefix)) {
        continue;
      }

      if (!spec.onTop && maxVisibleLabels > 0 && renderedNormal >= maxVisibleLabels) {
        continue;
      }

      if (denseMode && !spec.onTop && spec.hostOriginSize) {
        const sw = spec.hostOriginSize.width * viewScale;
        const sh = spec.hostOriginSize.height * viewScale;
        if (Math.max(sw, sh) < LABEL_LOD_MIN_SCREEN_PX) {
          continue;
        }
      }

      const ob = spec.bindShape?.originBBox;
      if (ob) {
        const sx0 = viewOffset.x + ob.minX * viewScale;
        const sy0 = viewOffset.y + ob.minY * viewScale;
        const sx1 = viewOffset.x + ob.maxX * viewScale;
        const sy1 = viewOffset.y + ob.maxY * viewScale;
        if (
          sx1 + LABEL_COARSE_CULL_MARGIN < 0 ||
          sy1 + LABEL_COARSE_CULL_MARGIN < 0 ||
          sx0 - LABEL_COARSE_CULL_MARGIN > viewWidth ||
          sy0 - LABEL_COARSE_CULL_MARGIN > viewHeight
        ) {
          continue;
        }
      }

      const resolved = this._textAtlas.resolveLabelEntries({
        text: spec.text,
        orderPrefix: spec.orderPrefix,
        backgroundColor: spec.backgroundColor,
        textColor: spec.textColor,
        fontSize: spec.fontSize,
        fontFamily: spec.fontFamily,
        maxWidth: spec.maxWidth,
        paddingX: spec.paddingX,
        paddingY: spec.paddingY,
      });

      if (!resolved) {
        continue;
      }

      const { entries, totalWidth, height } = resolved;
      const pos = spec.getScreenPosition
        ? spec.getScreenPosition(spec.bindShape, { width: totalWidth, height }, viewOffset, viewScale)
        : spec.getPosition(spec.bindShape, { width: totalWidth, height });

      // 视口剔除（考虑旋转余量）
      const diag = Math.hypot(totalWidth, height);
      if (pos.x + diag < 0 || pos.y + diag < 0 || pos.x - diag > viewWidth || pos.y - diag > viewHeight) {
        continue;
      }

      if (!spec.onTop) {
        renderedNormal += 1;
      }

      ctx.save();
      ctx.globalAlpha = spec.opacity;
      if (pos.rotate) {
        const cx = pos.x + totalWidth / 2;
        const cy = pos.y + height / 2;
        ctx.translate(cx, cy);
        ctx.rotate((pos.rotate * Math.PI) / 180);
        let localX = -totalWidth / 2;
        for (let eIdx = 0; eIdx < entries.length; eIdx++) {
          const entry = entries[eIdx];
          const page = this._textAtlas.getPage(entry.pageIndex);
          if (page) {
            ctx.drawImage(
              page.canvas,
              entry.atlasX,
              entry.atlasY,
              entry.atlasW,
              entry.atlasH,
              localX,
              -entry.logicalHeight / 2,
              entry.logicalWidth,
              entry.logicalHeight,
            );
          }
          localX += entry.logicalWidth;
        }
      } else {
        let cursorX = Math.round(pos.x * dpr) / dpr;
        const baseY = Math.round(pos.y * dpr) / dpr;
        for (let eIdx = 0; eIdx < entries.length; eIdx++) {
          const entry = entries[eIdx];
          const page = this._textAtlas.getPage(entry.pageIndex);
          if (page) {
            ctx.drawImage(
              page.canvas,
              entry.atlasX,
              entry.atlasY,
              entry.atlasW,
              entry.atlasH,
              cursorX,
              baseY,
              entry.logicalWidth,
              entry.logicalHeight,
            );
          }
          cursorX += entry.logicalWidth;
        }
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
