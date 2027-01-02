import type { ILabel } from '@labelu/interface';
import Color from 'color';

import uid from '@/utils/uid';

import type { BasicImageAnnotation } from '../interface';
import type { AnnotationParams } from './Annotation';
import { Annotation } from './Annotation';
import { Polygon, type PolygonStyle } from '../shapes/Polygon.shape';
import { AnnotationLine, type PointItem } from './Line.annotation';
import { ClosedSpline, ShapeText } from '../shapes';
import type { Group, AxisPoint } from '../shapes';
import { LabelBase } from './Label.base';
import { EInternalEvent } from '../enums';
import { getActiveEngineContext } from '../core/EngineContext';

export interface PolygonData extends BasicImageAnnotation {
  points: PointItem[];
  type: 'line' | 'spline';
  /**
   * 控制点坐标
   * @description 仅在曲线时有效；两两成对，每两个点为一条曲线的控制点
   */
  controlPoints?: AxisPoint[];
}

export type PolygonGroup = Group;

export class AnnotationPolygon extends Annotation<PolygonData, PolygonStyle> {
  public labelColor: string = LabelBase.DEFAULT_COLOR;

  public strokeColor: string = LabelBase.DEFAULT_COLOR;

  constructor(params: AnnotationParams<PolygonData, PolygonStyle>) {
    super(params);

    this.labelColor = AnnotationPolygon.labelStatic.getLabelColor(params.data.label);
    this.strokeColor = Color(this.labelColor).alpha(Annotation.strokeOpacity).string();

    this._setupShapes();
    this.group.on(EInternalEvent.MouseOver, this._handleMouseOver);
    this.group.on(EInternalEvent.MouseOut, this._handleMouseOut);
  }

  /**
   * 将扁平的控制点集合转换为以切点为中心的控制点集合
   * @param controlPoints 扁平的控制点集合
   * @returns [ [point, point], [point, point], ..., [point, point] ]
   */
  static makeControlPointsByPointList(controlPoints: AxisPoint[]) {
    // 最后一个控制点在第一个切点的控制杆上
    const lastPoint = controlPoints[controlPoints.length - 1];

    return AnnotationLine.chunk([lastPoint, ...controlPoints.slice(0, controlPoints.length - 1)], 2);
  }

  private static _fallbackLabelStatic: LabelBase = new LabelBase([]);

  static buildLabelMapping(labels: ILabel[]) {
    const base = new LabelBase(labels);
    const ctx = getActiveEngineContext();
    if (ctx) {
      ctx.setLabelBase('polygon', base);
    } else {
      AnnotationPolygon._fallbackLabelStatic = base;
    }
  }

  static get labelStatic(): LabelBase {
    return getActiveEngineContext()?.getLabelBase('polygon') ?? AnnotationPolygon._fallbackLabelStatic;
  }

