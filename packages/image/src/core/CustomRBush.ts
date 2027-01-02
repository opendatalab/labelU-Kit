import type { BBox } from 'rbush';
import RBush from 'rbush';

import uid from '@/utils/uid';
import type { AllShape } from '@/shapes/types';

import type { AxisPoint } from '../shapes/Point.shape';
import { Point } from '../shapes/Point.shape';
import type { Shape } from '../shapes/Shape';
import { Line } from '../shapes/Line.shape';
import { ShapeText } from '../shapes/Text.shape';
import type { Group } from '../shapes/Group';
import { axis } from '../singletons/axis';
import * as eventEmitter from '../singletons/eventEmitter';
import type { EngineContext } from './EngineContext';
import { getActiveEngineContext } from './EngineContext';
import { EInternalEvent } from '../enums';
import { getDistanceToLine, getLatestPointOnLine, isBBoxIntersect } from '../shapes/math.util';

export interface RBushItem extends BBox {
  id: string;
  _shape?: Shape<any>;
  _group?: Group;
  /** 标注顺序，目前只在group当中有这个值 */
  _order?: number;
}

export class CustomRBush extends RBush<RBushItem> {
  private _context: EngineContext | null;

  private _nearestPoint: Point | null = null;

  private _mapping: Map<string, RBushItem> = new Map();

  /**
   * 索引项中记录的最大屏幕像素外扩半径（如 Point.radius + strokeWidth/2、Polygon.DISTANCE_THRESHOLD）。
   * 空间索引本身完全建立在原始画布坐标系（originBBox）上，查询时将屏幕坐标和此像素半径换算到原始坐标系，
   * 从而在平移与缩放期间零重建、零更新 R-Tree。
   */
  private _maxScreenPadding = 0;

  /**
   * 标记当前是否处于底层 RBush.prototype.remove() 调用中：
   * RBush 删除最后一个节点时内部会回调 this.clear() 重置树结构，
   * 此时绝不能清空尚未 flush 的 _pendingUpdates 与 _mapping（否则归档/选中唯一标注会丢失空间索引）。
   */
  private _isInternalTreeOp = false;

  /**
   * 待应用的包围盒更新队列
   *
   * @description
   * 图形坐标高频变化（平移、缩放、拖拽）时不立即更新空间索引，只将 item 入队；
   * 在下一次查询（search/all/collides）前统一应用。
   * 新包围盒在 flush 时才从 item 的宿主（_shape/_group）读取，
   * 因此同一图形在一个查询周期内的多次变更会自动合并为一次索引操作。
   */
  private _pendingUpdates: Set<RBushItem> = new Set();

  constructor(context?: EngineContext) {
    super();

    this._context = context ?? getActiveEngineContext();

    if (this._context) {
      this._context.eventEmitter.on(EInternalEvent.Render, this._onRender);
    } else {
      eventEmitter.on(EInternalEvent.Render, this._onRender);
    }
  }

  public updateMaxScreenPadding(padding: number) {
    if (padding > this._maxScreenPadding) {
      this._maxScreenPadding = padding;
    }
  }

  private _getItemKey(item: RBushItem): string {
    return item._group ? `g:${item.id}` : `s:${item.id}`;
  }

  public insert(item: RBushItem): RBush<RBushItem> {
    const key = this._getItemKey(item);
    const existing = this._mapping.get(key);
    if (existing) {
      this.remove(existing);
    }

    const host = item._shape ?? item._group;
    if (host && host.screenPadding > this._maxScreenPadding) {
      this._maxScreenPadding = host.screenPadding;
    }

    this._mapping.set(key, item);

    super.insert(item);

    return this;
  }

  public remove(item: RBushItem, _equals?: ((a: RBushItem, b: RBushItem) => boolean) | undefined): RBush<RBushItem> {
    const { _group, _shape } = item;
    const key = this._getItemKey(item);

    if (this._mapping.get(key) === item) {
      this._mapping.delete(key);
    }
    this._pendingUpdates.delete(item);

    if (_group && _shape) {
      _group.remove(_shape as AllShape);
    }

    this._isInternalTreeOp = true;
    try {
      super.remove(item);
    } finally {
      this._isInternalTreeOp = false;
    }

    return this;
  }

  /**
   * 将 item 的包围盒更新排入队列，延迟到下一次查询前统一应用
   *
   * @description 入树期间 item 的包围盒字段必须与树结构保持一致，所以这里不改动 item 本身
   */
  public queueUpdate(item: RBushItem) {
    const key = this._getItemKey(item);
    const existing = this._mapping.get(key);

    if (existing && existing !== item) {
      this.remove(existing);
    }

    this._mapping.set(key, item);
    this._pendingUpdates.add(item);
  }

