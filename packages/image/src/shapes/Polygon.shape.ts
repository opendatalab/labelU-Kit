import cloneDeep from 'lodash.clonedeep';

import { Shape } from './Shape';
import type { AxisPoint } from './Point.shape';
import { isPointInPolygon } from './math.util';
import type { LineStyle } from './Line.shape';
import { DEFAULT_LABEL_COLOR } from '../constant';

export interface PolygonStyle extends LineStyle {
  fill?: string;
}

type PolygonCoordinate = AxisPoint[];

export interface PolygonParams {
  id: string;
  coordinate: PolygonCoordinate;
  style?: PolygonStyle;
  mutable?: boolean;
  indexInRBush?: boolean;
}

/**
 * 多边形
 */
export class Polygon extends Shape<PolygonStyle> {
  /**
   * Rbush 碰撞检测阈值
   */
  static DISTANCE_THRESHOLD = 10 as const;

  static DEFAULT_STYLE: Required<PolygonStyle> = {
    stroke: DEFAULT_LABEL_COLOR,
    strokeWidth: 2,
    opacity: 1,
    fill: 'transparent',
    lineStyle: 'solid',
    dashPattern: [],
    arrowType: 'none',
    headLength: 10,
    headAngle: 30,
  };

  public style: Required<PolygonStyle> = Polygon.DEFAULT_STYLE;

  constructor({ id, coordinate, style, mutable, indexInRBush }: PolygonParams) {
    super(id, coordinate, { mutable, indexInRBush, deferInit: true });

    if (style) {
      this.style = { ...this.style, ...style };
    }

    this.update();
  }

  protected _computeScreenPadding(): number {
    return (this.style.strokeWidth ?? 0) + Polygon.DISTANCE_THRESHOLD;
  }

  public serialize() {
    const { id, style, plainCoordinate, dynamicCoordinate } = this;

    return {
      id,
      coordinate: cloneDeep(plainCoordinate),
      dynamicCoordinate: cloneDeep(dynamicCoordinate),
      style,
    };
  }

  /**
   * 是否在鼠标指针下
   *
   * @param mouseCoord 鼠标坐标
   */
  public isUnderCursor(mouseCoord: AxisPoint) {
    const { dynamicCoordinate } = this;

    // TODO：阈值
    return isPointInPolygon(mouseCoord, dynamicCoordinate);
  }

  public render(ctx: CanvasRenderingContext2D | null) {
    if (!ctx) {
      throw Error('No context specific!');
    }

    const { style, dynamicCoordinate } = this;
    const { stroke, strokeWidth, opacity } = style;
    const [start] = dynamicCoordinate;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = stroke;
    ctx.fillStyle = style.fill ?? 'transparent';
    ctx.lineWidth = strokeWidth;

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    const newCoordinate = [...dynamicCoordinate, start];

    for (let i = 1; i < newCoordinate.length; i += 1) {
      const { x, y } = newCoordinate[i];

      ctx.lineTo(x, y);
    }

    ctx.stroke();
    ctx.fill();
    ctx.closePath();
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}
