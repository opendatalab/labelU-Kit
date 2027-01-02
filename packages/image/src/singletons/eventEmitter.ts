import EventEmitter from 'eventemitter3';

import type { EventName } from '../core/EngineContext';
import { getActiveEngineContext } from '../core/EngineContext';

export type { EventName };

const fallbackEmitter = new EventEmitter();

function getEmitter() {
  return getActiveEngineContext()?.eventEmitter ?? fallbackEmitter;
}

function on(name: EventName, callback: (...args: any[]) => void) {
  return getEmitter().on(name, callback);
}

function once(name: EventName, callback: (...args: any[]) => void) {
  return getEmitter().once(name, callback);
}

function off(name: EventName, callback: (...args: any[]) => void) {
  return getEmitter().off(name, callback);
}

function emit(name: EventName, ...args: any[]) {
  return getEmitter().emit(name, ...args);
}

function removeAllListeners() {
  return getEmitter().removeAllListeners();
}

export { on, once, off, emit, removeAllListeners };
