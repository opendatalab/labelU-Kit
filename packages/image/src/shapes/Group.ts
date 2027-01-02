import EventEmitter from 'eventemitter3';
import type { BBox } from 'rbush';

import { EInternalEvent } from '../enums';
import type { RBushItem } from '../core/CustomRBush';
import * as eventEmitter from '../singletons/eventEmitter';
import type { PointStyle, AxisPoint } from './Point.shape';
import { ShapeText } from './Text.shape';
import type { AllShape } from './types';
import type { RectStyle } from './Rect.shape';
import type { LineStyle } from './Line.shape';
import type { PolygonStyle } from './Polygon.shape';
import type { EngineContext } from '../core/EngineContext';
import {
  getActiveEngineContext,
  getFallbackAxisInstance,
  getFallbackRBushInstance,
  runWithEngineContext,
} from '../core/EngineContext';

type Style = RectStyle | LineStyle | PolygonStyle | PointStyle;

/**
 * 组合类，用于组合多个图形
 */
export class Group<T extends AllShape = AllShape> {
  protected _context: EngineContext | null = getActiveEngineContext();

  public id: string;

  public order: number;

  /**
   * 原始画布坐标系包围盒（平移/缩放期间无需重建）
   */
  private _originBBox: BBox = {
    minX: 0,
    minY: 0,
    maxX: 0,
    maxY: 0,
  };

  private _screenPadding = 0;

  private _geomVersion = 0;

  private _bbox: BBox = {
    minX: 0,
    minY: 0,
    maxX: 0,
    maxY: 0,
  };

  private _cachedBBoxAxisVersion = -1;

  private _cachedBBoxGeomVersion = -1;

  private _cachedRBush: RBushItem | null = null;

  private _shapes: T[] = [];

  private _shapeMapping: Map<string, T> = new Map();

  private _event = new EventEmitter();

  /**
   * 当鼠标经过时，draft应该置顶
   */
  public isTop: boolean = false;

  /** 是否监听编辑态事件（静态 Annotation 组传 false，彻底消除海量标注全局事件监听） */
  private _dynamicEvents: boolean;

  constructor(id: string, order: number, isTop?: boolean, dynamicEvents?: boolean) {
    this.id = id;
    this.order = order;
    this.isTop = isTop || false;
    this._dynamicEvents = dynamicEvents ?? Boolean(isTop);
    if (this._dynamicEvents) {
      this._bindEvents();
    }
  }

  private _bindEvents() {
    const emitter = this._context?.eventEmitter ?? eventEmitter;
    // 仅动态草稿/编辑态需要响应鼠标抬起与整体移动；平移和缩放已由 originBBox 空间索引完全解耦
    emitter.on(EInternalEvent.LeftMouseUp, this._onGeometryMutated);
    emitter.on(EInternalEvent.AnnotationMove, this._onGeometryMutated);
  }

  private _onGeometryMutated = () => {
    Promise.resolve().then(() => {
      runWithEngineContext(this._context, () => {
        this._updateBBox()._updateRBush();
      });
    });
  };

  public get originBBox(): BBox {
    return this._originBBox;
  }

  public get screenPadding(): number {
    return this._screenPadding;
  }

