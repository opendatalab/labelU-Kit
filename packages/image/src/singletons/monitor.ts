import type { MonitorOption } from '../core/Monitor';
import { Monitor } from '../core/Monitor';
import { getActiveEngineContext, registerSingletonSync } from '../core/EngineContext';

let monitor: Monitor | null = null;

registerSingletonSync((ctx) => {
  monitor = ctx?.monitor ?? null;
});

export function createMonitor(canvas: HTMLCanvasElement, options: MonitorOption) {
  const ctx = getActiveEngineContext();
  const instance = new Monitor(canvas, options);

  if (ctx) {
    ctx.monitor = instance;
  }
  monitor = instance;

  return instance;
}

export { monitor };
