import EventEmitter from 'eventemitter3';
import type { BBox } from 'rbush';

import type { RBushItem } from '../core/CustomRBush';
import { EInternalEvent } from '../enums';
import type { AxisPoint } from './Point.shape';
import type { EngineContext } from '../core/EngineContext';
import { getActiveEngineContext, getFallbackAxisInstance, getFallbackRBushInstance } from '../core/EngineContext';

type Coord = AxisPoint | AxisPoint[];
type CoordinateChangeHandler = () => void;

export interface ShapeOptions {
  /**
   * 是否允许通过坐标 Proxy 原地修改坐标并自动触发更新。
   * 静态标注传 false 可跳过 Proxy 与 WeakMap 分配，大幅降低海量标注加载与内存开销。
   * @default true
   */
  mutable?: boolean;
  /**
   * 是否单独将此 Shape 注册到 RBush 空间索引。
   * 归属于静态 Annotation Group 的子图形传 false（由 Group 统一索引），可将 R-Tree 节点数减半。
   * @default true
   */
  indexInRBush?: boolean;
  /**
   * 子类构造中延后执行首次 update()，避免 super() 阶段子类字段尚未初始化时重复计算。
   * @default false
   */
  deferInit?: boolean;
}

/**
 * 画布上的图形对象（基类）
 */
export class Shape<Style> {
  protected _context: EngineContext | null = getActiveEngineContext();

  private _event = new EventEmitter();

  private _cachedRBush: RBushItem | null = null;

  public isMouseOver = false;

  private _onCoordinateChangeHandlers: CoordinateChangeHandler[] = [];

  /** 是否启用 Proxy 监听坐标原地变更 */
  protected _mutable: boolean;

  /** 是否单独注册到 RBush */
  protected _indexInRBush: boolean;

  /** 几何变更版本号（仅在自身坐标/尺寸变化时递增，平移/缩放不变） */
  protected _geomVersion = 0;

  /**
   * 动态坐标懒缓存（按 axis.transformVersion + _geomVersion 失效）
   */
  private _dynamicCoordinate: AxisPoint[] = [];

  private _cachedDynamicAxisVersion = -1;

  private _cachedDynamicGeomVersion = -1;

  /**
   * 图形对象的唯一标识
   */
  public id: string = '';

  /**
   * 原始画布坐标系包围盒（不随平移/缩放改变，供 R-Tree 与视口裁剪直接读取）
   */
  protected _originBBox: BBox = {
    minX: 0,
    minY: 0,
    maxX: 0,
    maxY: 0,
  };

  /**
   * 屏幕像素级外扩半径（如点半径、线宽/命中阈值），在计算屏幕 bbox 和 R-Tree 查询时叠加
   */
  protected _screenPadding = 0;

  /** 屏幕坐标包围盒懒缓存 */
  private _bbox: BBox = {
    minX: 0,
    minY: 0,
    maxX: 0,
    maxY: 0,
  };

  private _cachedBBoxAxisVersion = -1;

  private _cachedBBoxGeomVersion = -1;

  private _manualBBox: BBox | null = null;

  /**
   * 图形对象原始的坐标（未包装 Proxy 的原始数组引用）
   */
  protected _rawCoordinate: AxisPoint[];

  /**
   * 对外暴露的坐标数组（mutable=true 时为 Proxy，mutable=false 时直接指向 _rawCoordinate）
   */
  private _coordinate: AxisPoint[];

  private _outCount = 0;

  /**
   * 样式
   */
  public style: Style = {} as Style;

  /**
   * @param id 图形对象的唯一标识
   * @param coordinate 图形对象的原始坐标，不随缩放拖拽等操作而改变
   */
  constructor(id: string, coordinate: Coord, options?: ShapeOptions) {
    this.id = id;

    if (!coordinate) {
      throw Error('coordinate is not a valid AxisPoint!');
    }

    this._mutable = options?.mutable ?? true;
    this._indexInRBush = options?.indexInRBush ?? true;
    this._rawCoordinate = Array.isArray(coordinate) ? coordinate : [coordinate];
    this._coordinate = this._mutable ? new Proxy(this._rawCoordinate, this._coordinateHandler) : this._rawCoordinate;

    if (!options?.deferInit) {
      this.update();
    }
  }

  public serialize() {
    return {
      id: this.id,
    };
  }

  /**
   * 坐标点 Proxy 缓存，按点对象身份缓存，避免每次索引访问都新建 Proxy
   */
  private _coordinateProxyCache = new WeakMap<AxisPoint, AxisPoint>();

  /** 批量更新期间跳过逐字段触发的 update，结束后统一触发一次 */
  private _batchUpdating = false;

