import earcut from 'earcut';

import type { AxisPoint } from '../shapes/Point.shape';

interface TriangulationCacheEntry {
  signature: string;
  indices: number[];
}

const TRIANGULATION_CACHE = new Map<string, TriangulationCacheEntry>();
const MAX_TRIANGULATION_CACHE = 2000;

function computePointsSignature(points: AxisPoint[]): string {
  const len = points.length;
  if (len === 0) {
    return '';
  }
  // 使用相对方向和坐标精度生成签名；平移缩放时拓扑不变，但此处用坐标值保证编辑后精确失效
  let sig = `${len}:`;
  for (let i = 0; i < len; i++) {
    sig += `${Math.round(points[i].x * 100)},${Math.round(points[i].y * 100)};`;
  }
  return sig;
}

/**
 * 使用 earcut 对任意凹/凸多边形进行三角剖分，按 cacheKey + 拓扑签名缓存结果。
 */
export function triangulatePolygon(points: AxisPoint[], cacheKey?: string): number[] {
  const len = points.length;
  if (len < 3) {
    return [];
  }

  // 常见 3 点或凸四边形（如 Cuboid 6 个面）可直接快速处理或走 earcut（earcut 对 4 点极快且兼容凹四边形）
  if (len === 3) {
    return [0, 1, 2];
  }

  let signature = '';
  if (cacheKey) {
    signature = computePointsSignature(points);
    const cached = TRIANGULATION_CACHE.get(cacheKey);
    if (cached && cached.signature === signature) {
      return cached.indices;
    }
  }

  const flat = new Float64Array(len * 2);
  for (let i = 0; i < len; i++) {
    flat[i * 2] = points[i].x;
    flat[i * 2 + 1] = points[i].y;
  }

  const indices = earcut(flat, undefined, 2);

  if (cacheKey) {
    if (TRIANGULATION_CACHE.size >= MAX_TRIANGULATION_CACHE) {
      TRIANGULATION_CACHE.clear();
    }
    TRIANGULATION_CACHE.set(cacheKey, { signature, indices });
  }

  return indices;
}

/**
 * 三次贝塞尔曲线自适应细分（De Casteljau 平坦度判据，控制误差 < tolerance 像素）。
 * 保证缩放放大到 20x 时曲线依然平滑，缩小时顶点数极少。
 */
export function tessellateCubicBezier(
  p0: AxisPoint,
  p1: AxisPoint,
  p2: AxisPoint,
  p3: AxisPoint,
  tolerance = 0.5,
  maxDepth = 8,
): AxisPoint[] {
  const result: AxisPoint[] = [{ x: p0.x, y: p0.y }];
  const tolSq = tolerance * tolerance;

  const subdivide = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
    depth: number,
  ) => {
    // 计算控制点 p1, p2 到弦 (p0 -> p3) 的偏差平方
    const dx = x3 - x0;
    const dy = y3 - y0;
    const lenSq = dx * dx + dy * dy;

    let d1Sq: number;
    let d2Sq: number;
    if (lenSq < 1e-6) {
      d1Sq = (x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0);
      d2Sq = (x2 - x0) * (x2 - x0) + (y2 - y0) * (y2 - y0);
    } else {
      const cross1 = (x1 - x0) * dy - (y1 - y0) * dx;
      const cross2 = (x2 - x0) * dy - (y2 - y0) * dx;
      d1Sq = (cross1 * cross1) / lenSq;
      d2Sq = (cross2 * cross2) / lenSq;
    }

    if ((d1Sq <= tolSq && d2Sq <= tolSq) || depth >= maxDepth) {
      result.push({ x: x3, y: y3 });
      return;
    }

    const x01 = (x0 + x1) * 0.5;
    const y01 = (y0 + y1) * 0.5;
    const x12 = (x1 + x2) * 0.5;
    const y12 = (y1 + y2) * 0.5;
    const x23 = (x2 + x3) * 0.5;
    const y23 = (y2 + y3) * 0.5;

    const x012 = (x01 + x12) * 0.5;
    const y012 = (y01 + y12) * 0.5;
    const x123 = (x12 + x23) * 0.5;
    const y123 = (y12 + y23) * 0.5;

    const x0123 = (x012 + x123) * 0.5;
    const y0123 = (y012 + y123) * 0.5;

    subdivide(x0, y0, x01, y01, x012, y012, x0123, y0123, depth + 1);
    subdivide(x0123, y0123, x123, y123, x23, y23, x3, y3, depth + 1);
  };

  subdivide(p0.x, p0.y, p1.x, p1.y, p2.x, p2.y, p3.x, p3.y, 0);
  return result;
}

/**
 * 细分闭合三次贝塞尔样条曲线（ClosedSpline）。
 */
export function tessellateClosedSpline(anchors: AxisPoint[], controlPoints: AxisPoint[], tolerance = 0.5): AxisPoint[] {
  if (anchors.length < 2) {
    return anchors;
  }

  const output: AxisPoint[] = [];
  let ctrlIdx = 0;

  for (let i = 0; i < anchors.length; i++) {
    const start = anchors[i];
    const end = anchors[(i + 1) % anchors.length];
    const c1 = controlPoints[ctrlIdx] ?? start;
    const c2 = controlPoints[ctrlIdx + 1] ?? end;
    ctrlIdx += 2;

    const seg = tessellateCubicBezier(start, c1, c2, end, tolerance);
    // 避免相邻段首尾重复点
    const limit = i === anchors.length - 1 ? seg.length - 1 : seg.length - 1;
    for (let j = 0; j < limit; j++) {
      output.push(seg[j]);
    }
  }

  return output;
}

/**
 * 计算单向/双向箭头两翼相对箭尖的屏幕像素偏移（均匀缩放下角度不变，适合持久化 GPU 顶点缓冲）。
 */
export function computeArrowWingOffsets(
  start: AxisPoint,
  end: AxisPoint,
  headLength: number,
  headAngle: number,
): [AxisPoint, AxisPoint] | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);

  if (len < 1e-4) {
    return null;
  }

  const angle = Math.atan2(dy, dx);
  const leftAngle = angle + headAngle;
  const rightAngle = angle - headAngle;

  return [
    {
      x: -headLength * Math.cos(leftAngle),
      y: -headLength * Math.sin(leftAngle),
    },
    {
      x: -headLength * Math.cos(rightAngle),
      y: -headLength * Math.sin(rightAngle),
    },
  ];
}

/**
 * 计算单向/双向箭头三角形顶点（与 Line.shape.ts 保持一致）。
 */
export function computeArrowTriangle(
  start: AxisPoint,
  end: AxisPoint,
  headLength: number,
  headAngle: number,
): [AxisPoint, AxisPoint, AxisPoint] | null {
  const wings = computeArrowWingOffsets(start, end, headLength, headAngle);
  if (!wings) {
    return null;
  }

  return [
    { x: end.x, y: end.y },
    { x: end.x + wings[0].x, y: end.y + wings[0].y },
    { x: end.x + wings[1].x, y: end.y + wings[1].y },
  ];
}
