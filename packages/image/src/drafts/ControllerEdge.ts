import cloneDeep from 'lodash.clonedeep';

import { cursorManager } from '@/singletons/cursorManager';
import type { CursorType } from '@/core/CursorManager';

import { eventEmitter } from '../singletons';
import { EInternalEvent } from '../enums';
import type { AxisPoint, LineParams } from '../shapes';
import { Line } from '../shapes';

export interface ControllerEdgeOptions extends LineParams {
  name?: string;

  disabled?: boolean;
}

type EdgeHandler = (e: MouseEvent, edge: ControllerEdge) => void;

const positionCursorMapping = {
  top: 'ns-resize',
  bottom: 'ns-resize',
  left: 'ew-resize',
  right: 'ew-resize',
  'front-top': 'ns-resize',
  'front-bottom': 'ns-resize',
  'front-right': 'ew-resize',
  'front-left': 'ew-resize',
  'back-top': 'ns-resize',
  'back-bottom': 'ns-resize',
  'back-right': 'ew-resize',
  'back-left': 'ew-resize',
};

export class ControllerEdge extends Line {
  public previousDynamicCoordinate: AxisPoint[] | null = null;

  private _onMoveHandlers: EdgeHandler[] = [];

  private _onMouseDownHandlers: EdgeHandler[] = [];

  private _onMouseUpHandlers: EdgeHandler[] = [];

  private _originalStyle: LineParams['style'] = {};

  private _disabled: boolean = false;

  public name?: string;

  constructor({ name, disabled, ...params }: ControllerEdgeOptions) {
    super(params);

    this.name = name;

    this._disabled = disabled ?? false;

    this._originalStyle = cloneDeep(this.style);

    const emitter = this._context?.eventEmitter ?? eventEmitter;
    emitter.on(EInternalEvent.LeftMouseDown, this._handleMouseDown);
    emitter.on(EInternalEvent.MouseMove, this._handleMouseMove);
    emitter.on(EInternalEvent.LeftMouseUp, this._handleMouseUp);
    this.on(EInternalEvent.ShapeOver, this._onShapeOver);
    this.on(EInternalEvent.ShapeOut, this._onShapeOut);
  }

  private _onShapeOver = () => {
    if (this._disabled) {
      return;
    }

    this.updateStyle({
      strokeWidth: (this._originalStyle?.strokeWidth ?? 4) + 4,
    });

    if (this.name) {
      const cursor = positionCursorMapping[this.name as keyof typeof positionCursorMapping] as CursorType;

      cursorManager?.invokeCursor(cursor);
    }
  };

  private _onShapeOut = () => {
    if (this._disabled) {
      return;
    }

    this.updateStyle(this._originalStyle ?? {});
    cursorManager?.activate();
  };

  private _handleMouseDown = (e: MouseEvent) => {
    if (this._disabled) {
      return;
    }

    if (this.isMouseOver) {
      this.previousDynamicCoordinate = cloneDeep(this.dynamicCoordinate);

      for (const handler of this._onMouseDownHandlers) {
        handler(e, this);
      }
    }
  };

  private _handleMouseMove = (e: MouseEvent) => {
    if (this._disabled) {
      return;
    }

    const { previousDynamicCoordinate, _onMoveHandlers } = this;

    if (!previousDynamicCoordinate) {
      return;
    }

    for (const handler of _onMoveHandlers) {
      handler(e, this);
    }
  };

  private _handleMouseUp = (e: MouseEvent) => {
    if (this._disabled) {
      return;
    }

    const { previousDynamicCoordinate } = this;

    if (!previousDynamicCoordinate) {
      return;
    }

    this.previousDynamicCoordinate = null;

    for (const handler of this._onMouseUpHandlers) {
      handler(e, this);
    }

    eventEmitter.emit('change');
  };

  public set disabled(disabled: boolean) {
    this._disabled = disabled;
  }

  public get disabled() {
    return this._disabled;
  }

  public onMove(handler: EdgeHandler) {
    this._onMoveHandlers.push(handler);
  }

  public onMouseDown(handler: EdgeHandler) {
    this._onMouseDownHandlers.push(handler);
  }

  public onMouseUp(handler: EdgeHandler) {
    this._onMouseUpHandlers.push(handler);
  }

  public destroy() {
    if (this.isMouseOver && !this._disabled) {
      this.isMouseOver = false;
      cursorManager?.activate();
    }
    super.destroy();
    this._onMoveHandlers = [];
    const emitter = this._context?.eventEmitter ?? eventEmitter;
    emitter.off(EInternalEvent.LeftMouseDown, this._handleMouseDown);
    emitter.off(EInternalEvent.MouseMove, this._handleMouseMove);
    emitter.off(EInternalEvent.LeftMouseUp, this._handleMouseUp);
  }
}
