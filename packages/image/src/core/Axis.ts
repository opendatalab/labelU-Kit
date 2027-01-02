import type { BBox } from 'rbush';

import { cursorManager } from '@/singletons/cursorManager';
import { config } from '@/singletons/annotationConfig';

import type { AxisPoint } from '../shapes/Point.shape';
import { Ticker } from './Ticker';
import { EInternalEvent } from '../enums';
import * as eventEmitter from '../singletons/eventEmitter';
import { axis, monitor, rbush } from '../singletons';
import type { Renderer } from './Renderer';
import type { EngineContext } from './EngineContext';
import { getActiveEngineContext, runWithEngineContext } from './EngineContext';

const SCALE_FACTOR = 1.1;

export interface AxisParams {
  /**
   * 画布元素
   */
  renderer: Renderer;
}

/**
 * 画布坐标系 Axis，用于管理画布的移动、缩放等操作
 */
export class Axis {
  static MIN_SCALE = 0.1;

  static MAX_SCALE = 20;

  /** 画布相对左上角原点偏移的 x 距离 */
  private _x: number = 0;

  /** 画布相对左上角原点偏移的 y 距离 */
  private _y: number = 0;

  /** 缩放比例 */
  private _scale: number = 1;

  /**
   * 视图变换版本号：每次平移、缩放或底图初始变换变化时递增，
   * 供 Shape / Group 懒缓存 dynamicCoordinate / bbox 使用，彻底消除 AxisChange 全量广播。
   */
  private _transformVersion: number = 0;

  /**
   * 移动画布时的起始点
   */
  private _startPanPoint: AxisPoint | null = null;

  private _safeZone: BBox = {
    minX: -Infinity,
    minY: -Infinity,
    maxX: Infinity,
    maxY: Infinity,
  };

  /**
   * 左键点击的起始点
   */
  private _startMovePoint: AxisPoint | null = null;

  private _distanceX: number = 0;

  private _distanceY: number = 0;

  // private _cursor: CrossCursor | null = null;

  private _hasPanned: boolean = false;

  private _pressSeq: number = 0;

  private _context: EngineContext | null = null;

  private _renderer: Renderer | null = null;

  private _ticker: Ticker | null = null;

  /**
   * 以鼠标为中心缩放时的坐标
   */
  private _scaleCenter: AxisPoint = {
    x: 0,
    y: 0,
  };

  private _initialBackgroundOffset: AxisPoint = {
    x: 0,
    y: 0,
  };

  private _initialBackgroundScale: number = 1;

  public set initialBackgroundScale(scale: number) {
    this._initialBackgroundScale = scale;
    this._transformVersion += 1;
  }

  public get initialBackgroundScale() {
    return this._initialBackgroundScale;
  }

  public set initialBackgroundOffset(offset: AxisPoint) {
    this._initialBackgroundOffset = offset;
    this._transformVersion += 1;
  }

  public get initialBackgroundOffset() {
    return this._initialBackgroundOffset;
  }

  public get transformVersion() {
    return this._transformVersion;
  }

  public get offsetX() {
    return this._x;
  }

  public get offsetY() {
    return this._y;
  }

  constructor({ renderer }: AxisParams) {
    this._context = getActiveEngineContext();
    this._createTicker();
    this._bindEvents();
    // this._cursor = new CrossCursor({ x: 0, y: 0, ...cursor });
    this._renderer = renderer;
    // NOTE: debug
    // this._renderRBushTree();
  }

  private get _emitter() {
    return this._context?.eventEmitter ?? eventEmitter;
  }

  private _bindEvents() {
    /**
     * NOTE: 画布元素的事件监听都应该在这里绑定，而不是在分散具体的工具中绑定
     */
    const emitter = this._emitter;
    emitter.on(EInternalEvent.RightMouseDown, this._handleMoveStart);
    emitter.on(EInternalEvent.LeftMouseDown, this._handleLeftMouseDown);
    emitter.on(EInternalEvent.MouseMove, this._handleMouseMove);
    emitter.on(EInternalEvent.LeftMouseUp, this._handleLeftMouseUp);
    emitter.on(EInternalEvent.RightMouseUp, this._handleRightMouseUp);
    emitter.on(EInternalEvent.Wheel, this._handleScroll);
    emitter.on(EInternalEvent.KeyUp, this._handleKeyUp);

    if (typeof window !== 'undefined') {
      window.addEventListener('mouseup', this._handleWindowMouseUp, false);
      window.addEventListener('blur', this._handleWindowBlur, false);
    }
  }

