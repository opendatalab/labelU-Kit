import type { AnnotatorOptions } from '@/core/AnnotatorConfig';
import AnnotatorConfig from '@/core/AnnotatorConfig';
import { getActiveEngineContext, registerSingletonSync } from '@/core/EngineContext';

let config: AnnotatorConfig | null = null;

registerSingletonSync((ctx) => {
  config = ctx?.config ?? null;
});

export function createConfig(params: AnnotatorOptions) {
  const ctx = getActiveEngineContext();
  const instance = new AnnotatorConfig(params);

  if (ctx) {
    ctx.config = instance;
  }
  config = instance;

  return instance;
}

export { config };
