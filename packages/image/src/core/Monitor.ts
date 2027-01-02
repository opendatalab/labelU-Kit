import { config } from '@/singletons/annotationConfig';

import { EInternalEvent } from '../enums';
import { axis, eventEmitter, rbush } from '../singletons';
import type { AnnotationShape, AnnotationTool, GroupInAnnotation, ToolName } from '../interface';
import { Group } from '../shapes';
import type { EngineContext } from './EngineContext';
import { getActiveEngineContext, runWithEngineContext } from './EngineContext';

const keyEventMapping = {
  Space: EInternalEvent.Space,
  Shift: EInternalEvent.Shift,
  Alt: EInternalEvent.Alt,
  Control: EInternalEvent.Control,
  Backspace: EInternalEvent.BackSpace,
  Delete: EInternalEvent.Delete,
  Escape: EInternalEvent.Escape,
  Meta: EInternalEvent.Meta,
};

type EventKeyName = keyof typeof keyEventMapping;

export interface MonitorOption {
  getTools: () => Map<ToolName, AnnotationTool>;
}

/**
 * 画布监控器
 *
 * @description 用于监控画布的变化，包括画布的大小、缩放比例、偏移量等
 */
export class Monitor {
  private static _instances: Set<Monitor> = new Set();

  private static _activeInstance: Monitor | null = null;

  private _context: EngineContext | null = null;

  private _canvas: HTMLCanvasElement;

  public hoveredGroup: GroupInAnnotation | null = null;

  public hoveredShape: AnnotationShape | null = null;

  public selectedAnnotationId: string | null = null;

  private _options: MonitorOption;

  // TODO: 清空标注时这里也要清空
  private _orderIndexedAnnotationIds: string[] = [];

  private _enabled: boolean = false;

  /** 键盘按键记录 */
  private _keyStatus: Record<EventKeyName, boolean> = {
    Space: false,
    Shift: false,
    Alt: false,
    Control: false,
    Backspace: false,
    Delete: false,
    Meta: false,
    Escape: false,
  };

  constructor(canvas: HTMLCanvasElement, options: MonitorOption) {
    if (!canvas) {
      throw Error('canvas is required');
    }

    this._context = getActiveEngineContext();
    this._canvas = canvas;
    this._options = options;
    this._enabled = true;

    Monitor._instances.add(this);
    Monitor._activeInstance = this;

    this._bindEvents();
  }

  private get _emitter() {
    return this._context?.eventEmitter ?? eventEmitter;
  }

  private _isKeyboardTarget() {
    return Monitor._instances.size <= 1 || Monitor._activeInstance === this;
  }

  private _handleFocusEnter = () => {
    Monitor._activeInstance = this;
  };

  private _bindCanvasEvents(canvas: HTMLCanvasElement) {
    canvas.addEventListener('mouseenter', this._handleFocusEnter, false);
    canvas.addEventListener('mousedown', this._handleMouseDown, false);
    canvas.addEventListener('contextmenu', this._handleContextMenu, false);
    canvas.addEventListener('mousemove', this._handleMouseMove, false);
    canvas.addEventListener('mouseup', this._handleMouseUp, false);
    canvas.addEventListener('wheel', this._handleWheel, false);
  }

  private _unbindCanvasEvents(canvas: HTMLCanvasElement) {
    canvas.removeEventListener('mouseenter', this._handleFocusEnter);
    canvas.removeEventListener('mousedown', this._handleMouseDown);
    canvas.removeEventListener('contextmenu', this._handleContextMenu);
    canvas.removeEventListener('mousemove', this._handleMouseMove);
    canvas.removeEventListener('mouseup', this._handleMouseUp);
    canvas.removeEventListener('wheel', this._handleWheel);
  }

  /**
   * 渲染后端热降级（WebGL2 -> Canvas2D）替换 <canvas> 元素时，无缝迁移 DOM 事件监听。
   */
  public setCanvas(newCanvas: HTMLCanvasElement) {
    if (!newCanvas || newCanvas === this._canvas) {
      return;
    }

    this._unbindCanvasEvents(this._canvas);
    this._canvas = newCanvas;
    this._bindCanvasEvents(this._canvas);
  }