  private _offEvents() {
    const emitter = this._emitter;
    emitter.off(EInternalEvent.RightMouseDown, this._handleMoveStart);
    emitter.off(EInternalEvent.LeftMouseDown, this._handleLeftMouseDown);
    emitter.off(EInternalEvent.MouseMove, this._handleMouseMove);
    emitter.off(EInternalEvent.LeftMouseUp, this._handleLeftMouseUp);
    emitter.off(EInternalEvent.RightMouseUp, this._handleRightMouseUp);
    emitter.off(EInternalEvent.Wheel, this._handleScroll);
    emitter.off(EInternalEvent.KeyUp, this._handleKeyUp);

    if (typeof window !== 'undefined') {
      window.removeEventListener('mouseup', this._handleWindowMouseUp, false);
      window.removeEventListener('blur', this._handleWindowBlur, false);
    }
  }

  private _handleWindowMouseUp = (e: MouseEvent) => {
    if (e.target === this._renderer?.canvas) {
      return;
    }

    if (!this._startPanPoint && !this._startMovePoint) {
      return;
    }

    runWithEngineContext(this._context, () => {
      const wasPanning = this._hasPanned;
      this._startPanPoint = null;
      this._startMovePoint = null;
      this._hasPanned = false;
      this._distanceX = 0;
      this._distanceY = 0;

      if (wasPanning) {
        this._emitter.emit(EInternalEvent.PanEnd, e);
      }

      if (cursorManager?.currentCursor === 'grabbing' || cursorManager?.currentCursor === 'grab') {
        this._recoverCursor();
        this._context?.markDirty({ cursor: true });
        this._ticker?.requestUpdate();
      }
    });
  };

  private _handleWindowBlur = () => {
    if (
      !this._startPanPoint &&
      !this._startMovePoint &&
      cursorManager?.currentCursor !== 'grabbing' &&
      cursorManager?.currentCursor !== 'grab'
    ) {
      return;
    }

    runWithEngineContext(this._context, () => {
      this._startPanPoint = null;
      this._startMovePoint = null;
      this._hasPanned = false;
      this._distanceX = 0;
      this._distanceY = 0;
      this._recoverCursor();
      this._context?.markDirty({ cursor: true });
      this._ticker?.requestUpdate();
    });
  };

  private _handleKeyUp = () => {
    this._recoverCursor();
  };

  private _handleMoveStart = (e: MouseEvent) => {
    this._pressSeq += 1;
    this._hasPanned = false;
    this._distanceX = 0;
    this._distanceY = 0;

    // 起始点：鼠标点击位置：在画布内的真实坐标
    this._startPanPoint = {
      x: e.offsetX - this._x,
      y: e.offsetY - this._y,
    };

    // 鼠标相对左上角位置
    this._startMovePoint = {
      x: e.offsetX,
      y: e.offsetY,
    };
  };

  private _handleLeftMouseDown = (e: MouseEvent) => {
    this._pressSeq += 1;
    this._hasPanned = false;
    this._startMovePoint = {
      x: e.offsetX,
      y: e.offsetY,
    };

    if (monitor?.keyboard.Space) {
      cursorManager?.grab();
      this._startPanPoint = {
        x: e.offsetX - this._x,
        y: e.offsetY - this._y,
      };
      axis?.rerender();
    }
  };

  private _recoverCursor() {
    if (config?.editable) {
      cursorManager?.activate();
    } else {
      cursorManager?.invokeCursor('disabled');
    }
  }

  private _pan = (e: MouseEvent) => {
    const { _startPanPoint, _startMovePoint } = this;
    const point = {
      x: e.offsetX,
      y: e.offsetY,
    };

    this._distanceX = point.x - _startMovePoint!.x;
    this._distanceY = point.y - _startMovePoint!.y;

    this._x = point.x - _startPanPoint!.x;
    this._y = point.y - _startPanPoint!.y;
    this._transformVersion += 1;

    cursorManager?.invokeCursor('grabbing');
    this._context?.markDirty({ view: true, draft: true });

    this._emitter.emit(EInternalEvent.AxisChange, e);
  };