  private _setupShapes() {
    const { data, group, labelColor, strokeColor, style } = this;
    const { visible = true } = data;
    const commonStyle = {
      ...style,
      opacity: visible ? 1 : 0,
    };

    const copiedPoints = data.points.map((p) => ({ x: p.x, y: p.y }));

    if (data.type == 'line') {
      group.add(
        new Polygon({
          id: uid(),
          coordinate: copiedPoints,
          style: {
            ...commonStyle,
            stroke: strokeColor,
            fill: Color(labelColor).alpha(Annotation.fillOpacity).toString(),
            strokeWidth: Annotation.strokeWidth,
          },
          mutable: false,
          indexInRBush: false,
        }),
      );
    } else if (data.type === 'spline') {
      group.add(
        new ClosedSpline({
          id: uid(),
          coordinate: copiedPoints,
          controlPoints: data.controlPoints!,
          style: {
            ...commonStyle,
            stroke: strokeColor,
            fill: Color(labelColor).alpha(Annotation.fillOpacity).toString(),
            strokeWidth: Annotation.strokeWidth,
          },
          mutable: false,
          indexInRBush: false,
        }),
      );
    } else {
      throw Error('Invalid type, only "line" and "spline" are supported');
    }

    const labelText = AnnotationPolygon.labelStatic.getLabelText(data.label);
    const attributesText = AnnotationPolygon.labelStatic.getAttributeTexts(data.label, data.attributes);
    const primaryShape = group.shapes[0];
    const ob = primaryShape.originBBox;
    const hostOriginSize = { width: ob.maxX - ob.minX, height: ob.maxY - ob.minY };

    // 预计算原始坐标中的最小/最大 y 顶点（均匀正缩放下单调性不变，渲染帧 O(1) 取点）
    let minYIdx = 0;
    let maxYIdx = 0;
    for (let i = 1; i < copiedPoints.length; i++) {
      if (copiedPoints[i].y < copiedPoints[minYIdx].y) {
        minYIdx = i;
      }
      if (copiedPoints[i].y > copiedPoints[maxYIdx].y) {
        maxYIdx = i;
      }
    }

    this.textLabels.push({
      id: `${data.id}-label`,
      orderPrefix: this.getOrderPrefix(),
      text: labelText,
      backgroundColor: this.labelColor,
      textColor: '#fff',
      fontSize: 12,
      paddingX: 3,
      paddingY: 1,
      opacity: visible ? 1 : 0,
      visible,
      order: data.order,
      onTop: false,
      bindShape: primaryShape,
      hostOriginSize,
      getScreenPosition: (shape, size, viewOffset, viewScale) => {
        const raw = shape.rawCoordinate;
        const p = raw[minYIdx] ?? raw[0];
        if (!p) {
          return { x: 0, y: 0 };
        }
        return {
          x: viewOffset.x + p.x * viewScale,
          y: viewOffset.y + p.y * viewScale - size.height - Annotation.strokeWidth - 2,
        };
      },
      getPosition: (shape, size) => {
        const coords = shape.dynamicCoordinate;
        const point = coords[minYIdx] ?? coords[0];
        if (!point) {
          return { x: 0, y: 0 };
        }
        return {
          x: point.x,
          y: point.y - size.height - Annotation.strokeWidth - 2,
        };
      },
    });

    if (attributesText) {
      this.textLabels.push({
        id: `${data.id}-attr`,
        text: attributesText,
        backgroundColor: this.labelColor,
        textColor: '#fff',
        fontSize: 12,
        maxWidth: 192,
        paddingX: 3,
        paddingY: 1,
        opacity: visible ? 1 : 0,
        visible,
        order: data.order,
        onTop: false,
        bindShape: primaryShape,
        hostOriginSize,
        getScreenPosition: (shape, _size, viewOffset, viewScale) => {
          const raw = shape.rawCoordinate;
          const p = raw[maxYIdx] ?? raw[0];
          if (!p) {
            return { x: 0, y: 0 };
          }
          return {
            x: viewOffset.x + p.x * viewScale,
            y: viewOffset.y + p.y * viewScale + Annotation.strokeWidth + 4,
          };
        },
        getPosition: (shape) => {
          const coords = shape.dynamicCoordinate;
          const point = coords[maxYIdx] ?? coords[0];
          if (!point) {
            return { x: 0, y: 0 };
          }
          return {
            x: point.x,
            y: point.y + Annotation.strokeWidth + 4,
          };
        },
      });
    }
  }

  private _handleMouseOver = () => {
    const { data, group, style, labelColor, hoveredStyle, strokeColor } = this;

    const { visible = true } = data;
    const commonStyle = {
      ...style,
      opacity: visible ? 1 : 0,
    };

    if (hoveredStyle) {
      group.updateStyle(typeof hoveredStyle === 'function' ? hoveredStyle(style) : hoveredStyle);
    } else {
      group.each((shape) => {
        if (!(shape instanceof ShapeText)) {
          shape.updateStyle({
            ...commonStyle,
            stroke: strokeColor,
            strokeWidth: Annotation.strokeWidth + 2,
            fill: Color(labelColor).alpha(Annotation.fillOpacity).toString(),
          });
        }
      });
    }
  };

  private _handleMouseOut = () => {
    const { data, style, group, labelColor, strokeColor } = this;

    const { visible = true } = data;
    const commonStyle = {
      ...style,
      opacity: visible ? 1 : 0,
    };

    group.each((shape) => {
      if (!(shape instanceof ShapeText)) {
        shape.updateStyle({
          ...commonStyle,
          stroke: strokeColor,
          fill: Color(labelColor).alpha(Annotation.fillOpacity).toString(),
          strokeWidth: Annotation.strokeWidth,
        });
      }
    });
  };

  public getCenter() {
    const { group } = this;

    const maxX = Math.max(...group.shapes[0].dynamicCoordinate.map((item) => item.x));
    const maxY = Math.max(...group.shapes[0].dynamicCoordinate.map((item) => item.y));
    const minX = Math.min(...group.shapes[0].dynamicCoordinate.map((item) => item.x));
    const minY = Math.min(...group.shapes[0].dynamicCoordinate.map((item) => item.y));

    return {
      x: (maxX + minX) / 2,
      y: (maxY + minY) / 2,
    };
  }

  public destroy(): void {
    super.destroy();
  }
}