  private _flushPendingUpdates() {
    const pending = this._pendingUpdates;

    if (pending.size === 0) {
      return;
    }

    this._pendingUpdates = new Set();

    const applyBBox = (item: RBushItem) => {
      const host = item._shape ?? item._group;

      if (host) {
        const ob = host.originBBox;

        item.minX = ob.minX;
        item.minY = ob.minY;
        item.maxX = ob.maxX;
        item.maxY = ob.maxY;

        if (host.screenPadding > this._maxScreenPadding) {
          this._maxScreenPadding = host.screenPadding;
        }
      }
    };

    // 大批量变更（平移/缩放结束后）时整树重建：bulk-load 比逐条 remove/insert 快且树质量更高
    const inTree = pending.size >= 200 ? super.all() : null;

    if (inTree && pending.size * 4 >= inTree.length) {
      const union = new Set(inTree);

      pending.forEach((item) => union.add(item));
      pending.forEach(applyBBox);

      this._isInternalTreeOp = true;
      try {
        super.clear();
      } finally {
        this._isInternalTreeOp = false;
      }
      super.load(Array.from(union));
    } else {
      pending.forEach((item) => {
        // item 未入过树时 remove 是安全的空操作
        this._isInternalTreeOp = true;
        try {
          super.remove(item);
        } finally {
          this._isInternalTreeOp = false;
        }
        applyBBox(item);
        super.insert(item);
      });
    }
  }

  public search(bbox: BBox): RBushItem[] {
    this._flushPendingUpdates();

    return super.search(bbox);
  }

  public collides(bbox: BBox): boolean {
    this._flushPendingUpdates();

    return super.collides(bbox);
  }

  public all(): RBushItem[] {
    this._flushPendingUpdates();

    return super.all();
  }

  public clear(): RBush<RBushItem> {
    // RBush 基类构造函数以及 super.remove() 删空最后一个节点时均会回调 this.clear()；
    // 内部树结构操作触发时不清空尚未 flush 的 _pendingUpdates 与 _mapping
    if (!this._isInternalTreeOp) {
      this._pendingUpdates?.clear();
      this._mapping?.clear();
      this._maxScreenPadding = 0;
    }

    return super.clear();
  }

  private _onRender = () => {
    // _nearestPoint 已由 AnnotatorBase 统一在 RenderFrame.overlayCommands 中同步绘制，无需微任务二次绘制
  };

  /**
   * 扫描给定屏幕坐标点附近的图形元素（自动换算到原始坐标系检索 R-Tree）
   *
   * @param coordinate 屏幕坐标点
   * @param threshold 屏幕像素阈值
   */
  public scanCanvasObject(coordinate: AxisPoint, threshold = 0) {
    const currentAxis = this._context?.axis ?? axis;

    if (!currentAxis) {
      const pad = threshold + this._maxScreenPadding;
      return this.search({
        minX: coordinate.x - pad,
        minY: coordinate.y - pad,
        maxX: coordinate.x + pad,
        maxY: coordinate.y + pad,
      });
    }

    const scale = currentAxis.scale || 1;
    const origX = currentAxis.getOriginalX(coordinate.x);
    const origY = currentAxis.getOriginalY(coordinate.y);
    const pad = (threshold + this._maxScreenPadding) / scale;

    return this.search({
      minX: origX - pad,
      minY: origY - pad,
      maxX: origX + pad,
      maxY: origY + pad,
    });
  }

  /**
   * 查询当前逻辑视口（含像素余量）内可见的所有索引项
   */
  public searchViewport(viewWidth: number, viewHeight: number, marginPx = 32) {
    const currentAxis = this._context?.axis ?? axis;
    const totalMargin = marginPx + this._maxScreenPadding;

    if (!currentAxis) {
      return this.search({
        minX: -totalMargin,
        minY: -totalMargin,
        maxX: viewWidth + totalMargin,
        maxY: viewHeight + totalMargin,
      });
    }

    const scale = currentAxis.scale || 1;
    const minX = currentAxis.getOriginalX(-totalMargin);
    const minY = currentAxis.getOriginalY(-totalMargin);
    const maxX = currentAxis.getOriginalX(viewWidth + totalMargin);
    const maxY = currentAxis.getOriginalY(viewHeight + totalMargin);

    return this.search({
      minX: Math.min(minX, maxX),
      minY: Math.min(minY, maxY),
      maxX: Math.max(minX, maxX) + 1 / scale,
      maxY: Math.max(minY, maxY) + 1 / scale,
    });
  }

  /**
   * 判断点是否在画布图形的任一包围盒中（文字除外）
   *
   * @param coordinate 坐标点
   * @returns 是否在包围盒中
   */
  public getRBushItemsByPointInBBox(coordinate: AxisPoint) {
    const rbushItems = this.scanCanvasObject(coordinate, 0);

    return rbushItems.filter((item) => {
      const _bbox = item._group?.getBBoxByFilter((shape) => !(shape instanceof ShapeText));

      if (!_bbox) {
        return false;
      }

      // 创建一个以coordinate为中心的极小bbox来检测点是否在_bbox内
      const pointBBox: BBox = {
        minX: coordinate.x,
        minY: coordinate.y,
        maxX: coordinate.x,
        maxY: coordinate.y,
      };

      return isBBoxIntersect(pointBBox, _bbox);
    });
  }