  private _handleMouseMove = (e: MouseEvent) => {
    if (this._startPanPoint) {
      // 真实浏览器事件中若鼠标左右键均已松开（如系统右键菜单/扩展吞掉 mouseup），自动退出拖拽态防止光标卡死
      if (e.isTrusted && (e.buttons & 3) === 0) {
        this._startPanPoint = null;
        this._startMovePoint = null;
        this._hasPanned = false;
        this._distanceX = 0;
        this._distanceY = 0;
        this._recoverCursor();
        cursorManager?.moveCursor(e.offsetX, e.offsetY);
        this._context?.markDirty({ cursor: true });
        this._ticker?.requestUpdate();
        return;
      }

      // 鼠标尚未实际产生位移时不切入 grabbing 拖拽态，避免零位移抖动导致右键点击切换小手光标
      const dx = this._startMovePoint ? e.offsetX - this._startMovePoint.x : 0;
      const dy = this._startMovePoint ? e.offsetY - this._startMovePoint.y : 0;
      if (!this._hasPanned && dx === 0 && dy === 0) {
        return;
      }

      this._hasPanned = true;
      this._pan(e);
      cursorManager?.invokeCursor('grabbing');
      // 移动画布时隐藏鼠标指针，移动时始终在图片外面
      cursorManager?.moveCursor(Math.min(-this._x - 1, -1), Math.min(-this._y - 1, -1));
    } else {
      this._calcMouseMove(e);
      this._emitter.emit(EInternalEvent.MouseMoveWithoutAxisChange, e);
      cursorManager?.moveCursor(e.offsetX, e.offsetY);
      this._context?.markDirty({ cursor: true });
    }

    // 只要鼠标在画布内移动，触发画布更新
    this._ticker?.requestUpdate();
  };

  private _calcMouseMove(e: MouseEvent) {
    const { _startMovePoint } = this;

    if (!_startMovePoint) {
      return;
    }

    const point = {
      x: e.offsetX,
      y: e.offsetY,
    };

    this._distanceX = point.x - _startMovePoint!.x;
    this._distanceY = point.y - _startMovePoint!.y;
  }

  private _handleLeftMouseUp = () => {
    const seq = this._pressSeq;
    // 内部可能有模块还在使用这些变量，所以延迟清空
    setTimeout(() => {
      if (this._pressSeq !== seq) {
        return;
      }
      runWithEngineContext(this._context, () => {
        this._startMovePoint = null;
        this._startPanPoint = null;
        this._hasPanned = false;

        this._distanceX = 0;
        this._distanceY = 0;

        this._recoverCursor();
      });
    });
  };

  private _handleRightMouseUp = (e: MouseEvent) => {
    const seq = this._pressSeq;
    const hadGrabbingCursor =
      this._hasPanned || cursorManager?.currentCursor === 'grabbing' || cursorManager?.currentCursor === 'grab';

    this._startPanPoint = null;
    this._startMovePoint = null;
    this._hasPanned = false;

    if (!this.isMoved) {
      // 若按下期间曾切到 grabbing/grab（如微移后又回到原点），在派发选中事件前恢复默认光标，
      // 避免光标永久卡在 grabbing，同时不覆盖后续选中命中控制点时设置的光标
      if (hadGrabbingCursor) {
        this._recoverCursor();
        cursorManager?.moveCursor(e.offsetX, e.offsetY);
        this._context?.markDirty({ cursor: true });
        this._ticker?.requestUpdate();
      }
      this._emitter.emit(EInternalEvent.RightMouseUpWithoutAxisChange, e);
    } else {
      // 内部可能有模块还在使用这些变量，所以延迟清空
      setTimeout(() => {
        if (this._pressSeq !== seq) {
          return;
        }
        runWithEngineContext(this._context, () => {
          this._distanceX = 0;
          this._distanceY = 0;

          this._emitter.emit(EInternalEvent.PanEnd, e);
          this._recoverCursor();
          cursorManager?.moveCursor(e.offsetX, e.offsetY);
          this._context?.markDirty({ cursor: true });
          this._ticker?.requestUpdate();
        });
      });
    }
  };

