import type { Annotation } from '../annotations/Annotation';
import type { CursorManager } from '../core/CursorManager';
import { CrossCursor } from '../shapes/CrossCursor.shape';
import { ClosedSpline } from '../shapes/ClosedSpline';
import { Group } from '../shapes/Group';
import { Line } from '../shapes/Line.shape';
import { Point } from '../shapes/Point.shape';
import { Polygon } from '../shapes/Polygon.shape';
import { Rect } from '../shapes/Rect.shape';
import type { Shape } from '../shapes/Shape';
import { Spline } from '../shapes/Spline.shape';
import { isTransparentRGBA, parseColorRGBA } from './color.util';
import { tessellateClosedSpline, tessellateCubicBezier } from './geometry.util';
import type { CrossCursorRenderItem, DrawCommand, TextLabelSpec } from './types';

/**
 * 将引擎的 Shape / Group 递归转换为后端无关的 DrawCommand 列表。
 */
export function collectShapeCommands(shapeOrGroup: Shape<any> | Group | null | undefined, out: DrawCommand[]): void {
  if (!shapeOrGroup) {
    return;
  }

  if (shapeOrGroup instanceof Group) {
    const shapes = shapeOrGroup.shapes;
    for (let i = 0; i < shapes.length; i++) {
      collectShapeCommands(shapes[i], out);
    }
    return;
  }

  if (shapeOrGroup instanceof Rect) {
    const { style, dynamicCoordinate, bbox } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    if (opacity <= 0 || dynamicCoordinate.length === 0) {
      return;
    }
    out.push({
      kind: 'rect',
      item: {
        x: dynamicCoordinate[0].x,
        y: dynamicCoordinate[0].y,
        width: bbox.maxX - bbox.minX,
        height: bbox.maxY - bbox.minY,
        fill: parseColorRGBA(style.fill),
        stroke: parseColorRGBA(style.stroke),
        strokeWidth: style.strokeWidth ?? 0,
        opacity,
      },
    });
    return;
  }

  if (shapeOrGroup instanceof Point) {
    const { style, dynamicCoordinate } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    if (opacity <= 0 || dynamicCoordinate.length === 0) {
      return;
    }
    out.push({
      kind: 'point',
      item: {
        x: dynamicCoordinate[0].x,
        y: dynamicCoordinate[0].y,
        radius: style.radius ?? 3,
        fill: parseColorRGBA(style.fill),
        stroke: parseColorRGBA(style.stroke),
        strokeWidth: style.strokeWidth ?? 0,
        opacity,
      },
    });
    return;
  }

  if (shapeOrGroup instanceof Polygon) {
    const { style, dynamicCoordinate } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    if (opacity <= 0 || dynamicCoordinate.length < 2) {
      return;
    }

    const fill = parseColorRGBA(style.fill);
    const stroke = parseColorRGBA(style.stroke);
    const strokeWidth = style.strokeWidth ?? 0;

    // 对齐 Polygon.shape.ts: 先 stroke 后 fill（若透明填充则只描边）
    if (strokeWidth > 0 && !isTransparentRGBA(stroke)) {
      out.push({
        kind: 'polyline',
        item: {
          points: dynamicCoordinate,
          closed: true,
          stroke,
          strokeWidth,
          opacity,
          lineStyle: style.lineStyle,
          dashPattern: style.dashPattern,
        },
      });
    }

    if (!isTransparentRGBA(fill) && dynamicCoordinate.length >= 3) {
      out.push({
        kind: 'polygonFill',
        item: {
          points: dynamicCoordinate,
          fill,
          opacity,
          cacheKey: shapeOrGroup.id,
        },
      });
    }
    return;
  }

  if (shapeOrGroup instanceof ClosedSpline) {
    const { style, dynamicCoordinate, dynamicControlPoints } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    if (opacity <= 0 || dynamicCoordinate.length < 2) {
      return;
    }

    const tessellated = tessellateClosedSpline(dynamicCoordinate, dynamicControlPoints, 0.5);
    const fill = parseColorRGBA(style.fill);
    const stroke = parseColorRGBA(style.stroke);
    const strokeWidth = style.strokeWidth ?? 0;

    if (strokeWidth > 0 && !isTransparentRGBA(stroke)) {
      out.push({
        kind: 'polyline',
        item: {
          points: tessellated,
          closed: true,
          stroke,
          strokeWidth,
          opacity,
          lineStyle: style.lineStyle,
          dashPattern: style.dashPattern,
        },
      });
    }

    if (!isTransparentRGBA(fill) && tessellated.length >= 3) {
      out.push({
        kind: 'polygonFill',
        item: {
          points: tessellated,
          fill,
          opacity,
        },
      });
    }
    return;
  }

  if (shapeOrGroup instanceof Spline) {
    const { style, dynamicCoordinate, dynamicControlPoints } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    if (opacity <= 0 || dynamicCoordinate.length < 2 || dynamicControlPoints.length < 2) {
      return;
    }

    const stroke = parseColorRGBA(style.stroke);
    const strokeWidth = style.strokeWidth ?? 0;
    if (strokeWidth <= 0 || isTransparentRGBA(stroke)) {
      return;
    }

    const tessellated = tessellateCubicBezier(
      dynamicCoordinate[0],
      dynamicControlPoints[0],
      dynamicControlPoints[1],
      dynamicCoordinate[1],
      0.5,
    );

    out.push({
      kind: 'polyline',
      item: {
        points: tessellated,
        closed: false,
        stroke,
        strokeWidth,
        opacity,
        lineStyle: style.lineStyle,
        dashPattern: style.dashPattern,
      },
    });
    return;
  }

  if (shapeOrGroup instanceof Line) {
    const { style, dynamicCoordinate } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    if (opacity <= 0 || dynamicCoordinate.length < 2) {
      return;
    }

    const stroke = parseColorRGBA(style.stroke);
    const strokeWidth = style.strokeWidth ?? 0;
    if (strokeWidth <= 0 || isTransparentRGBA(stroke)) {
      return;
    }

    out.push({
      kind: 'polyline',
      item: {
        points: dynamicCoordinate,
        closed: false,
        stroke,
        strokeWidth,
        opacity,
        lineStyle: style.lineStyle,
        dashPattern: style.dashPattern,
        arrowType: style.arrowType,
        headLength: style.headLength,
        headAngle: style.headAngle,
      },
    });
  }
}