  private _bindEvents() {
    const { _canvas } = this;
    /**
     * NOTE: 画布元素的事件监听都应该在这里绑定，而不是在分散具体的工具中绑定
     */
    this._bindCanvasEvents(_canvas);
    document.addEventListener('keydown', this._handleKeyDown, false);
    document.addEventListener('keyup', this._handleKeyUp, false);

    this._emitter.on(EInternalEvent.RightMouseUpWithoutAxisChange, this._handleRightMouseUp);
    this._emitter.on('delete', this._updateOrderIndexedAnnotationIds);
    this._emitter.on('clear', this._handleClear);
  }

  private _handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private _isEditableTarget(target: EventTarget | null) {
    if (!(target instanceof HTMLElement)) {
      return false;
    }

    const tagName = target.tagName.toLowerCase();
    return ['input', 'textarea', 'select'].includes(tagName) || target.isContentEditable;
  }

  private _handleKeyDown = (e: KeyboardEvent) => {
    if (!this._isKeyboardTarget() || this._isEditableTarget(e.target)) {
      return;
    }

    runWithEngineContext(this._context, () => {
      const isSpace = e.key === ' ';
      const mappedEvent = isSpace ? EInternalEvent.Space : keyEventMapping[e.key as EventKeyName];

      if (mappedEvent) {
        e.preventDefault();
        this._updateKeyStatus(e.key, true);

        if (!config?.editable && !isSpace) {
          return;
        }

        this._emitter.emit(mappedEvent, e);
      }

      if (!config?.editable && !isSpace) {
        return;
      }

      this._emitter.emit(EInternalEvent.KeyDown, e);
    });
  };

  private _handleKeyUp = (e: KeyboardEvent) => {
    if (!this._isKeyboardTarget() || this._isEditableTarget(e.target)) {
      return;
    }

    runWithEngineContext(this._context, () => {
      const isSpace = e.key === ' ';

      if (isSpace || keyEventMapping[e.key as EventKeyName]) {
        e.preventDefault();
        this._updateKeyStatus(e.key, false);
      }

      if (!config?.editable && !isSpace) {
        return;
      }

      this._emitter.emit(EInternalEvent.KeyUp, e);
    });
  };

  private _updateKeyStatus(key: string, value: boolean) {
    if (key === ' ') {
      this._keyStatus.Space = value;
    } else {
      this._keyStatus[key as EventKeyName] = value;
    }
  }

  private _updateOrderIndexedAnnotationIds = (data: any) => {
    const { _orderIndexedAnnotationIds } = this;
    const { order } = data;

    if (order === undefined) {
      return;
    }

    _orderIndexedAnnotationIds.splice(order, 1);

    // 删除的标注后面的order往前移动
    const tools = this._options.getTools();
    let draftUpdated = false;
    for (let i = order; i < _orderIndexedAnnotationIds.length; i++) {
      const id = _orderIndexedAnnotationIds[i];

      if (!id) {
        continue;
      }

      for (const tool of tools.values()) {
        if (!tool.drawing?.has(id)) {
          continue;
        }

        const annotation = tool.drawing.get(id);

        if (!annotation) {
          throw Error(`Annotation: ${id} is not found`);
        }

        tool.updateOrder(id, i);

        if (tool.draft && !draftUpdated) {
          tool.draft.data.order -= 1;
          tool.rebuildDraft(tool.draft.data as any);
          draftUpdated = true;
        }
      }
    }

    tools.forEach((tool) => tool.refresh());
  };

  private _handleClear = () => {
    this._orderIndexedAnnotationIds = [];
  };

  private _handleMouseDown = (e: MouseEvent) => {
    if (!this._enabled) {
      return;
    }

    Monitor._activeInstance = this;

    runWithEngineContext(this._context, () => {
      if (e.button === 0) {
        this._emitter.emit(EInternalEvent.LeftMouseDown, e);
      } else if (e.button === 2) {
        this._emitter.emit(EInternalEvent.RightMouseDown, e);
      }
    });
  };