  private _handleScroll = (e: WheelEvent) => {
    // 当前鼠标所在画布屏幕上的坐标（不是在画布坐标系里面）
    const point = {
      x: e.offsetX,
      y: e.offsetY,
    };

    const scaleFactor = e.deltaY < 0 ? SCALE_FACTOR : 1 / SCALE_FACTOR;

    if (this._scale * scaleFactor < Axis.MIN_SCALE || this._scale * scaleFactor > Axis.MAX_SCALE) {
      return;
    }

    // 画布坐标原点距离画布左上角的新的偏移量
    const newX = point.x - (point.x - this._x) * scaleFactor;
    const newY = point.y - (point.y - this._y) * scaleFactor;

    this._scaleCenter = point;

    this._x = newX;
    this._y = newY;
    this._scale *= scaleFactor;
    this._transformVersion += 1;

    this._context?.markDirty({ view: true, draft: true });
    this._ticker?.requestUpdate();

    this._emitter.emit(EInternalEvent.Zoom, e);
    this._emitter.emit(EInternalEvent.AxisChange, e);
  };

  public resetOffset() {
    this._distanceX = 0;
    this._distanceY = 0;
    this._startPanPoint = null;
    this._startMovePoint = null;
    this._hasPanned = false;

    if (cursorManager?.currentCursor === 'grabbing' || cursorManager?.currentCursor === 'grab') {
      this._recoverCursor();
    }
  }

  /**
   * 根据图片的初始位置和缩放比例，计算在画布上的精确位置
   *
   * @description
   * 初始数据加载需要考虑图片的缩放和在画布中的位置。
   * 图片按比例在画布中居中显示，所以要考虑图片在画布中的偏移量和缩放比例。
   * 在加载数据时，数据的原始坐标是以原始图片左上角为原点的坐标；
   * 又因工具的数据结构并不都一致，所以需要各自的Tool中将原始坐标转换为画布中的坐标
   */
  public convertSourceCoordinate(coord: AxisPoint) {
    if (!('x' in coord) || !('y' in coord)) {
      throw new Error('Invalid coordinate');
    }

    const { _initialBackgroundOffset, _initialBackgroundScale } = this;

    return {
      x: coord.x * _initialBackgroundScale + _initialBackgroundOffset.x,
      y: coord.y * _initialBackgroundScale + _initialBackgroundOffset.y,
    };
  }

  /**
   * 由画布上的坐标转换为以原始图片左上角为原点的坐标
   *
   * @param coord 画布上的坐标
   */
  public convertCanvasCoordinate(coord: AxisPoint) {
    if (!('x' in coord) || !('y' in coord)) {
      throw new Error('Invalid coordinate');
    }

    return {
      x: this.convertCanvasCoordinateX(coord.x),
      y: this.convertCanvasCoordinateY(coord.y),
    };
  }

  public convertCanvasCoordinateX(x: number) {
    if (typeof x !== 'number') {
      throw new Error('Invalid x');
    }

    const { _initialBackgroundOffset, _initialBackgroundScale } = this;

    return (x - _initialBackgroundOffset.x) / _initialBackgroundScale;
  }

  public convertCanvasCoordinateY(y: number) {
    if (typeof y !== 'number') {
      throw new Error('Invalid y');
    }

    const { _initialBackgroundOffset, _initialBackgroundScale } = this;

    return (y - _initialBackgroundOffset.y) / _initialBackgroundScale;
  }

  public rerender() {
    runWithEngineContext(this._context, () => {
      const { _renderer } = this;

      this._emitter.emit(EInternalEvent.Render, _renderer?.ctx ?? null);
    });
  }

  /**
   * Debug使用，渲染R-Tree
   */
  private _renderRBushTree() {
    const { ctx } = this._renderer!;

    ctx!.save();
    ctx!.strokeStyle = '#666';
    ctx!.globalAlpha = 1;
    ctx!.lineDashOffset = 2;
    ctx!.setLineDash([2, 2]);
    ctx!.lineWidth = 1;

    console.info('rbush size ==>>', rbush.all().length);

    rbush.all().forEach((item) => {
      const { minX, minY, maxX, maxY } = item;

      ctx!.strokeRect(minX, minY, maxX - minX, maxY - minY);
    });

    ctx!.globalAlpha = 1;
    ctx!.restore();
  }

  /**
   * 创建更新器
   * @returns
   */
  private _createTicker() {
    this._ticker = new Ticker(() => {
      runWithEngineContext(this._context, () => {
        this.rerender();
      });
    });

    this._ticker.start();
  }

