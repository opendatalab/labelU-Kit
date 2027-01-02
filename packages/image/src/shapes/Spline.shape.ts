import cloneDeep from 'lodash.clonedeep';
import type { BBox } from 'rbush';

import { Shape } from './Shape';
import type { AxisPoint } from './Point.shape';
import type { LineParams, LineStyle } from './Line.shape';
import { getFallbackAxisInstance } from '../core/EngineContext';
import { DEFAULT_LABEL_COLOR } from '../constant';
import { computeCubicBezierBBox, getMinDistanceToPolyline, tessellateCubicBezier } from '../renderer/geometry.util';

export interface CurveParams extends LineParams {
  controlPoints: [AxisPoint, AxisPoint];
}

export class Spline extends Shape<LineStyle> {
  /**
   * 曲线命中屏幕像素容差（与缩放无关）
   */
  static DISTANCE_THRESHOLD = 4 as const;

  static DEFAULT_STYLE: Required<LineStyle> = {
    stroke: DEFAULT_LABEL_COLOR,
    strokeWidth: 2,
    opacity: 1,
    lineStyle: 'solid',
    dashPattern: [],
    arrowType: 'none',
    headLength: 10,
    headAngle: 30,
  };

  private _rawControlPoints: [AxisPoint, AxisPoint];

  private _controlPoints: [AxisPoint, AxisPoint];

  private _dynamicControlPoints: [AxisPoint, AxisPoint];

  private _cachedCtrlAxisVersion = -1;

  private _cachedCtrlGeomVersion = -1;

  private _cachedPolyline: AxisPoint[] = [];

  private _cachedPolyAxisVersion = -1;

  private _cachedPolyGeomVersion = -1;

  public style: Required<LineStyle> = Spline.DEFAULT_STYLE;

  constructor({ id, controlPoints, coordinate, style, mutable, indexInRBush }: CurveParams) {
    super(id, coordinate, { mutable, indexInRBush, deferInit: true });

    this._rawControlPoints = controlPoints;
    this._controlPoints = this._mutable
      ? (new Proxy(controlPoints, this._coordinateHandler) as [AxisPoint, AxisPoint])
      : controlPoints;
    this._dynamicControlPoints = controlPoints;

    if (style) {
      this.style = { ...this.style, ...style };
    }

    this.update();
  }

  private _getHitTolerance(): number {
    return Math.max(5, (this.style.strokeWidth ?? 2) / 2 + Spline.DISTANCE_THRESHOLD);
  }

  protected _computeOriginBBox(): BBox {
    const raw = this._rawCoordinate;
    const ctrl = this._rawControlPoints;
    if (!raw || raw.length < 2 || !ctrl || ctrl.length < 2) {
      return super._computeOriginBBox();
    }

    return computeCubicBezierBBox(raw[0], ctrl[0], ctrl[1], raw[1]);
  }

  protected _computeScreenPadding(): number {
    return this._getHitTolerance();
  }

  private _getDynamicPolyline(): AxisPoint[] {
    const currentAxis = this._context?.axis ?? getFallbackAxisInstance();
    const axisVer = currentAxis ? currentAxis.transformVersion : 0;

    if (this._cachedPolyAxisVersion !== axisVer || this._cachedPolyGeomVersion !== this._geomVersion) {
      const coords = this.dynamicCoordinate;
      const ctrls = this.dynamicControlPoints;
      if (coords.length >= 2 && ctrls.length >= 2) {
        this._cachedPolyline = tessellateCubicBezier(coords[0], ctrls[0], ctrls[1], coords[1], 0.75);
      } else {
        this._cachedPolyline = coords;
      }
      this._cachedPolyAxisVersion = axisVer;
      this._cachedPolyGeomVersion = this._geomVersion;
    }

    return this._cachedPolyline;
  }

  public serialize() {
    const { id, style, plainCoordinate, plainControlPoints, dynamicControlPoints, dynamicCoordinate } = this;

    return {
      id,
      coordinate: cloneDeep(plainCoordinate),
      dynamicCoordinate: cloneDeep(dynamicCoordinate),
      controlPoints: cloneDeep(plainControlPoints),
      dynamicControlPoints: cloneDeep(dynamicControlPoints),
      style,
    };
  }

  public set controlPoints(coordinate: [AxisPoint, AxisPoint]) {
    if (Array.isArray(coordinate)) {
      this._rawControlPoints = coordinate;
      this._controlPoints = this._mutable
        ? (new Proxy(coordinate, this._coordinateHandler) as [AxisPoint, AxisPoint])
        : coordinate;

      this.update();
    } else {
      throw new Error('coordinate must be an array of AxisPoint!');
    }
  }

  public get controlPoints() {
    return this._controlPoints;
  }

  public get rawControlPoints(): [AxisPoint, AxisPoint] {
    return this._rawControlPoints;
  }

  public get plainControlPoints() {
    return this._rawControlPoints.map((point) => {
      return {
        x: point.x,
        y: point.y,
      };
    });
  }

  public get dynamicControlPoints() {
    const currentAxis = this._context?.axis ?? getFallbackAxisInstance();
    const axisVer = currentAxis ? currentAxis.transformVersion : 0;

    if (this._cachedCtrlAxisVersion !== axisVer || this._cachedCtrlGeomVersion !== this._geomVersion) {
      const raw = this._rawControlPoints;
      if (currentAxis) {
        const ox = currentAxis.offsetX;
        const oy = currentAxis.offsetY;
        const scale = currentAxis.scale;
        this._dynamicControlPoints = [
          { x: ox + raw[0].x * scale, y: oy + raw[0].y * scale },
          { x: ox + raw[1].x * scale, y: oy + raw[1].y * scale },
        ];
      } else {
        this._dynamicControlPoints = [
          { x: raw[0].x, y: raw[0].y },
          { x: raw[1].x, y: raw[1].y },
        ];
      }
      this._cachedCtrlAxisVersion = axisVer;
      this._cachedCtrlGeomVersion = this._geomVersion;
    }

    return this._dynamicControlPoints;
  }

  /**
   * 曲线是否在鼠标指针下：先用精确贝塞尔包围盒粗排，再按屏幕像素距离精排
   *
   * @param mouseCoord 鼠标坐标
   */
  public isUnderCursor(mouseCoord: AxisPoint) {
    const { bbox } = this;

    if (mouseCoord.x < bbox.minX || mouseCoord.x > bbox.maxX || mouseCoord.y < bbox.minY || mouseCoord.y > bbox.maxY) {
      return false;
    }

    const polyline = this._getDynamicPolyline();
    if (polyline.length < 2) {
      return false;
    }

    return getMinDistanceToPolyline(mouseCoord, polyline, false) <= this._getHitTolerance();
  }

  public render(ctx: CanvasRenderingContext2D | null) {
    if (!ctx) {
      throw Error('No context specific!');
    }

    const { style, dynamicCoordinate, dynamicControlPoints } = this;
    const { stroke, strokeWidth, opacity } = style;
    const [start, end] = dynamicCoordinate;
    const [controlStart, controlEnd] = dynamicControlPoints;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(controlStart.x, controlStart.y, controlEnd.x, controlEnd.y, end.x, end.y);

    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}
