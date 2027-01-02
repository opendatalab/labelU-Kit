import { CustomRBush } from '../core/CustomRBush';
import { getActiveEngineContext, registerFallbackRBushGetter, registerSingletonSync } from '../core/EngineContext';

let fallbackRBush: CustomRBush | null = null;

function getFallbackRBush() {
  if (!fallbackRBush) {
    fallbackRBush = new CustomRBush();
  }
  return fallbackRBush;
}

let rbush: CustomRBush = getFallbackRBush();

registerFallbackRBushGetter(() => rbush);

registerSingletonSync((ctx) => {
  rbush = ctx?.rbush ?? getFallbackRBush();
});

export function createRBush() {
  const ctx = getActiveEngineContext();
  const instance = new CustomRBush(ctx ?? undefined);

  if (ctx) {
    ctx.rbush = instance;
  }
  rbush = instance;

  return instance;
}

export { rbush };