  /**
   * 更新坐标后自动更新偏移后的坐标及bbox
   */
  protected _coordinateHandler: ProxyHandler<AxisPoint[]> = {
    get: (target: AxisPoint[], key: PropertyKey) => {
      if (typeof key !== 'symbol' && !isNaN(Number(key))) {
        const rawPoint = target[Number(key)];

        if (typeof rawPoint !== 'object' || rawPoint === null) {
          return rawPoint;
        }

        let proxied = this._coordinateProxyCache.get(rawPoint);

        if (!proxied) {
          proxied = new Proxy(rawPoint, this._coordinateItemHandler);
          this._coordinateProxyCache.set(rawPoint, proxied);
        }

        return proxied;
      } else {
        // @ts-ignore
        return target[key];
      }
    },
    set: (target, key, value) => {
      target[Number(key)] = value;

      if (!this._batchUpdating) {
        this.update();
      }

      return true;
    },
  };

  protected _coordinateItemHandler: ProxyHandler<AxisPoint> = {
    set: (target, key, value) => {
      if (key !== 'x' && key !== 'y') {
        throw Error('key must be x or y!');
      }

      target[key as 'x' | 'y'] = value;

      if (!this._batchUpdating) {
        this.update();
      }

      return true;
    },
  };

  /**
   * 批量更新坐标：updater 内的坐标写入不会逐字段触发 update，
   * 结束后统一触发一次，避免多点图形一次移动引发 O(N²) 的重复计算
   */
  public batchUpdate(updater: () => void) {
    if (this._batchUpdating) {
      updater();

      return;
    }

    this._batchUpdating = true;

    try {
      updater();
    } finally {
      this._batchUpdating = false;
      this.update();
    }
  }

  protected _computeOriginBBox(): BBox {
    const raw = this._rawCoordinate;
    if (!raw || raw.length === 0) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    }

    let minX = raw[0].x;
    let minY = raw[0].y;
    let maxX = minX;
    let maxY = minY;

    for (let i = 1; i < raw.length; i++) {
      const p = raw[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }

    return { minX, minY, maxX, maxY };
  }

  protected _computeScreenPadding(): number {
    return 0;
  }

  public get originBBox(): BBox {
    return this._originBBox;
  }

  public get screenPadding(): number {
    return this._screenPadding;
  }

  public get bbox(): BBox {
    if (this._manualBBox) {
      return this._manualBBox;
    }

    const currentAxis = this._context?.axis ?? getFallbackAxisInstance();
    const axisVer = currentAxis ? currentAxis.transformVersion : 0;

    if (this._cachedBBoxAxisVersion !== axisVer || this._cachedBBoxGeomVersion !== this._geomVersion) {
      const ob = this._originBBox;
      const pad = this._screenPadding;

      if (currentAxis) {
        const ox = currentAxis.offsetX;
        const oy = currentAxis.offsetY;
        const scale = currentAxis.scale;
        this._bbox = {
          minX: ox + ob.minX * scale - pad,
          minY: oy + ob.minY * scale - pad,
          maxX: ox + ob.maxX * scale + pad,
          maxY: oy + ob.maxY * scale + pad,
        };
      } else {
        this._bbox = {
          minX: ob.minX - pad,
          minY: ob.minY - pad,
          maxX: ob.maxX + pad,
          maxY: ob.maxY + pad,
        };
      }

      this._cachedBBoxAxisVersion = axisVer;
      this._cachedBBoxGeomVersion = this._geomVersion;
    }

    return this._bbox;
  }

  public set bbox(value: BBox) {
    this._manualBBox = value;
    this._bbox = value;
  }

  private _updateRBush() {
    if (!this._indexInRBush) {
      return;
    }

    const ob = this._originBBox;

    if (!this._cachedRBush) {
      this._cachedRBush = {
        minX: ob.minX,
        minY: ob.minY,
        maxX: ob.maxX,
        maxY: ob.maxY,
        id: this.id,
        _shape: this,
      };
    }

    const targetRBush = this._context?.rbush ?? getFallbackRBushInstance();
    if (!targetRBush) {
      return;
    }
    targetRBush.updateMaxScreenPadding(this._screenPadding);
    // 延迟到下一次查询前统一应用，避免高频坐标变化时逐条更新空间索引
    targetRBush.queueUpdate(this._cachedRBush);
  }

  public set coordinate(coordinate: AxisPoint[]) {
    if (Array.isArray(coordinate)) {
      this._rawCoordinate = coordinate;
      this._coordinate = this._mutable ? new Proxy(coordinate, this._coordinateHandler) : coordinate;

      this.update();
    } else {
      throw new Error('coordinate must be an array of AxisPoint!');
    }
  }

  public get coordinate() {
    return this._coordinate;
  }

  /**
   * 原始坐标数组只读引用（绕过 Proxy，供渲染管线与标签定位零开销遍历）
   */
  public get rawCoordinate(): AxisPoint[] {
    return this._rawCoordinate;
  }

  public get plainCoordinate() {
    const raw = this._rawCoordinate;
    const result = new Array<AxisPoint>(raw.length);
    for (let i = 0; i < raw.length; i++) {
      result[i] = { x: raw[i].x, y: raw[i].y };
    }
    return result;
  }

