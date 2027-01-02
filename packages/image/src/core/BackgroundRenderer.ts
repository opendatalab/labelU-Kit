import EventEmitter from 'eventemitter3';

import type { Renderer, RendererOptions } from './Renderer';
import { axis, eventEmitter } from '../singletons';
import type { AxisPoint } from '../shapes';
import { DEFAULT_BACKGROUND_COLOR } from '../constant';
import type { EngineContext } from './EngineContext';
import { getActiveEngineContext, runWithEngineContext } from './EngineContext';
import type { BackgroundRenderState } from '../renderer/types';

const ImageProperties = ['contrast', 'saturation', 'brightness'] as const;

export interface ImageOption extends RendererOptions {
  url?: string;
  /**
   * 旋转角度
   *
   * @default 0
   */
  rotate?: number;

  /**
   * 对比度
   *
   * @default 0
   */
  contrast?: number;

  /**
   * 饱和度
   *
   * @default 0
   */
  saturation?: number;

  /**
   * 曝光度
   *
   * @default 0
   */
  brightness?: number;
}

export interface BackgroundControllerOptions extends ImageOption {
  renderer?: Renderer;
  onRequestRender?: () => void;
}

/**
 * 背景图像控制器：
 * - 管理图像加载、CORS 检测与自动降级（WebGL2 -> Canvas2D）
 * - 管理旋转、亮度/对比度/饱和度、背景色与安全区计算
 * - 不再额外创建第二个 DOM <canvas>，而是将状态提供给统一的 WebGL2/Canvas2D 渲染后端
 */
export class BackgroundRenderer extends EventEmitter {
  static DEFAULT_OPTIONS: ImageOption = {
    container: typeof document !== 'undefined' ? document.body : (null as any),
    rotate: 0,
    contrast: 0,
    saturation: 0,
    brightness: 0,
    width: 0,
    height: 0,
    zIndex: 1,
  };

  private static _defaultBackgroundColor = DEFAULT_BACKGROUND_COLOR;

  static get BACKGROUND_COLOR(): string {
    return getActiveEngineContext()?.backgroundColor ?? BackgroundRenderer._defaultBackgroundColor;
  }

  static set BACKGROUND_COLOR(value: string) {
    const ctx = getActiveEngineContext();
    if (ctx) {
      ctx.backgroundColor = value;
    } else {
      BackgroundRenderer._defaultBackgroundColor = value;
    }
  }

  protected _context: EngineContext | null = getActiveEngineContext();

  private _renderer: Renderer | null = null;

  private _onRequestRender?: () => void;

  private _image: HTMLImageElement | null = null;

  private _initialScale = 1;

  private _unRotatedWidth: number = 0;

  private _unRotatedHeight: number = 0;

  private _rotatedWidth: number = 0;

  private _rotatedHeight: number = 0;

  private _initialCoordinate: AxisPoint = {
    x: 0,
    y: 0,
  };

  private _rotate: number = 0;

  private _imageUrl: string | null = null;

  private _loadToken = 0;

  public options: ImageOption;

  constructor(options: BackgroundControllerOptions) {
    super();
    const { renderer, onRequestRender, ...rest } = options;
    this.options = {
      ...BackgroundRenderer.DEFAULT_OPTIONS,
      ...rest,
    };
    this._renderer = renderer ?? null;
    this._onRequestRender = onRequestRender;
    this._rotate = options.rotate || 0;
  }

