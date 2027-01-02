import Color from 'color';

import type { ColorRGBA } from './types';

const COLOR_CACHE = new Map<string, ColorRGBA>();
const MAX_COLOR_CACHE = 512;

export const TRANSPARENT_RGBA: ColorRGBA = [0, 0, 0, 0];

/**
 * 将 CSS 颜色字符串解析为归一化 RGBA 浮点四元组 [0..1, 0..1, 0..1, 0..1]，并做缓存避免热路径重复解析。
 */
export function parseColorRGBA(input?: string): ColorRGBA {
  if (!input || input === 'transparent' || input === 'none') {
    return TRANSPARENT_RGBA;
  }

  const cached = COLOR_CACHE.get(input);
  if (cached) {
    return cached;
  }

  let parsed: ColorRGBA;
  try {
    const c = Color(input);
    const rgb = c.rgb().array();
    parsed = [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, c.alpha()];
  } catch {
    parsed = [0, 0, 0, 1];
  }

  if (COLOR_CACHE.size >= MAX_COLOR_CACHE) {
    COLOR_CACHE.clear();
  }
  COLOR_CACHE.set(input, parsed);
  return parsed;
}

export function isTransparentRGBA(color: ColorRGBA): boolean {
  return color[3] <= 0.0001;
}