  /**
   * 设置画笔的边界区域，超出区域不可绘制
   */
  public setSafeZone(bbox: BBox) {
    if (bbox.minX > bbox.maxX || bbox.minY > bbox.maxY) {
      throw new Error('Invalid bbox');
    }

    if (!bbox) {
      throw new Error('bbox is required');
    }

    if ('minX' in bbox && 'minY' in bbox && 'maxX' in bbox && 'maxY' in bbox) {
      this._safeZone = bbox;
    }
  }

  public isPointSafe(point: AxisPoint) {
    if (!point) {
      throw new Error('point is required');
    }

    if (!('x' in point) && !('y' in point)) {
      throw new Error('Invalid point');
    }

    return this.isSafeX(point.x) && this.isSafeY(point.y);
  }

  public isSafeX(x: number) {
    if (typeof +x !== 'number') {
      throw new Error('Invalid x');
    }

    const { minX, maxX } = this._safeZone;

    return x >= minX && x <= maxX;
  }

  public isSafeY(y: number) {
    if (typeof +y !== 'number') {
      throw new Error('Invalid y');
    }

    const { minY, maxY } = this._safeZone;

    return y >= minY && y <= maxY;
  }

  public getSafeCoordinate(point: AxisPoint) {
    if (!point) {
      throw new Error('point is required');
    }

    if (!('x' in point) && !('y' in point)) {
      throw new Error('Invalid point');
    }

    return {
      x: this.getSafeX(point.x),
      y: this.getSafeY(point.y),
    };
  }

  public getSafeX(x: number) {
    if (typeof x !== 'number') {
      throw new Error('Invalid x');
    }

    const { minX, maxX } = this._safeZone;

    return Math.min(Math.max(x, minX), maxX);
  }

  public getSafeY(y: number) {
    if (typeof y !== 'number') {
      throw new Error('Invalid y');
    }

    const { minY, maxY } = this._safeZone;

    return Math.min(Math.max(y, minY), maxY);
  }

  public get safeZone() {
    return this._safeZone;
  }

  public get scale() {
    return this._scale;
  }

  public setScale(value: number) {
    if (typeof value !== 'number' || Number.isNaN(value) || value <= 0) {
      console.error('Invalid scale');

      return;
    }

    const { renderer, _scale } = this;
    if (!renderer) {
      return;
    }

    const clampedValue = Math.min(Axis.MAX_SCALE, Math.max(Axis.MIN_SCALE, value));
    const canvas = renderer.canvas;
    const domWidth = canvas.width / renderer.ratio;
    const domHeight = canvas.height / renderer.ratio;

    this._scale = clampedValue;
    // 设置画布偏移量，使得缩放中心点不变
    this._scaleCenter = {
      x: domWidth / 2,
      y: domHeight / 2,
    };
    const newX = this._scaleCenter.x - (this._scaleCenter.x - this._x) * (clampedValue / _scale);
    const newY = this._scaleCenter.y - (this._scaleCenter.y - this._y) * (clampedValue / _scale);
    this._x = newX;
    this._y = newY;
    this._transformVersion += 1;

    this._context?.markDirty({ view: true, draft: true });
    this._emitter.emit(EInternalEvent.Zoom);
    this._emitter.emit(EInternalEvent.AxisChange);
    this.rerender();
  }

  public resetScale(value?: number) {
    const targetScale = typeof value === 'number' ? value : 1 / (this._initialBackgroundScale || 1);
    this.setScale(targetScale);
  }

  /** @deprecated Use `setScale` or `resetScale` instead (kept for backward compatibility). */
  public restScale(value: number) {
    this.setScale(value);
  }

  public zoomIn(factor = SCALE_FACTOR) {
    this.setScale(this._scale * factor);
  }

  public zoomOut(factor = SCALE_FACTOR) {
    this.setScale(this._scale / factor);
  }

  /**
   * 将画布居中显示
   */
  public center() {
    const { renderer, safeZone } = this;

    if (!renderer) {
      return;
    }

    const { canvas } = renderer!;

    const domWidth = canvas.width / renderer!.ratio;
    const domHeight = canvas.height / renderer!.ratio;
    const imageCenterX = safeZone.minX + (safeZone.maxX - safeZone.minX) / 2;
    const imageCenterY = safeZone.minY + (safeZone.maxY - safeZone.minY) / 2;
    const canvasCenterX = domWidth / 2;
    const canvasCenterY = domHeight / 2;

    const offsetX = imageCenterX - canvasCenterX;
    const offsetY = imageCenterY - canvasCenterY;

    this._x = this._x - offsetX;
    this._y = this._y - offsetY;
    this._transformVersion += 1;

    this._context?.markDirty({ view: true, draft: true });
    this._emitter.emit(EInternalEvent.AxisChange);
    // bbox需要zoom来触发更新
    this._emitter.emit(EInternalEvent.Zoom);
    this.rerender();
  }

