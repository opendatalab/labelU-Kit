import type { ILabel } from '@labelu/interface';
import Color from 'color';

import uid from '@/utils/uid';

import type { BasicImageAnnotation } from '../interface';
import type { AnnotationParams } from './Annotation';
import { Annotation } from './Annotation';
import { Point } from '../shapes/Point.shape';
import type { AxisPoint, PointStyle } from '../shapes/Point.shape';
import { ShapeText } from '../shapes/Text.shape';
import type { Group } from '../shapes';
import { LabelBase } from './Label.base';
import { EInternalEvent } from '../enums';
import { getActiveEngineContext } from '../core/EngineContext';

export type PointData = BasicImageAnnotation & AxisPoint;

export type PointGroup = Group;

export class AnnotationPoint extends Annotation<PointData, PointStyle> {
  public labelColor: string = LabelBase.DEFAULT_COLOR;

  public strokeColor: string = LabelBase.DEFAULT_COLOR;

  constructor(params: AnnotationParams<PointData, PointStyle>) {
    super(params);

    this.labelColor = AnnotationPoint.labelStatic.getLabelColor(params.data.label);
    this.strokeColor = Color(this.labelColor).alpha(Annotation.strokeOpacity).string();

    this._setupShapes();
    this.group.on(EInternalEvent.MouseOver, this._handleMouseOver);
    this.group.on(EInternalEvent.MouseOut, this._handleMouseOut);
  }

  private static _fallbackLabelStatic: LabelBase = new LabelBase([]);

  static buildLabelMapping(labels: ILabel[]) {
    const base = new LabelBase(labels);
    const ctx = getActiveEngineContext();
    if (ctx) {
      ctx.setLabelBase('point', base);
    } else {
      AnnotationPoint._fallbackLabelStatic = base;
    }
  }

  static get labelStatic(): LabelBase {
    return getActiveEngineContext()?.getLabelBase('point') ?? AnnotationPoint._fallbackLabelStatic;
  }

  private _setupShapes() {
    const { data, style, group, labelColor, strokeColor } = this;

    const { visible = true } = data;

    const commonStyle = {
      ...style,
      opacity: visible ? 1 : 0,
    };

    const point = new Point({
      id: uid(),
      coordinate: {
        x: data.x,
        y: data.y,
      },
      style: { ...commonStyle, fill: labelColor, strokeWidth: Annotation.strokeWidth, stroke: strokeColor },
      mutable: false,
      indexInRBush: false,
    });
    group.add(point);

    const labelText = AnnotationPoint.labelStatic.getLabelText(data.label);
    const attributesText = AnnotationPoint.labelStatic.getAttributeTexts(data.label, data.attributes);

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
      bindShape: point,
      getScreenPosition: (shape, size, viewOffset, viewScale) => {
        const p = shape.rawCoordinate[0];
        return {
          x: viewOffset.x + p.x * viewScale,
          y: viewOffset.y + p.y * viewScale - size.height - Annotation.strokeWidth - 4,
        };
      },
      getPosition: (shape, size) => ({
        x: shape.dynamicCoordinate[0].x,
        y: shape.dynamicCoordinate[0].y - size.height - Annotation.strokeWidth - 4,
      }),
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
        bindShape: point,
        getScreenPosition: (shape, size, viewOffset, viewScale) => {
          const p = shape.rawCoordinate[0];
          return {
            x: viewOffset.x + p.x * viewScale - size.width / 2,
            y: viewOffset.y + p.y * viewScale + 4,
          };
        },
        getPosition: (shape, size) => ({
          x: shape.dynamicCoordinate[0].x - size.width / 2,
          y: shape.dynamicCoordinate[0].y + 4,
        }),
      });
    }

    // const attributesText = AnnotationPoint.labelStatic.getLabelTextWithAttributes(data.label, data.attributes);

    // group.add(
    //   new ShapeText({
    //     id: uid(),
    //     coordinate: {
    //       x: data.x,
    //       y: data.y,
    //     },
    //     text: `${this.showOrder ? data.order + ' ' : ''}${attributesText}`,
    //     style: {
    //       opacity: visible ? 1 : 0,
    //       fill: labelColor,
    //     },
    //   }),
    // );
  }

  private _handleMouseOver = () => {
    const { group, style, hoveredStyle } = this;

    if (hoveredStyle) {
      group.updateStyle(typeof hoveredStyle === 'function' ? hoveredStyle(style) : hoveredStyle);
    } else {
      group.each((shape) => {
        if (!(shape instanceof ShapeText)) {
          shape.updateStyle({
            stroke: '#fff',
            strokeWidth: Annotation.strokeWidth + 2,
          });
        }
      });
    }
  };

  private _handleMouseOut = () => {
    const { group, labelColor, strokeColor } = this;

    group.each((shape) => {
      if (!(shape instanceof ShapeText)) {
        shape.updateStyle({
          fill: labelColor,
          stroke: strokeColor,
          strokeWidth: Annotation.strokeWidth,
        });
      }
    });
  };

  public destroy(): void {
    super.destroy();
  }
}
