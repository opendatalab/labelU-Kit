import EventEmitter from 'eventemitter3';

import { Canvas2DBackend } from '../renderer/Canvas2DBackend';
import { WebGL2Backend } from '../renderer/WebGL2Backend';
import type { ActiveBackendType, IRenderBackend, RenderBackendMode, RenderFrameData } from '../renderer/types';

export interface RendererOptions {
  container: HTMLElement;
  width: number;
  height: number;
  zIndex: number;
  mode?: RenderBackendMode;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onBackendDowngraded?: (canvas: HTMLCanvasElement, reason: string) => void;
}

/**
 * 统一渲染器门面：
 * - 默认优先尝试 WebGL2Backend（失败或命中软件渲染时自动回落 Canvas2DBackend）
 * - 支持运行时因非 CORS 图片等原因热降级至 Canvas2DBackend，并通知 Monitor 重新绑定画布事件
 */
export class Renderer extends EventEmitter {
  public options: RendererOptions;

  public backend: IRenderBackend;

  private _currentImage: HTMLImageElement | null = null;

  constructor(options: RendererOptions) {
    super();

    this.options = {
      ...options,
      width: options.width || options.container.clientWidth || 1,
      height: options.height || options.container.clientHeight || 1,
      mode: options.mode ?? 'auto',
    };

    this.backend = this._createInitialBackend();
  }

  private _createInitialBackend(): IRenderBackend {
    const { container, width, height, zIndex, mode, onContextLost, onContextRestored } = this.options;

    if (mode !== 'canvas2d') {
      const webgl = WebGL2Backend.tryCreate({
        container,
        width,
        height,
        zIndex,
        onContextLost,
        onContextRestored,
      });
      if (webgl) {
        return webgl;
      }
    }

    return new Canvas2DBackend({
      container,
      width,
      height,
      zIndex,
    });
  }

  public get backendType(): ActiveBackendType {
    return this.backend.type;
  }

  public get canvas(): HTMLCanvasElement {
    return this.backend.canvas;
  }

  public get ctx(): CanvasRenderingContext2D | null {
    return this.backend.ctx;
  }

  public get ratio(): number {
    return this.backend.ratio;
  }

  public setImage(image: HTMLImageElement | null): boolean {
    this._currentImage = image;
    return this.backend.setImage(image);
  }

  /**
   * 运行时从 WebGL2 无缝降级到 Canvas 2D（如遇到未配置 CORS 的外部图片）。
   */
  public downgradeToCanvas2D(reason: string): boolean {
    if (this.backend.type === 'canvas2d') {
      return false;
    }

    // eslint-disable-next-line no-console
    console.warn(`[labelu/image] Falling back from WebGL2 to Canvas 2D: ${reason}`);

    const { container, width, height, zIndex, onBackendDowngraded } = this.options;
    const oldBackend = this.backend;

    const fallback = new Canvas2DBackend({
      container,
      width,
      height,
      zIndex,
    });

    if (this._currentImage) {
      fallback.setImage(this._currentImage);
    }

    oldBackend.destroy();
    this.backend = fallback;
    onBackendDowngraded?.(fallback.canvas, reason);
    return true;
  }

  public renderFrame(frame: RenderFrameData) {
    this.backend.renderFrame(frame);
  }

  public clear(_x1?: number, _y1?: number, _x2?: number, _y2?: number) {
    this.backend.clear();
  }

  public resize(width: number, height: number) {
    this.options.width = width;
    this.options.height = height;
    this.backend.resize(width, height);
  }

  public destroy() {
    this.backend.destroy();
    this._currentImage = null;
  }
}