  public get offset() {
    return {
      x: this._x,
      y: this._y,
    };
  }

  public get distance() {
    return {
      x: this._distanceX,
      y: this._distanceY,
    };
  }

  public get isMoved() {
    return this._distanceX !== 0 || this._distanceY !== 0;
  }

  /** 是否正在拖拽平移画布（右键拖动或空格+左键拖动） */
  public get isPanning() {
    return this._startPanPoint !== null;
  }

  /**
   * 获取缩放后的坐标
   *
   * @description
   *
   * 以线段为例，首先定义以下变量：
   * (x1, y1) 和 (x2, y2)：线段的起点和终点坐标
   * (cx, cy)：缩放中心点的坐标
   * scale：缩放比例
   * _x 和 _y：偏移量
   *
   * new_x1 = _x + (cx + (x1 - cx) * scale)
   *                     └-----------------┘  ┐
   * new_y1 = _y + (cy + (y1 - cy) * scale)    → 是根据缩放中心(cx, cy)，将线段起点(x1,y1)进行缩放后的新坐标。
   *                     └-----------------┘  ┘
   * new_x2 = _x + (cx + (x2 - cx) * scale)
   *               └-----------------------┘  ┐
   * new_y2 = _y + (cy + (y2 - cy) * scale)    → 是将缩放后的坐标重新平移到原来的位置。因为初始的缩放是以(cx,cy)为原点，所以要加上cx和cy将缩放后的坐标平移到正确的位置。
   *               └-----------------------┘  ┘
   *         └----------------↓------------┘
   *         这是最终偏移量后的坐标。由于画布可能有一定的偏移量（_x 和 _y），所以需要把这个偏移量也考虑进去。
   *
   * @param originCoord 原始坐标
   * @returns 缩放后的坐标
   */
  public getScaledCoord(originCoord: AxisPoint): AxisPoint {
    const { x, y } = originCoord;

    return {
      x: this.getScaledX(x),
      y: this.getScaledY(y),
    };
  }

  public getOriginalCoord(scaledCoord: AxisPoint): AxisPoint {
    const { x, y } = scaledCoord;

    return {
      x: this.getOriginalX(x),
      y: this.getOriginalY(y),
    };
  }

  public getOriginalX(x: number) {
    const { _x, _scale } = this;

    return (x - _x) / _scale;
  }

  public getOriginalY(y: number) {
    const { _y, _scale } = this;

    return (y - _y) / _scale;
  }

  public getScaledX(x: number) {
    return this._x + x * this._scale;
  }

  public getScaledY(y: number) {
    return this._y + y * this._scale;
  }

  /** 判断坐标集合内坐标是否在安全区内 */
  public isCoordinatesSafe(coordinates: AxisPoint[] | AxisPoint[][]) {
    if (!Array.isArray(coordinates)) {
      throw new Error('Invalid coordinates');
    }

    let safeX: undefined | boolean;
    let safeY: undefined | boolean;

    // 保证x轴和y轴丝滑移动，x和y不互相影响
    for (let i = 0; i < coordinates.length; i++) {
      if (Array.isArray(coordinates[i])) {
        const result = this.isCoordinatesSafe(coordinates[i] as AxisPoint[]);

        safeX = safeX === false ? false : result[0];
        safeY = safeY === false ? false : result[1];

        continue;
      }

      const coordinate = coordinates[i] as AxisPoint;

      const dx = coordinate.x + this.distance.x;
      const dy = coordinate.y + this.distance.y;
      const startCoord = { x: dx, y: dy };

      safeX = safeX === false ? false : this.isSafeX(startCoord.x);
      safeY = safeY === false ? false : this.isSafeY(startCoord.y);

      // 如果已经确定某个方向不安全，则无需再检查其余形状
      if (safeX === false && safeY === false) {
        break;
      }
    }

    return [safeX, safeY];
  }

  public get renderer() {
    return this._renderer;
  }

  public destroy() {
    this._offEvents();
    this._ticker?.stop();
    this._ticker = null;
  }
}
