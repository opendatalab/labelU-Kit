import type { AxisParams } from '../core/Axis';
import { Axis } from '../core/Axis';
import { getActiveEngineContext, registerSingletonSync } from '../core/EngineContext';

let axis: Axis | null = null;

registerSingletonSync((ctx) => {
  axis = ctx?.axis ?? null;
});

export function createAxis(params: AxisParams) {
  const ctx = getActiveEngineContext();
  const instance = new Axis(params);

  if (ctx) {
    ctx.axis = instance;
  }
  axis = instance;

  return instance;
}

export { axis };
