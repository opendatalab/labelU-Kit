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
 *
 * @param coordSpace
 * - 'origin': 输出原始画布坐标（供静态层持久化 GPU VBO，平移/缩放由 Shader Uniform 完成）
 * - 'screen': 输出动态屏幕坐标（供草稿/草图/吸附点等每帧编辑态覆盖层）
 */
export function collectShapeCommands(
  shapeOrGroup: Shape<any> | Group | null | undefined,
  out: DrawCommand[],
  coordSpace: 'origin' | 'screen' = 'screen',
): void {
  if (!shapeOrGroup) {
    return;
  }

  if (shapeOrGroup instanceof Group) {
    const shapes = shapeOrGroup.shapes;
    for (let i = 0; i < shapes.length; i++) {
      collectShapeCommands(shapes[i], out, coordSpace);
    }
    return;
  }

  const useOrigin = coordSpace === 'origin';

  if (shapeOrGroup instanceof Rect) {
    const { style } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    const coords = useOrigin ? shapeOrGroup.rawCoordinate : shapeOrGroup.dynamicCoordinate;
    if (opacity <= 0 || coords.length === 0) {
      return;
    }

    let x: number;
    let y: number;
    let w: number;
    let h: number;

    if (useOrigin) {
      const rw = shapeOrGroup.width;
      const rh = shapeOrGroup.height;
      x = rw >= 0 ? coords[0].x : coords[0].x + rw;
      y = rh >= 0 ? coords[0].y : coords[0].y + rh;
      w = Math.abs(rw);
      h = Math.abs(rh);
    } else {
      const { bbox } = shapeOrGroup;
      x = bbox.minX;
      y = bbox.minY;
      w = bbox.maxX - bbox.minX;
      h = bbox.maxY - bbox.minY;
    }

    out.push({
      kind: 'rect',
      item: {
        x,
        y,
        width: w,
        height: h,
        fill: parseColorRGBA(style.fill),
        stroke: parseColorRGBA(style.stroke),
        strokeWidth: style.strokeWidth ?? 0,
        opacity,
      },
    });
    return;
  }

  if (shapeOrGroup instanceof Point) {
    const { style } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    const coords = useOrigin ? shapeOrGroup.rawCoordinate : shapeOrGroup.dynamicCoordinate;
    if (opacity <= 0 || coords.length === 0) {
      return;
    }
    out.push({
      kind: 'point',
      item: {
        x: coords[0].x,
        y: coords[0].y,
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
    const { style } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    const coords = useOrigin ? shapeOrGroup.rawCoordinate : shapeOrGroup.dynamicCoordinate;
    if (opacity <= 0 || coords.length < 2) {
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
          points: coords,
          closed: true,
          stroke,
          strokeWidth,
          opacity,
          lineStyle: style.lineStyle,
          dashPattern: style.dashPattern,
        },
      });
    }

    if (!isTransparentRGBA(fill) && coords.length >= 3) {
      out.push({
        kind: 'polygonFill',
        item: {
          points: coords,
          fill,
          opacity,
          cacheKey: shapeOrGroup.id,
        },
      });
    }
    return;
  }

  if (shapeOrGroup instanceof ClosedSpline) {
    const { style } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    const coords = useOrigin ? shapeOrGroup.rawCoordinate : shapeOrGroup.dynamicCoordinate;
    const ctrlPts = useOrigin ? shapeOrGroup.rawControlPoints : shapeOrGroup.dynamicControlPoints;
    if (opacity <= 0 || coords.length < 2) {
      return;
    }

    const tessellated = tessellateClosedSpline(coords, ctrlPts, useOrigin ? 0.25 : 0.5);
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
    const { style } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    const coords = useOrigin ? shapeOrGroup.rawCoordinate : shapeOrGroup.dynamicCoordinate;
    const ctrlPts = useOrigin ? shapeOrGroup.rawControlPoints : shapeOrGroup.dynamicControlPoints;
    if (opacity <= 0 || coords.length < 2 || ctrlPts.length < 2) {
      return;
    }

    const stroke = parseColorRGBA(style.stroke);
    const strokeWidth = style.strokeWidth ?? 0;
    if (strokeWidth <= 0 || isTransparentRGBA(stroke)) {
      return;
    }

    const tessellated = tessellateCubicBezier(coords[0], ctrlPts[0], ctrlPts[1], coords[1], useOrigin ? 0.25 : 0.5);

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
    const { style } = shapeOrGroup;
    const opacity = style.opacity ?? 1;
    const coords = useOrigin ? shapeOrGroup.rawCoordinate : shapeOrGroup.dynamicCoordinate;
    if (opacity <= 0 || coords.length < 2) {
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
        points: coords,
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
      if (label.visible && label.opacity > 0 && (label.text || label.orderPrefix)) {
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