  static createImage(url: string, withCors = false) {
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      if (withCors) {
        image.crossOrigin = 'anonymous';
      }
      image.onload = () => {
        resolve(image);
      };

      image.onerror = (err) => {
        reject(err);
      };
      image.src = url;
    });
  }

  private _shouldUseCorsForUrl(url: string): boolean {
    if (!url || url.startsWith('data:') || url.startsWith('blob:')) {
      return false;
    }
    return this._renderer?.backendType === 'webgl2';
  }

  private _setImageOffset() {
    const { _image, _rotate } = this;
    const { width, height } = this.options;
    const currentAxis = this._context?.axis ?? axis;

    if (!_image || !width || !height) {
      return;
    }

    const containerSizeRatio = width / height;
    const imageWidth = _image.width;
    const imageHeight = _image.height;

    if (!imageWidth || !imageHeight) {
      return;
    }

    let rotatedImageWidth = imageWidth;
    let rotatedImageHeight = imageHeight;

    const multiple = Math.abs(_rotate) % 180;

    switch (multiple) {
      case 90:
        rotatedImageWidth = imageHeight;
        rotatedImageHeight = imageWidth;
        break;

      case 0:
      default:
        rotatedImageWidth = imageWidth;
        rotatedImageHeight = imageHeight;
        break;
    }

    const imageRatio = rotatedImageWidth / rotatedImageHeight;
    let unRotatedWidth = imageWidth;
    let unRotatedHeight = imageHeight;
    let rotatedWidth = rotatedImageWidth;
    let rotatedHeight = rotatedImageHeight;

    // 根据最小比例进行缩放以避免图片被裁剪或遮挡
    if (imageRatio > containerSizeRatio) {
      rotatedWidth = width;
      rotatedHeight = (rotatedImageHeight * width) / rotatedImageWidth;
    } else {
      rotatedHeight = height;
      rotatedWidth = (rotatedImageWidth * height) / rotatedImageHeight;
    }

    switch (multiple) {
      case 90:
        unRotatedWidth = rotatedHeight;
        unRotatedHeight = rotatedWidth;
        break;

      case 0:
      default:
        unRotatedWidth = rotatedWidth;
        unRotatedHeight = rotatedHeight;
        break;
    }

    const offsetX = (width - rotatedWidth) / 2;
    const offsetY = (height - rotatedHeight) / 2;

    this._unRotatedWidth = unRotatedWidth;
    this._unRotatedHeight = unRotatedHeight;
    this._rotatedWidth = rotatedWidth;
    this._rotatedHeight = rotatedHeight;

    this._initialCoordinate = {
      x: offsetX,
      y: offsetY,
    };

    if (currentAxis) {
      currentAxis.initialBackgroundOffset = {
        x: offsetX,
        y: offsetY,
      };
      this._initialScale = unRotatedWidth / imageWidth;
      currentAxis.initialBackgroundScale = this._initialScale;
    } else {
      this._initialScale = unRotatedWidth / imageWidth;
    }
  }

  /**
   * 加载图片：
   * - WebGL2 模式下先以 crossOrigin='anonymous' 加载并上传纹理；
   * - 若因服务端未返回 CORS 导致加载或 texImage2D 失败，自动回退无 CORS 重试并降级到 Canvas 2D 后端。
   */
  public loadImage(url: string, options: Omit<ImageOption, 'url' | 'zIndex'> | undefined): Promise<this> {
    if (!url) {
      throw new Error('image url is required');
    }

    this._imageUrl = url;
    const token = ++this._loadToken;

    if (options) {
      Object.assign(this.options, options);
    }

    const tryCors = this._shouldUseCorsForUrl(url);

    const loadPromise = tryCors
      ? BackgroundRenderer.createImage(url, true)
          .then((img) => ({ img, corsFailed: false }))
          .catch(() =>
            BackgroundRenderer.createImage(url, false).then((img) => ({
              img,
              corsFailed: true,
            })),
          )
      : BackgroundRenderer.createImage(url, false).then((img) => ({ img, corsFailed: false }));

    return loadPromise.then(({ img, corsFailed }) => {
      return runWithEngineContext(this._context, () => {
        if (token !== this._loadToken) {
          return this;
        }

        this._image = img;

        if (this._renderer) {
          if (corsFailed && this._renderer.backendType === 'webgl2') {
            this._renderer.downgradeToCanvas2D('Image server does not send CORS headers for WebGL2 texture upload');
          }

          const uploaded = this._renderer.setImage(img);
          if (!uploaded && this._renderer.backendType === 'webgl2') {
            this._renderer.downgradeToCanvas2D('WebGL2 texImage2D blocked (likely missing CORS headers)');
            this._renderer.setImage(img);
          }
        }

        this._setImageOffset();
        this._requestRender();

        (this._context?.eventEmitter ?? eventEmitter).emit('backgroundImageLoaded', img);

        return this;
      });
    });
  }

  private _requestRender() {
    this._context?.markDirty({ view: true });
    if (this._onRequestRender) {
      this._onRequestRender();
    } else {
      this.render();
    }
  }

  public set rotate(deg: number) {
    this._rotate = deg;
    this.options.rotate = deg;
    this._setImageOffset();
    this._requestRender();
  }

  public get rotate() {
    return this._rotate;
  }

  public set backgroundColor(value: string) {
    if (typeof value !== 'string') {
      // eslint-disable-next-line no-console
      console.warn('background color must be a string');
      return;
    }

    if (this._context) {
      this._context.backgroundColor = value;
    } else {
      BackgroundRenderer.BACKGROUND_COLOR = value;
    }
    this._requestRender();
  }

  public get backgroundColor() {
    return this._context?.backgroundColor ?? BackgroundRenderer.BACKGROUND_COLOR;
  }

  /**
   * 设置图片属性
   * @param key 属性名 contrast | saturation | brightness
   * @param value 属性值 -100 ~ 100
   */
  public attr(key: 'contrast' | 'saturation' | 'brightness', value: number) {
    if (!ImageProperties.includes(key)) {
      throw new Error(`invalid image property ${key}. Valid properties are ${ImageProperties.join(', ')}`);
    }

    Object.assign(this.options, { [key]: value });
    this._requestRender();
  }

  public get image() {
    return this._image;
  }

  public get rotateDegree() {
    return this._rotate;
  }

  /**
   * 重新变化尺寸后，需要重新计算图像偏移位置
   */
  public resize(width: number, height: number) {
    this.options.width = width;
    this.options.height = height;
    this._setImageOffset();
  }

  public clear() {
    // 背景清空由统一渲染帧完成
  }

  /**
   * 计算当前帧的背景渲染参数并同步更新 axis.safeZone
   */
  public getRenderState(): BackgroundRenderState {
    const currentAxis = this._context?.axis ?? axis;
    const bgColor = this.backgroundColor;

    if (!this._image || !currentAxis) {
      return {
        image: this._image,
        backgroundColor: bgColor,
        centerX: 0,
        centerY: 0,
        drawWidth: 0,
        drawHeight: 0,
        rotate: this._rotate,
        brightness: this.options.brightness ?? 0,
        contrast: this.options.contrast ?? 0,
        saturation: this.options.saturation ?? 0,
        effectiveScale: 1,
      };
    }

    const { scale } = currentAxis;
    const coord = currentAxis.getScaledCoord(this._initialCoordinate);

    const rotatedDrawW = this._rotatedWidth * scale;
    const rotatedDrawH = this._rotatedHeight * scale;

    currentAxis.setSafeZone({
      minX: coord.x,
      minY: coord.y,
      maxX: coord.x + rotatedDrawW,
      maxY: coord.y + rotatedDrawH,
    });

    const drawWidth = this._unRotatedWidth * scale;
    const drawHeight = this._unRotatedHeight * scale;
    const effectiveScale = this._image.width > 0 ? drawWidth / this._image.width : 1;

    return {
      image: this._image,
      backgroundColor: bgColor,
      centerX: coord.x + rotatedDrawW / 2,
      centerY: coord.y + rotatedDrawH / 2,
      drawWidth,
      drawHeight,
      rotate: this._rotate,
      brightness: this.options.brightness ?? 0,
      contrast: this.options.contrast ?? 0,
      saturation: this.options.saturation ?? 0,
      effectiveScale,
    };
  }

  public render() {
    // 兼容历史调用：更新 safeZone（真正绘制由统一 RenderFrame 驱动）
    this.getRenderState();
    return this;
  }

  public destroy() {
    this._loadToken += 1;
    this._image = null;
    this._renderer = null;
    this._onRequestRender = undefined;
    this.removeAllListeners();
  }
}
