import Color from 'color';
import cloneDeep from 'lodash.clonedeep';
import type { BBox } from 'rbush';

import { Shape } from './Shape';
import type { AxisPoint } from './Point.shape';
import { getFallbackAxisInstance } from '../core/EngineContext';
import type { PolygonParams, PolygonStyle } from './Polygon.shape';
import { DEFAULT_LABEL_COLOR } from '../constant';
import {
  computeClosedSplineBBox,
  getMinDistanceToPolyline,
  isPointInPolygonNonZero,
  tessellateClosedSpline,
} from '../renderer/geometry.util';

export interface ClosedSplineParams extends PolygonParams {
  controlPoints: AxisPoint[];
}

export class ClosedSpline extends Shape<PolygonStyle> {
  /**
   * 闭合曲线边界命中屏幕像素容差（兼顾细长闭合曲线易点中）
   */
  static DISTANCE_THRESHOLD = 4 as const;

  static DEFAULT_STYLE: Required<PolygonStyle> = {
    stroke: DEFAULT_LABEL_COLOR,
    strokeWidth: 2,
    opacity: 1,
    fill: Color(DEFAULT_LABEL_COLOR).alpha(0.5).toString(),
    lineStyle: 'solid',
    dashPattern: [],
    arrowType: 'none',
    headLength: 10,
    headAngle: 30,
  };

  private _rawControlPoints: AxisPoint[];

  private _controlPoints: AxisPoint[];

  private _dynamicControlPoints: AxisPoint[];

  private _cachedCtrlAxisVersion = -1;

  private _cachedCtrlGeomVersion = -1;

  private _cachedContour: AxisPoint[] = [];

  private _cachedContourAxisVersion = -1;

  private _cachedContourGeomVersion = -1;

  public style: Required<PolygonStyle> = ClosedSpline.DEFAULT_STYLE;

  constructor({ id, controlPoints, coordinate, style, mutable, indexInRBush }: ClosedSplineParams) {
    super(id, coordinate, { mutable, indexInRBush, deferInit: true });

    this._rawControlPoints = controlPoints;
    this._controlPoints = this._mutable ? new Proxy(controlPoints, this._coordinateHandler) : controlPoints;
    this._dynamicControlPoints = controlPoints;

    if (style) {
      this.style = { ...this.style, ...style };
    }

    this.update();
  }

  private _getStrokeHitTolerance(): number {
    return Math.max(4, (this.style.strokeWidth ?? 2) / 2 + ClosedSpline.DISTANCE_THRESHOLD);
  }

  protected _computeOriginBBox(): BBox {
    const raw = this._rawCoordinate;
    const ctrl = this._rawControlPoints;
    if (!raw || raw.length < 2 || !ctrl || ctrl.length < 2) {
      return super._computeOriginBBox();
    }

    return computeClosedSplineBBox(raw, ctrl);
  }

  protected _computeScreenPadding(): number {
    return this._getStrokeHitTolerance();
  }

  private _getDynamicContour(): AxisPoint[] {
    const currentAxis = this._context?.axis ?? getFallbackAxisInstance();
    const axisVer = currentAxis ? currentAxis.transformVersion : 0;

    if (this._cachedContourAxisVersion !== axisVer || this._cachedContourGeomVersion !== this._geomVersion) {
      const coords = this.dynamicCoordinate;
      const ctrls = this.dynamicControlPoints;
      if (coords.length >= 2 && ctrls.length >= 2) {
        this._cachedContour = tessellateClosedSpline(coords, ctrls, 0.75);
      } else {
        this._cachedContour = coords;
      }
      this._cachedContourAxisVersion = axisVer;
      this._cachedContourGeomVersion = this._geomVersion;
    }

    return this._cachedContour;
  }

  public serialize() {
    const { id, style, plainControlPoints, plainCoordinate, dynamicControlPoints, dynamicCoordinate } = this;

    return {
      id,
      coordinate: cloneDeep(plainCoordinate),
      controlPoints: cloneDeep(plainControlPoints),
      dynamicCoordinate,
      dynamicControlPoints,
      style,
    };
  }