  private _handleMouseMove = (e: MouseEvent) => {
    if (!this._enabled) {
      return;
    }

    e.preventDefault();

    runWithEngineContext(this._context, () => {
      this._emitter.emit(EInternalEvent.MouseMove, e);
      this._handleMouseOver(e);
    });
  };

  private _handleMouseUp = (e: MouseEvent) => {
    if (!this._enabled) {
      return;
    }

    e.preventDefault();

    runWithEngineContext(this._context, () => {
      if (e.button === 0) {
        this._emitter.emit(EInternalEvent.LeftMouseUp, e);
      } else if (e.button === 2) {
        this._emitter.emit(EInternalEvent.RightMouseUp, e);
      }

      this._emitter.emit('mouseup', e);
    });
  };

  private _handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    Monitor._activeInstance = this;

    runWithEngineContext(this._context, () => {
      this._emitter.emit(EInternalEvent.Wheel, e);
    });
  };

  /**
   * 全局处理鼠标移动事件
   * TODO: 消灭any
   * @description 用于处理鼠标移动到标注上时，触发标注的 hover 事件；同时，选中标注的逻辑也会依赖此处理函数
   */
  private _handleMouseOver = (e: MouseEvent) => {
    // 拖拽平移画布期间不需要悬浮命中检测；此时空间索引的更新是延迟合并的，跳过可避免每次移动都触发索引重建
    if (axis?.isPanning) {
      return;
    }

    const { hoveredGroup, hoveredShape } = this;
    const currentAxis = this._context?.axis ?? axis;
    const currentRBush = this._context?.rbush ?? rbush;
    const rbushItems = currentRBush.scanCanvasObject({ x: e.offsetX, y: e.offsetY });
    let maxOrder = -1;
    let maxOrderGroup: any | null = null;
    let topGroup: any | null = null;

    const oldHoveredShape = hoveredShape;

    for (const rbushItem of rbushItems) {
      if (rbushItem._group) {
        const isUnderCursor = rbushItem._group.isShapesUnderCursor({
          x: e.offsetX,
          y: e.offsetY,
        });

        // 隐藏的标注不触发事件
        if (isUnderCursor && rbushItem._group.shapes[0]?.style.opacity !== 0) {
          if (rbushItem._group.order >= maxOrder) {
            maxOrder = rbushItem._group.order;
            maxOrderGroup = rbushItem._group;
          }

          // NOTE: 曲线的控制点是一个group，不是shape，单独处理
          // @ts-ignore
          if (rbushItem._group.IS_CONTROL) {
            topGroup = rbushItem._group;
            break;
          }

          if (rbushItem._group.isTop) {
            topGroup = rbushItem._group;
          }
        }
      } else if (rbushItem._shape && rbushItem._shape.isUnderCursor({ x: e.offsetX, y: e.offsetY })) {
        this.hoveredShape = rbushItem._shape as any;
      }
    }
    // 优先置顶/控制组，其次取 order 最大的 group
    const lastGroup = topGroup || maxOrderGroup;

    // 向group发送鼠标悬浮事件
    if (lastGroup) {
      const groupChanged = !hoveredGroup || hoveredGroup.id !== lastGroup.id;
      if (groupChanged) {
        if (hoveredGroup) {
          // 向上一次hover的group发送鼠标离开事件，避免多个group同时hover
          hoveredGroup.emit(EInternalEvent.MouseOut, e);
          hoveredGroup.each((shape) => {
            shape.emit(EInternalEvent.ShapeOut, e);
          });
        }
        lastGroup.emit(EInternalEvent.MouseOver, e);
      }

      lastGroup.reverseEach((shape: any) => {
        // 曲线的slopeEdge是一个group，不是shape
        if (shape instanceof Group) {
          shape.reverseEach((innerShape: any) => {
            if (innerShape.isUnderCursor({ x: e.offsetX, y: e.offsetY })) {
              if (!this.hoveredShape || this.hoveredShape.id !== innerShape.id) {
                innerShape.emit(EInternalEvent.ShapeOver, e, innerShape);
              }

              if (hoveredShape && hoveredShape.id !== innerShape.id) {
                hoveredShape.emit(EInternalEvent.ShapeOut, e, hoveredShape);
              }

              this.hoveredShape = innerShape;
              // 只给一个shape发送事件，避免多个shape同时hover
              return false;
            }
          });
          return false;
        } else if (shape.isUnderCursor({ x: e.offsetX, y: e.offsetY })) {
          if (!this.hoveredShape || this.hoveredShape.id !== shape.id) {
            shape.emit(EInternalEvent.ShapeOver, e, shape);
          }

          this.hoveredShape = shape;
          // 只给一个shape发送事件，避免多个shape同时hover
          return false;
        }
      });

      if (oldHoveredShape && oldHoveredShape.id !== this.hoveredShape?.id) {
        oldHoveredShape.emit(EInternalEvent.ShapeOut, e, oldHoveredShape);
      }

      this.hoveredGroup = lastGroup;
    } else {
      if (hoveredGroup) {
        hoveredGroup.emit(EInternalEvent.MouseOut, e);
        hoveredGroup.each((shape) => {
          shape.emit(EInternalEvent.ShapeOut, e);
        });
        this._emitter.emit(EInternalEvent.NoTarget, e);
        this.hoveredGroup = null;
      }

      if (this.hoveredShape && (!oldHoveredShape || oldHoveredShape.id !== this.hoveredShape.id)) {
        this.hoveredShape.emit(EInternalEvent.ShapeOver, e, this.hoveredShape);
      }

      if (oldHoveredShape && !oldHoveredShape.isUnderCursor({ x: e.offsetX, y: e.offsetY })) {
        oldHoveredShape.emit(EInternalEvent.ShapeOut, e, oldHoveredShape);
        if (this.hoveredShape?.id === oldHoveredShape.id) {
          this.hoveredShape = null;
        }
      }

      if (currentRBush.nearestPoint) {
        currentRBush.nearestPoint.destroy();
        currentRBush.nearestPoint = null;
      }
      void currentAxis;
    }
  };

  /**
   * 获取键盘状态
   */
  public get keyboard() {
    return this._keyStatus;
  }

  public disable() {
    this._enabled = false;
  }

  public enable() {
    this._enabled = true;
  }

  /**
   * 处理全局的右键事件
   *
   * @description 右键点击选中和取消选中标注
   */
  private _handleRightMouseUp = (e: MouseEvent) => {
    if (!config?.editable) {
      return;
    }

    const { hoveredGroup, selectedAnnotationId } = this;

    if (hoveredGroup) {
      if (selectedAnnotationId && hoveredGroup.id !== selectedAnnotationId) {
        this.selectedAnnotationId = null;
      }

      hoveredGroup.emit(EInternalEvent.Select, e);
      this.selectedAnnotationId = hoveredGroup.id;
    }

    eventEmitter.emit('rightClick', e, hoveredGroup?.id);
  };

  public setSelectedAnnotationId(id: string | null) {
    this.selectedAnnotationId = id;
  }

  public setOrderIndexedAnnotationIds(order: number, id: string) {
    if (typeof order !== 'number') {
      throw Error('order must be a number');
    }

    if (typeof id !== 'string') {
      throw Error('id must be a string');
    }

    this._orderIndexedAnnotationIds[order] = id;
  }

  public getMaxOrder() {
    if (this._orderIndexedAnnotationIds.length === 0) {
      return 0;
    }

    return this._orderIndexedAnnotationIds.length - 1;
  }

  public getNextOrder() {
    return this.getMaxOrder() + 1;
  }

  public destroy() {
    const { _canvas } = this;

    Monitor._instances.delete(this);
    if (Monitor._activeInstance === this) {
      Monitor._activeInstance = Monitor._instances.values().next().value ?? null;
    }

    this._unbindCanvasEvents(_canvas);
    document.removeEventListener('keydown', this._handleKeyDown);
    document.removeEventListener('keyup', this._handleKeyUp);

    this._emitter.off(EInternalEvent.RightMouseUpWithoutAxisChange, this._handleRightMouseUp);
    this._emitter.off('delete', this._updateOrderIndexedAnnotationIds);
    this._emitter.off('clear', this._handleClear);
  }
}
