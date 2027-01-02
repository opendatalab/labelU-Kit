import EventEmitter from 'eventemitter3';
import type { BBox } from 'rbush';

import type { RBushItem } from '../core/CustomRBush';
import { rbush, eventEmitter, axis } from '../singletons';
import { EInternalEvent } from '../enums';
import type { AxisPoint } from './Point.shape';
import type { EngineContext } from '../core/EngineContext';
import { getActiveEngineContext } from '../core/EngineContext';

type Coord = AxisPoint | AxisPoint[];
type CoordinateChangeHandler = () => void;

/**
 * 画布上的图形对象（基类）
 */
export class Shape<Style> {
  protected _context: EngineContext | null = getActiveEngineContext();

  private _event = new EventEmitter();

  private _cachedRBush: RBushItem | null = null;

  public isMouseOver = false;

  private _onCoordinateChangeHandlers: CoordinateChangeHandler[] = [];

  /**
   * 动态坐标
   *
   * @description 经过缩放拖拽等操作后，图形对象的坐标会发生变化，但是这个变化不会影响到图形对象的原始坐标
   */
  private _dynamicCoordinate: AxisPoint[] = [];

  /**
   * 图形对象的唯一标识
   */
  public id: string = '';

  /**
   * 图形对象的包围盒
   */
  public bbox: BBox = {
    minX: 0,
    minY: 0,
    maxX: 0,
    maxY: 0,
  };

  /**
   * 图形对象原始的坐标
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
  constructor(id: string, coordinate: Coord) {
    this.id = id;

    if (!coordinate) {
      throw Error('coordinate is not a valid AxisPoint!');
    }
    this._coordinate = new Proxy(!Array.isArray(coordinate) ? [coordinate] : coordinate, this._coordinateHandler);

    this._bindEvents();
    this.onCoordinateChange(this._updateBBox.bind(this));
    this.onCoordinateChange(this._updateRBush.bind(this));
    this.update();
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

  private async _bindEvents() {
    const emitter = this._context?.eventEmitter ?? eventEmitter;
    emitter.on(EInternalEvent.AxisChange, this.update);
    emitter.on(EInternalEvent.LeftMouseUp, this.update);
  }

  private _syncCoordinateToDynamic() {
    const { _coordinate } = this;
    const currentAxis = this._context?.axis ?? axis;

    const newCoordinate = _coordinate.map((point) => {
      return currentAxis!.getScaledCoord(point);
    });

    this._dynamicCoordinate = newCoordinate;
  }

  private _updateBBox() {
    const { _dynamicCoordinate } = this;

    if (!_dynamicCoordinate) {
      throw Error('dynamicCoordinate is not defined!');
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const point of _dynamicCoordinate) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }

    this.bbox = {
      minX,
      minY,
      maxX,
      maxY,
    };
  }

  private _updateRBush() {
    const { bbox } = this;

    if (!this._cachedRBush) {
      this._cachedRBush = {
        minX: bbox.minX,
        minY: bbox.minY,
        maxX: bbox.maxX,
        maxY: bbox.maxY,
        id: this.id,
        _shape: this,
      };
    }

    // 延迟到下一次查询前统一应用，避免高频坐标变化时逐条更新空间索引
    (this._context?.rbush ?? rbush).queueUpdate(this._cachedRBush);
  }

  public set coordinate(coordinate: AxisPoint[]) {
    if (Array.isArray(coordinate)) {
      this._coordinate = new Proxy(coordinate, this._coordinateHandler);

      this.update();
    } else {
      throw new Error('coordinate must be an array of AxisPoint!');
    }
  }

  public get coordinate() {
    return this._coordinate;
  }

  public get plainCoordinate() {
    return this._coordinate.map((point) => {
      return {
        x: point.x,
        y: point.y,
      };
    });
  }

  public get dynamicCoordinate() {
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
    this._syncCoordinateToDynamic();

    for (const handler of this._onCoordinateChangeHandlers) {
      handler();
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
      (this._context?.rbush ?? rbush).remove(this._cachedRBush);
    }
    this._event.removeAllListeners();
    this._cachedRBush = null;
    const emitter = this._context?.eventEmitter ?? eventEmitter;
    emitter.off(EInternalEvent.AxisChange, this.update);
    emitter.off(EInternalEvent.LeftMouseUp, this.update);
  }

  public updateStyle(style: Style) {
    this.style = { ...this.style, ...style };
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