  public set controlPoints(coordinate: AxisPoint[]) {
    if (Array.isArray(coordinate)) {
      this._rawControlPoints = coordinate;
      this._controlPoints = this._mutable ? new Proxy(coordinate, this._coordinateHandler) : coordinate;

      this.update();
    } else {
      throw new Error('coordinate must be an array of AxisPoint!');
    }
  }

  public get controlPoints() {
    return this._controlPoints;
  }

  public get rawControlPoints(): AxisPoint[] {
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
      const out = new Array<AxisPoint>(raw.length);
      if (currentAxis) {
        const ox = currentAxis.offsetX;
        const oy = currentAxis.offsetY;
        const scale = currentAxis.scale;
        for (let i = 0; i < raw.length; i++) {
          out[i] = { x: ox + raw[i].x * scale, y: oy + raw[i].y * scale };
        }
      } else {
        for (let i = 0; i < raw.length; i++) {
          out[i] = { x: raw[i].x, y: raw[i].y };
        }
      }
      this._dynamicControlPoints = out;
      this._cachedCtrlAxisVersion = axisVer;
      this._cachedCtrlGeomVersion = this._geomVersion;
    }

    return this._dynamicControlPoints;
  }

  /**
   * 闭合曲线是否在鼠标指针下：精确贝塞尔包围盒粗排 + 非零环绕面内判定 + 描边容差判定
   *
   * @param mouseCoord 鼠标坐标
   */
  public isUnderCursor(mouseCoord: AxisPoint) {
    const { bbox } = this;

    if (mouseCoord.x < bbox.minX || mouseCoord.x > bbox.maxX || mouseCoord.y < bbox.minY || mouseCoord.y > bbox.maxY) {
      return false;
    }

    const contour = this._getDynamicContour();
    if (contour.length < 2) {
      return false;
    }

    if (contour.length >= 3 && isPointInPolygonNonZero(mouseCoord, contour)) {
      return true;
    }

    return getMinDistanceToPolyline(mouseCoord, contour, true) <= this._getStrokeHitTolerance();
  }

  /**
   * 根据点的索引和方位更新控制点
   * @param index 点的索引
   * @param position 点在曲线上的方位，start为起始控制点，end为结束控制点
   * @param value 点的坐标
   */
  public updateControlPointByPointIndex(index: number, position: 'start' | 'end', value: AxisPoint) {
    if (typeof index !== 'number') {
      throw new Error('Invalid index!');
    }

    if (value.x === undefined || value.y === undefined) {
      throw new Error('Invalid value!');
    }

    const { controlPoints } = this;

    let controlEndIndex = index * 2 - 1;
    let controlStartIndex = index * 2;

    if (index === 0 && position === 'end') {
      if (controlPoints.length === 1) {
        throw new Error('There is only one curve, and the first point cannot find the end control point!');
      }

      controlEndIndex = controlPoints.length - 1;
    }

    if (index === controlPoints.length - 1 && position === 'start') {
      controlStartIndex = 0;
    }

    if (position === 'start') {
      controlPoints[controlStartIndex].x = value.x;
      controlPoints[controlStartIndex].y = value.y;
    } else if (position === 'end') {
      controlPoints[controlEndIndex].x = value.x;
      controlPoints[controlEndIndex].y = value.y;
    } else {
      throw new Error('Invalid position!');
    }
  }

  public render(ctx: CanvasRenderingContext2D | null) {
    if (!ctx) {
      throw Error('No context specific!');
    }

    const { style, dynamicCoordinate, dynamicControlPoints } = this;
    const { stroke, strokeWidth, opacity } = style;
    const [start] = dynamicCoordinate;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.fillStyle = style.fill ?? 'transparent';

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);

    const newCoordinate = [...dynamicCoordinate, start];

    let controlIndex = 0;
    for (let i = 1; i < newCoordinate.length; i += 1) {
      const { x, y } = newCoordinate[i];

      const [controlStart, controlEnd] = dynamicControlPoints.slice(controlIndex, controlIndex + 2);

      ctx.bezierCurveTo(controlStart.x, controlStart.y, controlEnd.x, controlEnd.y, x, y);
      controlIndex += 2;
    }

    ctx.stroke();
    ctx.fill();
    ctx.closePath();
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}
