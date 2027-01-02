import { CursorManager } from '@/core/CursorManager';
import { getActiveEngineContext, registerSingletonSync } from '@/core/EngineContext';
import type { AxisPoint } from '@/shapes';

let cursorManager: CursorManager | null = null;

registerSingletonSync((ctx) => {
  cursorManager = ctx?.cursorManager ?? null;
});

export function createCursorManager(container: HTMLDivElement | null, coordinate: AxisPoint, color?: string) {
  const ctx = getActiveEngineContext();
  const instance = new CursorManager(container, coordinate, color);

  if (ctx) {
    ctx.cursorManager = instance;
  }
  cursorManager = instance;

  return instance;
}

export { cursorManager };