  /**
   * 扫描多边形并设置最近的点
   *
   * @param dynamicCoordinate 动态坐标
   * @param threshold 阈值
   * @param excludeGroupIds 排除的组id
   * @returns 最近的点
   */
  public scanPolygonsAndSetNearestPoint(
    dynamicCoordinate: AxisPoint,
    threshold: number,
    excludeGroupIds: string[] | undefined = [],
  ) {
    if (threshold === 0) {
      console.warn('threshold is 0');
    }

    if (!threshold) {
      return;
    }

    const { _nearestPoint } = this;

    let nearestPoint;
    const rbushItems = this.scanCanvasObject(dynamicCoordinate, threshold);
    const groups =
      rbushItems
        ?.filter((item) => item._group && !excludeGroupIds.includes(item._group.id))
        .map((item) => item._group) ?? [];

    // 找到距离最近的那条边
    for (const group of groups) {
      if (!group) {
        continue;
      }

      const points = group.shapes[0].dynamicCoordinate;
      const fullPoints = [...points, points[0]];

      for (let i = 1; i < fullPoints.length; i++) {
        const distance = getDistanceToLine(dynamicCoordinate, fullPoints[i - 1], fullPoints[i]);

        if (distance < threshold) {
          nearestPoint = getLatestPointOnLine(dynamicCoordinate, fullPoints[i - 1], fullPoints[i]);
          break;
        }
      }
    }

    // 创建预设点
    if (nearestPoint) {
      const latestPointUnscaled = axis!.getOriginalCoord(nearestPoint);

      if (_nearestPoint) {
        _nearestPoint.coordinate[0].x = latestPointUnscaled.x;
        _nearestPoint.coordinate[0].y = latestPointUnscaled.y;
      } else {
        this._nearestPoint = new Point({
          id: uid(),
          style: { fill: '#fff', radius: 3, strokeWidth: 0, stroke: '#000' },
          coordinate: latestPointUnscaled,
        });
      }
    } else {
      this._nearestPoint?.destroy();
      this._nearestPoint = null;
    }

    return this._nearestPoint?.coordinate[0];
  }

  /**
   * 扫描线段并设置最近的点
   *
   * @param dynamicCoordinate 动态坐标
   * @param threshold 阈值
   * @param excludeGroupIds 排除的组id
   * @returns 最近的点
   */
  public scanLinesAndSetNearestPoint(
    dynamicCoordinate: AxisPoint,
    threshold: number,
    excludeGroupIds: string[] | undefined = [],
  ) {
    if (threshold === 0) {
      console.warn('threshold is 0');
    }

    if (!threshold) {
      return;
    }

    const { _nearestPoint } = this;

    let nearestPoint;
    const rbushItems = this.scanCanvasObject(dynamicCoordinate, threshold);
    const groups =
      rbushItems
        ?.filter((item) => item._group && !excludeGroupIds.includes(item._group.id))
        .map((item) => item._group) ?? [];

    // 找到距离最近的那条边
    for (const group of groups) {
      if (!group) {
        continue;
      }

      // eslint-disable-next-line @typescript-eslint/no-loop-func
      group.each((shape) => {
        if (shape instanceof Line) {
          const distance = getDistanceToLine(dynamicCoordinate, shape.dynamicCoordinate[0], shape.dynamicCoordinate[1]);

          if (distance < threshold) {
            nearestPoint = getLatestPointOnLine(
              dynamicCoordinate,
              shape.dynamicCoordinate[0],
              shape.dynamicCoordinate[1],
            );
            return;
          }
        }
      });
    }

    // 创建预设点
    if (nearestPoint) {
      const latestPointUnscaled = axis!.getOriginalCoord(nearestPoint);

      if (_nearestPoint) {
        _nearestPoint.coordinate[0].x = latestPointUnscaled.x;
        _nearestPoint.coordinate[0].y = latestPointUnscaled.y;
      } else {
        this._nearestPoint = new Point({
          id: uid(),
          style: { fill: '#fff', radius: 3, strokeWidth: 0, stroke: '#000' },
          coordinate: latestPointUnscaled,
        });
      }
    } else {
      this._nearestPoint?.destroy();
      this._nearestPoint = null;
    }

    return this._nearestPoint?.coordinate[0];
  }

  public get nearestPoint() {
    return this._nearestPoint;
  }

  public set nearestPoint(value: Point | null) {
    this._nearestPoint = value;
  }

  public destroy() {
    this._nearestPoint?.destroy();
    this._nearestPoint = null;
    this.clear();
    if (this._context) {
      this._context.eventEmitter.off(EInternalEvent.Render, this._onRender);
    } else {
      eventEmitter.off(EInternalEvent.Render, this._onRender);
    }
  }
}