/**
 * 从所有静态标注中收集只读标签与属性文本，并按 (isLabelOnTop, order) 排序。
 */
export function collectTextLabels(annotations: Annotation<any, any>[]): TextLabelSpec[] {
  const labels: TextLabelSpec[] = [];

  for (let i = 0; i < annotations.length; i++) {
    const ann = annotations[i];
    if (!ann.textLabels || ann.textLabels.length === 0) {
      continue;
    }
    for (let j = 0; j < ann.textLabels.length; j++) {
      const label = ann.textLabels[j];
      if (label.visible && label.opacity > 0 && label.text) {
        labels.push(label);
      }
    }
  }

  labels.sort((a, b) => {
    const topDiff = (a.onTop ? 1 : 0) - (b.onTop ? 1 : 0);
    if (topDiff !== 0) {
      return topDiff;
    }
    return a.order - b.order;
  });

  return labels;
}

/**
 * 解析当前光标渲染信息：
 * - 默认 CrossCursor 走统一渲染管线（WebGL2 / Canvas2D 均原生支持）
 * - 外部自定义注册的 Canvas2D Cursor 走 customCursorRender 兜底
 */
export function resolveCursorRender(
  cursorManager: CursorManager | null,
  _dpr: number,
): { cursor: CrossCursorRenderItem | null; customCursorRender: ((ctx: CanvasRenderingContext2D) => void) | null } {
  if (!cursorManager || cursorManager.disabled || !cursorManager.cursor) {
    return { cursor: null, customCursorRender: null };
  }

  const active = cursorManager.cursor;
  if (active instanceof CrossCursor) {
    const { x, y } = active.coordinate;
    if (!x && !y) {
      return { cursor: null, customCursorRender: null };
    }
    const strokeWidth = active.style.strokeWidth ?? 1;
    return {
      cursor: {
        x,
        y,
        stroke: parseColorRGBA(active.style.stroke),
        strokeWidth,
        fill: parseColorRGBA(active.style.fill),
        dotRadius: Math.max(1, strokeWidth),
        opacity: 0.8,
      },
      customCursorRender: null,
    };
  }

  return {
    cursor: null,
    customCursorRender: (ctx) => active.render(ctx),
  };
}