  public get bbox(): BBox {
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

  public update() {
    this._updateBBox()._updateRBush();
    this._context?.markDirty({ static: true, draft: true });
  }

  private _updateBBox() {
    const shapes = this._shapes;
    if (shapes.length === 0) {
      this._originBBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
      this._screenPadding = 0;
      this._geomVersion += 1;
      return this;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxPad = 0;

    for (let i = 0; i < shapes.length; i += 1) {
      const shape = shapes[i];
      const ob = shape.originBBox;
      const pad = shape.screenPadding;

      if (ob.minX < minX) minX = ob.minX;
      if (ob.minY < minY) minY = ob.minY;
      if (ob.maxX > maxX) maxX = ob.maxX;
      if (ob.maxY > maxY) maxY = ob.maxY;
      if (pad > maxPad) maxPad = pad;
    }

    this._originBBox = {
      minX,
      minY,
      maxX,
      maxY,
    };
    this._screenPadding = maxPad;
    this._geomVersion += 1;

    return this;
  }

  private _updateRBush() {
    const ob = this._originBBox;

    if (!this._cachedRBush) {
      this._cachedRBush = {
        minX: ob.minX,
        minY: ob.minY,
        maxX: ob.maxX,
        maxY: ob.maxY,
        id: this.id,
        _group: this,
      };
    }

    const targetRBush = this._context?.rbush ?? getFallbackRBushInstance();
    if (targetRBush) {
      targetRBush.updateMaxScreenPadding(this._screenPadding);
      // 延迟到下一次查询前统一应用，避免高频坐标变化时逐条更新空间索引
      targetRBush.queueUpdate(this._cachedRBush);
    }

    return this;
  }

  public getBBoxByFilter(filter: (shape: AllShape) => boolean): BBox {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < this.shapes.length; i += 1) {
      const shape = this.shapes[i];

      if (!filter(shape)) {
        continue;
      }

      minX = Math.min(minX, shape.bbox.minX);
      minY = Math.min(minY, shape.bbox.minY);
      maxX = Math.max(maxX, shape.bbox.maxX);
      maxY = Math.max(maxY, shape.bbox.maxY);
    }

    return {
      minX,
      minY,
      maxX,
      maxY,
    };
  }

  public updateStyle(style: Style) {
    const shapes = this.shapes;

    for (let i = 0; i < shapes.length; i += 1) {
      const item = shapes[i];

      item.updateStyle(style);
    }
  }

  public add(...shapes: T[]) {
    shapes.forEach((shape) => {
      if (this._shapeMapping.has(shape.id)) {
        throw Error(`Shape with id ${shape.id} already exists!`);
      }

      this._shapeMapping.set(shape.id, shape);
      this._shapes.push(shape);
    });

    this.update();
  }

  /**
   * 获取在鼠标指针下的标注id
   */
  public isShapesUnderCursor(mouseCoord: AxisPoint): string | undefined {
    const shapes = this.shapes;

    for (let i = 0; i < shapes.length; i += 1) {
      const item = shapes[i];

      if (item instanceof ShapeText) {
        continue;
      }

      if (item.isUnderCursor(mouseCoord)) {
        return item.id;
      }
    }
  }

  public insert(index: number, ...shapes: T[]) {
    shapes.forEach((shape) => {
      if (this._shapeMapping.has(shape.id)) {
        throw Error(`Shape with id ${shape.id} already exists!`);
      }

      this._shapeMapping.set(shape.id, shape);
      this._shapes.splice(index, 0, shape);
    });

    this.update();
  }

  public remove(...shapes: T[]) {
    const { _shapeMapping, _shapes } = this;

    shapes.forEach((shape) => {
      shape.destroy();
      _shapeMapping.delete(shape.id);
      _shapes.splice(_shapes.indexOf(shape), 1);
    });

    this.update();
  }

  public each(callback: (shape: T, idx: number) => void | boolean) {
    let shouldContinue = true;

    for (let i = 0; i < this.shapes.length; i += 1) {
      if (shouldContinue === false) {
        break;
      }

      shouldContinue = callback(this.shapes[i], i) as boolean;
    }
  }

  public reverseEach(callback: (shape: T, idx: number) => void | boolean) {
    let shouldContinue = true;

    for (let i = this.shapes.length - 1; i >= 0; i -= 1) {
      if (shouldContinue === false) {
        break;
      }

      shouldContinue = callback(this.shapes[i], i) as boolean;
    }
  }

  public last() {
    return this.shapes[this.shapes.length - 1];
  }

  public indexOf(shape: T) {
    return this.shapes.indexOf(shape);
  }

  public render(ctx: CanvasRenderingContext2D) {
    this.shapes.forEach((shape) => {
      shape.render(ctx);
    });
  }

  public destroy() {
    if (this._cachedRBush) {
      (this._context?.rbush ?? getFallbackRBushInstance())?.remove(this._cachedRBush);
    }

    this._cachedRBush = null;
    this.shapes.forEach((shape) => {
      shape.destroy();
    });
    this._shapeMapping.clear();
    this._event.removeAllListeners();
    if (this._dynamicEvents) {
      const emitter = this._context?.eventEmitter ?? eventEmitter;
      emitter.off(EInternalEvent.LeftMouseUp, this._onGeometryMutated);
      emitter.off(EInternalEvent.AnnotationMove, this._onGeometryMutated);
    }
  }

  public clear() {
    this._shapes.forEach((shape) => {
      shape.destroy();
    });
    this._shapes = [];

    if (this._cachedRBush) {
      (this._context?.rbush ?? getFallbackRBushInstance())?.remove(this._cachedRBush);
    }

    this._shapeMapping.clear();
  }

  public get shapes() {
    return this._shapes;
  }

  public get(id: string) {
    return this._shapeMapping.get(id);
  }

  public serialize() {
    const shapes = this.shapes.map((shape) => {
      return shape.serialize();
    });

    return {
      id: this.id,
      order: this.order,
      shapes,
    };
  }

  // ================= 增加event代理 =================
  public on(eventName: EInternalEvent, listener: (...args: any[]) => void) {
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
