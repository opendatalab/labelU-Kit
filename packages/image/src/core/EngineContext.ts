import EventEmitter from 'eventemitter3';

import { DEFAULT_BACKGROUND_COLOR } from '../constant';
import type { EInternalEvent } from '../enums';
import type { ToolName } from '../interface';
import type AnnotatorConfig from './AnnotatorConfig';
import type { Axis } from './Axis';
import type { CursorManager } from './CursorManager';
import type { CustomRBush } from './CustomRBush';
import type { Monitor } from './Monitor';
import type { LabelBase } from '../annotations/Label.base';

export type EventName =
  | EInternalEvent
  | 'hover'
  | 'move'
  | 'change'
  | 'zoom'
  | 'select'
  | 'unselect'
  | 'add'
  | 'delete'
  | 'relatedRelationDelete'
  | 'clear'
  | 'load'
  | 'labelChange'
  | 'attributesChange'
  | 'backgroundImageLoaded'
  | 'toolChange'
  | 'click'
  | 'mouseup'
  | 'dblclick'
  | 'error'
  | 'rightClick'
  | 'contextmenu'
  | 'relationModeStart'
  | 'relationModeEnd'
  | 'relationCreated';

type SingletonSyncListener = (ctx: EngineContext | null) => void;

const _contextStack: EngineContext[] = [];
let _lastActiveContext: EngineContext | null = null;
const _syncListeners: Set<SingletonSyncListener> = new Set();

let _fallbackRBushGetter: (() => CustomRBush | null) | null = null;
let _fallbackAxisGetter: (() => Axis | null) | null = null;

export function registerFallbackRBushGetter(getter: () => CustomRBush | null) {
  _fallbackRBushGetter = getter;
}

export function getFallbackRBushInstance(): CustomRBush | null {
  return _fallbackRBushGetter ? _fallbackRBushGetter() : null;
}

export function registerFallbackAxisGetter(getter: () => Axis | null) {
  _fallbackAxisGetter = getter;
}

export function getFallbackAxisInstance(): Axis | null {
  return _fallbackAxisGetter ? _fallbackAxisGetter() : null;
}

export function registerSingletonSync(listener: SingletonSyncListener): () => void {
  _syncListeners.add(listener);
  return () => {
    _syncListeners.delete(listener);
  };
}

function notifySingletonSync(ctx: EngineContext | null) {
  for (const listener of _syncListeners) {
    listener(ctx);
  }
}

export function getActiveEngineContext(): EngineContext | null {
  return _contextStack.length > 0 ? _contextStack[_contextStack.length - 1] : _lastActiveContext;
}

export function setFallbackEngineContext(ctx: EngineContext | null) {
  _lastActiveContext = ctx;
  if (_contextStack.length === 0) {
    notifySingletonSync(ctx);
  }
}

export function clearDestroyedEngineContext(ctx: EngineContext) {
  if (_lastActiveContext === ctx) {
    _lastActiveContext = null;
    if (_contextStack.length === 0) {
      notifySingletonSync(null);
    }
  }
}

/**
 * 在指定 Annotator 实例上下文中执行同步逻辑，
 * 保证该实例及其子对象访问到的 axis/rbush/monitor/eventEmitter/config/cursorManager 均完全隔离。
 */
export function runWithEngineContext<T>(ctx: EngineContext | null | undefined, fn: () => T): T {
  if (!ctx) {
    return fn();
  }

  _contextStack.push(ctx);
  _lastActiveContext = ctx;
  notifySingletonSync(ctx);

  try {
    return fn();
  } finally {
    _contextStack.pop();
    notifySingletonSync(getActiveEngineContext());
  }
}

export class EngineEventEmitter {
  private _emitter = new EventEmitter();

  private _context: EngineContext;

  constructor(context: EngineContext) {
    this._context = context;
  }

  public on(name: EventName, callback: (...args: any[]) => void) {
    return this._emitter.on(name, callback);
  }

  public once(name: EventName, callback: (...args: any[]) => void) {
    return this._emitter.once(name, callback);
  }

  public off(name: EventName, callback: (...args: any[]) => void) {
    return this._emitter.off(name, callback);
  }

  public emit(name: EventName, ...args: any[]) {
    return runWithEngineContext(this._context, () => this._emitter.emit(name, ...args));
  }

  public removeAllListeners() {
    return this._emitter.removeAllListeners();
  }
}

/**
 * 单个 Annotator 实例的隔离运行时上下文，替代模块级全局单例。
 */
export class EngineContext {
  public config: AnnotatorConfig | null = null;

  public eventEmitter: EngineEventEmitter;

  public rbush: CustomRBush | null = null;

  public axis: Axis | null = null;

  public monitor: Monitor | null = null;

  public cursorManager: CursorManager | null = null;

  /** 实例级全局样式配置 */
  public strokeWidth: number = 2;

  public strokeOpacity: number = 0.9;

  public fillOpacity: number = 0.7;

  public backgroundColor: string = DEFAULT_BACKGROUND_COLOR;

  /** 实例级各工具标签映射 */
  public labelBases: Partial<Record<ToolName, LabelBase>> = {};

  /** 用于将渲染后端标记为脏的回调（由 AnnotatorBase 注册） */
  public markDirty: (flags?: { view?: boolean; static?: boolean; draft?: boolean; cursor?: boolean }) => void =
    () => {};

  constructor() {
    this.eventEmitter = new EngineEventEmitter(this);
  }

  public getLabelBase(toolName: ToolName): LabelBase | undefined {
    return this.labelBases[toolName];
  }

  public setLabelBase(toolName: ToolName, labelBase: LabelBase) {
    this.labelBases[toolName] = labelBase;
  }
}