  public get dynamicCoordinate() {
    const currentAxis = this._context?.axis ?? getFallbackAxisInstance();
    const axisVer = currentAxis ? currentAxis.transformVersion : 0;

    if (this._cachedDynamicAxisVersion !== axisVer || this._cachedDynamicGeomVersion !== this._geomVersion) {
      const raw = this._rawCoordinate;
      const len = raw.length;
      const out = new Array<AxisPoint>(len);

      if (currentAxis) {
        const ox = currentAxis.offsetX;
        const oy = currentAxis.offsetY;
        const scale = currentAxis.scale;
        for (let i = 0; i < len; i++) {
          const p = raw[i];
          out[i] = { x: ox + p.x * scale, y: oy + p.y * scale };
        }
      } else {
        for (let i = 0; i < len; i++) {
          const p = raw[i];
          out[i] = { x: p.x, y: p.y };
        }
      }

      this._dynamicCoordinate = out;
      this._cachedDynamicAxisVersion = axisVer;
      this._cachedDynamicGeomVersion = this._geomVersion;
    }

    return this._dynamicCoordinate;
  }

  /**
   * 坐标变化时触发
   * @param handler 坐标变化时的回调函数
   * @returns 取消监听函数
   */
  public onCoordinateChange(handler: CoordinateChangeHandler) {
    this._onCoordinateChangeHandlers.push(handler);

    // 添加监听后立即执行更新
    this.update();

    return () => {
      const index = this._onCoordinateChangeHandlers.indexOf(handler);

      if (index !== -1) {
        this._onCoordinateChangeHandlers.splice(index, 1);
      }
    };
  }

  public update = () => {
    this._geomVersion += 1;
    this._manualBBox = null;
    this._originBBox = this._computeOriginBBox();
    this._screenPadding = this._computeScreenPadding();
    this._updateRBush();

    for (let i = 0; i < this._onCoordinateChangeHandlers.length; i++) {
      this._onCoordinateChangeHandlers[i]();
    }

    this._context?.markDirty({ static: true, draft: true });
  };

  public isUnderCursor(_mouseCoord: AxisPoint, _fromGroup?: boolean) {
    console.error('isUnderCursor is not implemented!');

    return false;
  }

  /**
   * 渲染图形
   * @param ctx canvas context
   */
  public render(ctx: CanvasRenderingContext2D | null): void;
  public render() {
    console.warn('render is not implemented!');
  }

  public destroy() {
    this._onCoordinateChangeHandlers = [];
    if (this._cachedRBush) {
      (this._context?.rbush ?? getFallbackRBushInstance())?.remove(this._cachedRBush);
    }
    this._event.removeAllListeners();
    this._cachedRBush = null;
  }

  public updateStyle(style: Style) {
    const prev = this.style as Record<string, any>;
    const patch = style as Record<string, any>;
    let changed = false;

    for (const key in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        const nextVal = patch[key];
        if (prev[key] !== nextVal || (typeof nextVal === 'object' && nextVal !== null)) {
          changed = true;
          break;
        }
      }
    }

    if (!changed) {
      return;
    }

    this.style = { ...this.style, ...style };
    const nextPad = this._computeScreenPadding();
    if (nextPad !== this._screenPadding) {
      this._screenPadding = nextPad;
      this._cachedBBoxAxisVersion = -1;
      (this._context?.rbush ?? getFallbackRBushInstance())?.updateMaxScreenPadding(nextPad);
    }
    this._context?.markDirty({ static: true, draft: true });
  }

  // ================= 增加event代理 =================
  public on(eventName: EInternalEvent, listener: (...args: any[]) => void) {
    if (eventName === EInternalEvent.ShapeOver) {
      const handler = (...args: any[]) => {
        this.isMouseOver = true;
        this._outCount = this._event.listenerCount(EInternalEvent.ShapeOut);
        listener(...args);
      };

      return this._event.on(eventName, handler);
    }

    if (eventName === EInternalEvent.ShapeOut) {
      const handler = (...args: any[]) => {
        if (this.isMouseOver) {
          this._outCount--;

          // 当所有监听器都触发过一次后，才认为鼠标已经移出
          if (this._outCount === 0) {
            this.isMouseOver = false;
          }

          listener(...args);
        }
      };

      return this._event.on(eventName, handler);
    }

    return this._event.on(eventName, listener);
  }

  public once(eventName: EInternalEvent, listener: (...args: any[]) => void) {
    return this._event.once(eventName, listener);
  }

  public off(eventName: EInternalEvent, listener: (...args: any[]) => void) {
    return this._event.off(eventName, listener);
  }

  public emit(eventName: EInternalEvent, ...args: any[]) {
    return this._event.emit(eventName, ...args);
  }

  public removeAllListeners = this._event.removeAllListeners.bind(this._event);
}
