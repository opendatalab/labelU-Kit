import { DEFAULT_BACKGROUND_COLOR } from '../constant';
import { parseColorRGBA } from './color.util';
import { computeArrowTriangle, triangulatePolygon } from './geometry.util';
import { TextAtlas } from './TextAtlas';
import type {
  ActiveBackendType,
  BackgroundRenderState,
  CrossCursorRenderItem,
  DrawCommand,
  IRenderBackend,
  PointRenderItem,
  PolygonFillRenderItem,
  PolylineRenderItem,
  RectRenderItem,
  RenderFrameData,
  TextLabelSpec,
} from './types';
import {
  IMAGE_FRAGMENT_SHADER,
  IMAGE_VERTEX_SHADER,
  POINT_SDF_FRAGMENT_SHADER,
  POINT_SDF_VERTEX_SHADER,
  POLYLINE_FRAGMENT_SHADER,
  POLYLINE_VERTEX_SHADER,
  RECT_SDF_FRAGMENT_SHADER,
  RECT_SDF_VERTEX_SHADER,
  TEXT_ATLAS_FRAGMENT_SHADER,
  TEXT_ATLAS_VERTEX_SHADER,
  TRIANGLE_FILL_FRAGMENT_SHADER,
  TRIANGLE_FILL_VERTEX_SHADER,
} from './WebGL2Shaders';

interface ImageTile {
  texture: WebGLTexture;
  /** 原图上的归一化区域 [0..1] */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  hasMipmap: boolean;
}

interface CompiledProgram {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

export interface WebGL2BackendOptions {
  container: HTMLElement;
  width: number;
  height: number;
  zIndex?: number;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

/**
 * WebGL2 优先渲染后端：
 * - 单 <canvas> 渲染底图（分块纹理 + 实时滤镜 + NEAREST/LINEAR 过滤）
 * - Instanced SDF Rect / Point 屏幕等宽抗锯齿渲染
 * - Earcut 凹多边形填充 + 屏幕空间法线挤出折线/虚线/箭头
 * - TextAtlas 动态纹理图集 + Instanced Quad（含旋转标签）
 * - 完整处理 webglcontextlost / webglcontextrestored 恢复
 */
export class WebGL2Backend implements IRenderBackend {
  public readonly type: ActiveBackendType = 'webgl2';

  public readonly canvas: HTMLCanvasElement;

  public readonly ctx: CanvasRenderingContext2D | null = null;

  public ratio: number;

  private _gl: WebGL2RenderingContext;

  private _container: HTMLElement;

  private _width: number;

  private _height: number;

  private _contextLost = false;

  private _image: HTMLImageElement | null = null;

  private _imageTiles: ImageTile[] = [];

  private _maxTextureSize: number;

  private _textAtlas: TextAtlas;

  private _atlasTextures: (WebGLTexture | null)[] = [];

  private _lastFrame: RenderFrameData | null = null;

  // 若用户注册了自定义 Canvas2D 光标，按需懒创建一层极薄的透明光标画布
  private _customCursorCanvas: HTMLCanvasElement | null = null;

  private _customCursorCtx: CanvasRenderingContext2D | null = null;

  // Shader Programs
  private _imageProg!: CompiledProgram;

  private _rectProg!: CompiledProgram;

  private _pointProg!: CompiledProgram;

  private _triProg!: CompiledProgram;

  private _polylineProg!: CompiledProgram;

  private _textProg!: CompiledProgram;

  // VAOs & Buffers
  private _imageVao!: WebGLVertexArrayObject;

  private _imageVbo!: WebGLBuffer;

  private _rectVao!: WebGLVertexArrayObject;

  private _rectQuadVbo!: WebGLBuffer;

  private _rectInstVbo!: WebGLBuffer;

  private _pointVao!: WebGLVertexArrayObject;

  private _pointQuadVbo!: WebGLBuffer;

  private _pointInstVbo!: WebGLBuffer;

  private _triVao!: WebGLVertexArrayObject;

  private _triVbo!: WebGLBuffer;

  private _polylineVao!: WebGLVertexArrayObject;

  private _polylineVbo!: WebGLBuffer;

  private _textVao!: WebGLVertexArrayObject;

  private _textQuadVbo!: WebGLBuffer;

  private _textInstVbo!: WebGLBuffer;

  // 可复用 CPU 暂存数组，减少 GC
  private _rectScratch: number[] = [];

  private _pointScratch: number[] = [];

  private _triScratch: number[] = [];

  private _polylineScratch: number[] = [];

  private _onContextLostCb?: () => void;

  private _onContextRestoredCb?: () => void;

  /**
   * 尝试创建 WebGL2 上下文；若环境不支持或命中软件渲染（SwiftShader），返回 null 供上层自动降级 Canvas2D。
   */
  public static tryCreate(options: WebGL2BackendOptions): WebGL2Backend | null {
    if (typeof document === 'undefined') {
      return null;
    }

    const canvas = document.createElement('canvas');
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        failIfMajorPerformanceCaveat: true,
      });
    } catch {
      return null;
    }

    if (!gl) {
      return null;
    }

    try {
      return new WebGL2Backend(canvas, gl, options);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[labelu/image] WebGL2 initialization failed, falling back to Canvas 2D:', err);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, options: WebGL2BackendOptions) {
    this.canvas = canvas;
    this._gl = gl;
    this._container = options.container;
    this._onContextLostCb = options.onContextLost;
    this._onContextRestoredCb = options.onContextRestored;
    this.ratio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this._width = options.width || options.container.clientWidth || 1;
    this._height = options.height || options.container.clientHeight || 1;
    this._maxTextureSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096, 8192);
    this._textAtlas = new TextAtlas({ pageSize: Math.min(2048, this._maxTextureSize), dpr: this.ratio });

    this.canvas.style.position = 'absolute';
    this.canvas.style.left = '0';
    this.canvas.style.top = '0';
    this.canvas.style.zIndex = String(options.zIndex ?? 1);
    options.container.appendChild(this.canvas);

    this.canvas.addEventListener('webglcontextlost', this._handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this._handleContextRestored, false);

    this._initGpuResources();
    this.resize(this._width, this._height);
  }

  private _handleContextLost = (e: Event) => {
    e.preventDefault();
    this._contextLost = true;
    this._imageTiles = [];
    this._atlasTextures = [];
    this._onContextLostCb?.();
  };

  private _handleContextRestored = () => {
    this._contextLost = false;
    try {
      this._initGpuResources();
      if (this._image) {
        this._uploadImageTiles(this._image);
      }
      // 标记所有文本图集页重新上传
      for (const page of this._textAtlas.pages) {
        page.needsFullUpload = true;
      }
      if (this._lastFrame) {
        this.renderFrame(this._lastFrame);
      }
      this._onContextRestoredCb?.();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[labelu/image] WebGL2 context restore failed:', err);
    }
  };

  public resize(width: number, height: number) {
    this.ratio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this._width = Math.max(1, width);
    this._height = Math.max(1, height);

    this.canvas.width = Math.round(this._width * this.ratio);
    this.canvas.height = Math.round(this._height * this.ratio);
    this.canvas.style.width = `${this._width}px`;
    this.canvas.style.height = `${this._height}px`;

    if (this._customCursorCanvas && this._customCursorCtx) {
      this._customCursorCanvas.width = this.canvas.width;
      this._customCursorCanvas.height = this.canvas.height;
      this._customCursorCanvas.style.width = `${this._width}px`;
      this._customCursorCanvas.style.height = `${this._height}px`;
      this._customCursorCtx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    }

    if (!this._contextLost) {
      this._gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }

    if (this._textAtlas.setDpr(this.ratio)) {
      for (const page of this._textAtlas.pages) {
        page.needsFullUpload = true;
      }
    }
  }

  /**
   * 上传图片为 WebGL2 纹理（超 MAX_TEXTURE_SIZE 自动分块）。
   * 若因 CORS 限制导致 texImage2D 抛 SecurityError，返回 false，由上层自动降级 Canvas2D。
   */
  public setImage(image: HTMLImageElement | null): boolean {
    this._image = image;
    this._clearImageTiles();

    if (!image || this._contextLost) {
      return true;
    }

    return this._uploadImageTiles(image);
  }

  public clear() {
    if (this._contextLost) {
      return;
    }
    const gl = this._gl;
    const bg = parseColorRGBA(DEFAULT_BACKGROUND_COLOR);
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this._clearCustomCursorCanvas();
  }

  public renderFrame(frame: RenderFrameData) {
    this._lastFrame = frame;
    if (this._contextLost) {
      return;
    }

    const gl = this._gl;
    this._textAtlas.beginFrame();
    this._textAtlas.setDpr(frame.dpr);

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);

    // 1. 清屏背景色
    const bgColor = parseColorRGBA(frame.background?.backgroundColor ?? DEFAULT_BACKGROUND_COLOR);
    gl.clearColor(bgColor[0], bgColor[1], bgColor[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 2. 底图 Pass（分块纹理 + 亮度/对比度/饱和度）
    if (frame.background && this._imageTiles.length > 0) {
      this._renderBackground(frame.background, frame.width, frame.height);
    }

    // 3. 静态标注 Pass（按 order 严格保序 + 连续同类合批）
    this._renderCommandList(frame.staticCommands, frame.width, frame.height, frame.dpr);

    // 4. 草稿 / 绘制中草图 / 吸附点 Pass
    this._renderCommandList(frame.overlayCommands, frame.width, frame.height, frame.dpr);

    // 5. 文本图集 Pass（Instanced Textured Quads，支持旋转）
    if (frame.textLabels.length > 0) {
      this._renderTextLabels(frame.textLabels, frame.width, frame.height);
    }

    // 6. 光标 Pass
    if (frame.customCursorRender) {
      this._renderCustomCursorOverlay(frame.customCursorRender);
    } else {
      this._clearCustomCursorCanvas();
      if (frame.cursor) {
        this._renderCrossCursor(frame.cursor, frame.width, frame.height, frame.dpr);
      }
    }
  }

  public destroy() {
    this.canvas.removeEventListener('webglcontextlost', this._handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this._handleContextRestored);

    if (!this._contextLost) {
      const gl = this._gl;
      this._clearImageTiles();
      for (const tex of this._atlasTextures) {
        if (tex) {
          gl.deleteTexture(tex);
        }
      }
      this._atlasTextures = [];

      const buffers = [
        this._imageVbo,
        this._rectQuadVbo,
        this._rectInstVbo,
        this._pointQuadVbo,
        this._pointInstVbo,
        this._triVbo,
        this._polylineVbo,
        this._textQuadVbo,
        this._textInstVbo,
      ];
      for (const buf of buffers) {
        if (buf) {
          gl.deleteBuffer(buf);
        }
      }

      const vaos = [this._imageVao, this._rectVao, this._pointVao, this._triVao, this._polylineVao, this._textVao];
      for (const vao of vaos) {
        if (vao) {
          gl.deleteVertexArray(vao);
        }
      }

      const progs = [
        this._imageProg,
        this._rectProg,
        this._pointProg,
        this._triProg,
        this._polylineProg,
        this._textProg,
      ];
      for (const p of progs) {
        if (p?.program) {
          gl.deleteProgram(p.program);
        }
      }
    }

    this._textAtlas.destroy();
    this._customCursorCanvas?.remove();
    this._customCursorCanvas = null;
    this._customCursorCtx = null;
    this._image = null;
    this._lastFrame = null;
    this.canvas.remove();
  }

  // ==================== GPU 初始化 ====================

  private _initGpuResources() {
    const gl = this._gl;

    this._imageProg = this._compileProgram(IMAGE_VERTEX_SHADER, IMAGE_FRAGMENT_SHADER, [
      'u_resolution',
      'u_texture',
      'u_brightness',
      'u_contrast',
      'u_saturation',
    ]);
    this._rectProg = this._compileProgram(RECT_SDF_VERTEX_SHADER, RECT_SDF_FRAGMENT_SHADER, ['u_resolution', 'u_dpr']);
    this._pointProg = this._compileProgram(POINT_SDF_VERTEX_SHADER, POINT_SDF_FRAGMENT_SHADER, [
      'u_resolution',
      'u_dpr',
    ]);
    this._triProg = this._compileProgram(TRIANGLE_FILL_VERTEX_SHADER, TRIANGLE_FILL_FRAGMENT_SHADER, ['u_resolution']);
    this._polylineProg = this._compileProgram(POLYLINE_VERTEX_SHADER, POLYLINE_FRAGMENT_SHADER, [
      'u_resolution',
      'u_dpr',
    ]);
    this._textProg = this._compileProgram(TEXT_ATLAS_VERTEX_SHADER, TEXT_ATLAS_FRAGMENT_SHADER, [
      'u_resolution',
      'u_atlas',
    ]);

    // 1. Image VAO
    this._imageVao = gl.createVertexArray()!;
    this._imageVbo = gl.createBuffer()!;
    gl.bindVertexArray(this._imageVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._imageVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    // 2. Instanced Rect VAO (stride = 14 floats = 56 bytes)
    this._rectVao = gl.createVertexArray()!;
    this._rectQuadVbo = gl.createBuffer()!;
    this._rectInstVbo = gl.createBuffer()!;
    gl.bindVertexArray(this._rectVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._rectQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this._rectInstVbo);
    const rectStride = 14 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, rectStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, rectStride, 4 * 4);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, rectStride, 8 * 4);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, rectStride, 12 * 4);
    gl.vertexAttribDivisor(4, 1);

    // 3. Instanced Point VAO (stride = 13 floats = 52 bytes)
    this._pointVao = gl.createVertexArray()!;
    this._pointQuadVbo = gl.createBuffer()!;
    this._pointInstVbo = gl.createBuffer()!;
    gl.bindVertexArray(this._pointVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._pointQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this._pointInstVbo);
    const pointStride = 13 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, pointStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, pointStride, 3 * 4);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, pointStride, 7 * 4);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, pointStride, 11 * 4);
    gl.vertexAttribDivisor(4, 1);

    // 4. Triangle Fill VAO (stride = 6 floats = 24 bytes)
    this._triVao = gl.createVertexArray()!;
    this._triVbo = gl.createBuffer()!;
    gl.bindVertexArray(this._triVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._triVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);

    // 5. Polyline VAO (stride = 11 floats = 44 bytes)
    this._polylineVao = gl.createVertexArray()!;
    this._polylineVbo = gl.createBuffer()!;
    gl.bindVertexArray(this._polylineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._polylineVbo);
    const polyStride = 11 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, polyStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, polyStride, 2 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, polyStride, 6 * 4);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, polyStride, 7 * 4);

    // 6. Instanced Text Atlas VAO (stride = 10 floats = 40 bytes)
    this._textVao = gl.createVertexArray()!;
    this._textQuadVbo = gl.createBuffer()!;
    this._textInstVbo = gl.createBuffer()!;
    gl.bindVertexArray(this._textVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._textQuadVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this._textInstVbo);
    const textStride = 10 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, textStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, textStride, 4 * 4);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, textStride, 8 * 4);
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);
  }

  private _compileProgram(vsSource: string, fsSource: string, uniformNames: string[]): CompiledProgram {
    const gl = this._gl;
    const vs = this._compileShader(gl.VERTEX_SHADER, vsSource);
    const fs = this._compileShader(gl.FRAGMENT_SHADER, fsSource);

    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`WebGL2 program link failed: ${info}`);
    }

    const uniforms: Record<string, WebGLUniformLocation | null> = {};
    for (const name of uniformNames) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }

    return { program, uniforms };
  }

  private _compileShader(type: number, source: string): WebGLShader {
    const gl = this._gl;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`WebGL2 shader compile failed: ${info}`);
    }

    return shader;
  }

  // ==================== 底图纹理分块与绘制 ====================

  private _clearImageTiles() {
    if (!this._contextLost) {
      for (const tile of this._imageTiles) {
        this._gl.deleteTexture(tile.texture);
      }
    }
    this._imageTiles = [];
  }

  private _uploadImageTiles(image: HTMLImageElement): boolean {
    const gl = this._gl;
    const imgW = image.naturalWidth || image.width;
    const imgH = image.naturalHeight || image.height;
    if (imgW <= 0 || imgH <= 0) {
      return true;
    }

    const maxSize = this._maxTextureSize;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);

    try {
      if (imgW <= maxSize && imgH <= maxSize) {
        const tex = this._createImageTexture(image);
        this._imageTiles.push({
          texture: tex,
          x0: 0,
          y0: 0,
          x1: 1,
          y1: 1,
          hasMipmap: true,
        });
        return true;
      }

      // 超大图像自动分块上传
      const tileCanvas = document.createElement('canvas');
      const tileCtx = tileCanvas.getContext('2d');
      if (!tileCtx) {
        return false;
      }

      for (let sy = 0; sy < imgH; sy += maxSize) {
        const sh = Math.min(maxSize, imgH - sy);
        for (let sx = 0; sx < imgW; sx += maxSize) {
          const sw = Math.min(maxSize, imgW - sx);
          tileCanvas.width = sw;
          tileCanvas.height = sh;
          tileCtx.clearRect(0, 0, sw, sh);
          tileCtx.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);

          const tex = this._createImageTexture(tileCanvas);
          this._imageTiles.push({
            texture: tex,
            x0: sx / imgW,
            y0: sy / imgH,
            x1: (sx + sw) / imgW,
            y1: (sy + sh) / imgH,
            hasMipmap: true,
          });
        }
      }
      return true;
    } catch {
      this._clearImageTiles();
      return false;
    }
  }

  private _createImageTexture(source: TexImageSource): WebGLTexture {
    const gl = this._gl;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return texture;
  }

  private _renderBackground(bg: BackgroundRenderState, width: number, height: number) {
    const gl = this._gl;
    gl.useProgram(this._imageProg.program);
    gl.uniform2f(this._imageProg.uniforms.u_resolution, width, height);
    gl.uniform1i(this._imageProg.uniforms.u_texture, 0);
    gl.uniform1f(this._imageProg.uniforms.u_brightness, (bg.brightness + 100) / 100);
    gl.uniform1f(this._imageProg.uniforms.u_contrast, (bg.contrast + 100) / 100);
    gl.uniform1f(this._imageProg.uniforms.u_saturation, (bg.saturation + 100) / 100);

    const rad = (bg.rotate * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);

    const transformPoint = (u: number, v: number): [number, number] => {
      const lx = (u - 0.5) * bg.drawWidth;
      const ly = (v - 0.5) * bg.drawHeight;
      return [bg.centerX + lx * cosR - ly * sinR, bg.centerY + lx * sinR + ly * cosR];
    };

    const magFilter = bg.effectiveScale >= 1 ? gl.NEAREST : gl.LINEAR;

    gl.bindVertexArray(this._imageVao);
    gl.activeTexture(gl.TEXTURE0);

    for (const tile of this._imageTiles) {
      const p00 = transformPoint(tile.x0, tile.y0);
      const p10 = transformPoint(tile.x1, tile.y0);
      const p01 = transformPoint(tile.x0, tile.y1);
      const p11 = transformPoint(tile.x1, tile.y1);

      const verts = new Float32Array([
        p00[0],
        p00[1],
        0,
        0,
        p10[0],
        p10[1],
        1,
        0,
        p01[0],
        p01[1],
        0,
        1,
        p10[0],
        p10[1],
        1,
        0,
        p11[0],
        p11[1],
        1,
        1,
        p01[0],
        p01[1],
        0,
        1,
      ]);

      gl.bindTexture(gl.TEXTURE_2D, tile.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
      gl.bindBuffer(gl.ARRAY_BUFFER, this._imageVbo);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.bindVertexArray(null);
  }

  // ==================== 矢量命令合批渲染（严格保序） ====================

  private _renderCommandList(commands: DrawCommand[], width: number, height: number, dpr: number) {
    if (commands.length === 0) {
      return;
    }

    let i = 0;
    while (i < commands.length) {
      const kind = commands[i].kind;
      let end = i + 1;
      while (end < commands.length && commands[end].kind === kind) {
        end++;
      }

      if (kind === 'rect') {
        this._flushRects(commands, i, end, width, height, dpr);
      } else if (kind === 'point') {
        this._flushPoints(commands, i, end, width, height, dpr);
      } else if (kind === 'polygonFill') {
        this._flushPolygonFills(commands, i, end, width, height);
      } else if (kind === 'polyline') {
        this._flushPolylines(commands, i, end, width, height, dpr);
      }

      i = end;
    }
  }

  private _flushRects(commands: DrawCommand[], start: number, end: number, width: number, height: number, dpr: number) {
    const data = this._rectScratch;
    data.length = 0;
    let count = 0;

    for (let i = start; i < end; i++) {
      const item = (commands[i] as { kind: 'rect'; item: RectRenderItem }).item;
      if (item.opacity <= 0) {
        continue;
      }
      data.push(
        item.x,
        item.y,
        item.width,
        item.height,
        item.fill[0],
        item.fill[1],
        item.fill[2],
        item.fill[3],
        item.stroke[0],
        item.stroke[1],
        item.stroke[2],
        item.stroke[3],
        item.strokeWidth,
        item.opacity,
      );
      count++;
    }

    if (count === 0) {
      return;
    }

    const gl = this._gl;
    gl.useProgram(this._rectProg.program);
    gl.uniform2f(this._rectProg.uniforms.u_resolution, width, height);
    gl.uniform1f(this._rectProg.uniforms.u_dpr, dpr);

    gl.bindVertexArray(this._rectVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._rectInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    gl.bindVertexArray(null);
  }

  private _flushPoints(
    commands: DrawCommand[],
    start: number,
    end: number,
    width: number,
    height: number,
    dpr: number,
  ) {
    const data = this._pointScratch;
    data.length = 0;
    let count = 0;

    for (let i = start; i < end; i++) {
      const item = (commands[i] as { kind: 'point'; item: PointRenderItem }).item;
      if (item.opacity <= 0) {
        continue;
      }
      data.push(
        item.x,
        item.y,
        item.radius,
        item.fill[0],
        item.fill[1],
        item.fill[2],
        item.fill[3],
        item.stroke[0],
        item.stroke[1],
        item.stroke[2],
        item.stroke[3],
        item.strokeWidth,
        item.opacity,
      );
      count++;
    }

    if (count === 0) {
      return;
    }

    const gl = this._gl;
    gl.useProgram(this._pointProg.program);
    gl.uniform2f(this._pointProg.uniforms.u_resolution, width, height);
    gl.uniform1f(this._pointProg.uniforms.u_dpr, dpr);

    gl.bindVertexArray(this._pointVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._pointInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    gl.bindVertexArray(null);
  }

  private _flushPolygonFills(commands: DrawCommand[], start: number, end: number, width: number, height: number) {
    const data = this._triScratch;
    data.length = 0;

    for (let i = start; i < end; i++) {
      const item = (commands[i] as { kind: 'polygonFill'; item: PolygonFillRenderItem }).item;
      if (item.opacity <= 0 || item.fill[3] <= 0.0001 || item.points.length < 3) {
        continue;
      }

      const indices = item.indices ?? triangulatePolygon(item.points, item.cacheKey);
      const r = item.fill[0];
      const g = item.fill[1];
      const b = item.fill[2];
      const a = item.fill[3] * item.opacity;

      for (let t = 0; t < indices.length; t++) {
        const pt = item.points[indices[t]];
        data.push(pt.x, pt.y, r, g, b, a);
      }
    }

    if (data.length === 0) {
      return;
    }

    this._drawTriangles(data, width, height);
  }

  private _drawTriangles(vertexData: number[], width: number, height: number) {
    const gl = this._gl;
    gl.useProgram(this._triProg.program);
    gl.uniform2f(this._triProg.uniforms.u_resolution, width, height);

    gl.bindVertexArray(this._triVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._triVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertexData), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, vertexData.length / 6);
    gl.bindVertexArray(null);
  }

  private _flushPolylines(
    commands: DrawCommand[],
    start: number,
    end: number,
    width: number,
    height: number,
    dpr: number,
  ) {
    const data = this._polylineScratch;
    data.length = 0;
    const arrowTris = this._triScratch;
    arrowTris.length = 0;
    const aaPad = Math.max(1.25 / dpr, 0.85);

    for (let i = start; i < end; i++) {
      const item = (commands[i] as { kind: 'polyline'; item: PolylineRenderItem }).item;
      if (item.opacity <= 0 || item.strokeWidth <= 0 || item.stroke[3] <= 0.0001 || item.points.length < 2) {
        continue;
      }

      const r = item.stroke[0];
      const g = item.stroke[1];
      const b = item.stroke[2];
      const a = item.stroke[3] * item.opacity;
      const halfW = item.strokeWidth * 0.5;
      const extW = halfW + aaPad;

      let dashOn = 0;
      let dashPeriod = 0;
      if (item.lineStyle === 'dashed') {
        const pat = item.dashPattern && item.dashPattern.length >= 2 ? item.dashPattern : [5, 5];
        dashOn = pat[0];
        dashPeriod = pat[0] + pat[1];
      } else if (item.lineStyle === 'dotted') {
        dashOn = 2;
        dashPeriod = 4;
      }

      const pts = item.points;
      const segCount = item.closed ? pts.length : pts.length - 1;
      let arcLen = 0;

      for (let s = 0; s < segCount; s++) {
        const p0 = pts[s];
        const p1 = pts[(s + 1) % pts.length];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-4) {
          continue;
        }

        const nx = (-dy / len) * extW;
        const ny = (dx / len) * extW;

        // 稍微向两端延伸半线宽模拟 round/square 连接，消除折线拐角裂缝
        const capX = (dx / len) * halfW * 0.5;
        const capY = (dy / len) * halfW * 0.5;

        const x0 = p0.x - capX;
        const y0 = p0.y - capY;
        const x1 = p1.x + capX;
        const y1 = p1.y + capY;

        const a0x = x0 + nx;
        const a0y = y0 + ny;
        const b0x = x0 - nx;
        const b0y = y0 - ny;
        const a1x = x1 + nx;
        const a1y = y1 + ny;
        const b1x = x1 - nx;
        const b1y = y1 - ny;

        const nextArcLen = arcLen + len;

        // Triangle 1: a0, b0, a1
        data.push(a0x, a0y, extW, halfW, arcLen, dashOn, dashPeriod, r, g, b, a);
        data.push(b0x, b0y, -extW, halfW, arcLen, dashOn, dashPeriod, r, g, b, a);
        data.push(a1x, a1y, extW, halfW, nextArcLen, dashOn, dashPeriod, r, g, b, a);

        // Triangle 2: b0, b1, a1
        data.push(b0x, b0y, -extW, halfW, arcLen, dashOn, dashPeriod, r, g, b, a);
        data.push(b1x, b1y, -extW, halfW, nextArcLen, dashOn, dashPeriod, r, g, b, a);
        data.push(a1x, a1y, extW, halfW, nextArcLen, dashOn, dashPeriod, r, g, b, a);

        arcLen = nextArcLen;
      }

      // 箭头三角形合批
      if ((item.arrowType === 'single' || item.arrowType === 'double') && pts.length >= 2) {
        const headLen = item.headLength ?? 15;
        const headAngle = item.headAngle ?? Math.PI / 6;
        const pushArrow = (pStart: { x: number; y: number }, pEnd: { x: number; y: number }) => {
          const tri = computeArrowTriangle(pStart, pEnd, headLen, headAngle);
          if (!tri) {
            return;
          }
          arrowTris.push(tri[0].x, tri[0].y, r, g, b, a);
          arrowTris.push(tri[1].x, tri[1].y, r, g, b, a);
          arrowTris.push(tri[2].x, tri[2].y, r, g, b, a);
        };

        pushArrow(pts[0], pts[pts.length - 1]);
        if (item.arrowType === 'double') {
          pushArrow(pts[pts.length - 1], pts[0]);
        }
      }
    }

    if (data.length > 0) {
      const gl = this._gl;
      gl.useProgram(this._polylineProg.program);
      gl.uniform2f(this._polylineProg.uniforms.u_resolution, width, height);
      gl.uniform1f(this._polylineProg.uniforms.u_dpr, dpr);

      gl.bindVertexArray(this._polylineVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this._polylineVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 11);
      gl.bindVertexArray(null);
    }

    if (arrowTris.length > 0) {
      this._drawTriangles(arrowTris, width, height);
    }
  }

  // ==================== 动态文本图集 Pass ====================

  private _syncAtlasTextures() {
    const gl = this._gl;
    const pages = this._textAtlas.pages;

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      let tex = this._atlasTextures[i] ?? null;

      if (!tex) {
        tex = gl.createTexture()!;
        this._atlasTextures[i] = tex;
        page.needsFullUpload = true;
      }

      if (!page.needsFullUpload && page.dirtyRects.length === 0) {
        continue;
      }

      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      if (page.needsFullUpload) {
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page.canvas);
        page.needsFullUpload = false;
        page.dirtyRects = [];
      } else {
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, page.size);
        for (const rect of page.dirtyRects) {
          gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, rect.x);
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, rect.y);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, rect.x, rect.y, rect.w, rect.h, gl.RGBA, gl.UNSIGNED_BYTE, page.canvas);
        }
        page.dirtyRects = [];
      }
    }

    // 还原像素存储参数，避免影响底图纹理上传
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private _renderTextLabels(labels: TextLabelSpec[], viewWidth: number, viewHeight: number) {
    // 收集实例，按 pageIndex 保序合批（单页时 1 次 Instanced Draw Call）
    const batches: { pageIndex: number; data: number[]; count: number }[] = [];

    for (let i = 0; i < labels.length; i++) {
      const spec = labels[i];
      if (!spec.visible || spec.opacity <= 0 || !spec.text) {
        continue;
      }

      const entry = this._textAtlas.getOrCreate({
        text: spec.text,
        backgroundColor: spec.backgroundColor,
        textColor: spec.textColor,
        fontSize: spec.fontSize,
        fontFamily: spec.fontFamily,
        maxWidth: spec.maxWidth,
        paddingX: spec.paddingX,
        paddingY: spec.paddingY,
      });

      if (!entry) {
        continue;
      }

      const pos = spec.getPosition(spec.bindShape, {
        width: entry.logicalWidth,
        height: entry.logicalHeight,
      });

      const diag = Math.hypot(entry.logicalWidth, entry.logicalHeight);
      if (pos.x + diag < 0 || pos.y + diag < 0 || pos.x - diag > viewWidth || pos.y - diag > viewHeight) {
        continue;
      }

      const rotRad = pos.rotate ? (pos.rotate * Math.PI) / 180 : 0;
      const cx = rotRad === 0 ? Math.round(pos.x) + entry.logicalWidth * 0.5 : pos.x + entry.logicalWidth * 0.5;
      const cy = rotRad === 0 ? Math.round(pos.y) + entry.logicalHeight * 0.5 : pos.y + entry.logicalHeight * 0.5;

      let batch = batches[batches.length - 1];
      if (!batch || batch.pageIndex !== entry.pageIndex) {
        batch = { pageIndex: entry.pageIndex, data: [], count: 0 };
        batches.push(batch);
      }

      batch.data.push(
        cx,
        cy,
        entry.logicalWidth,
        entry.logicalHeight,
        entry.u0,
        entry.v0,
        entry.u1,
        entry.v1,
        rotRad,
        spec.opacity,
      );
      batch.count++;
    }

    if (batches.length === 0) {
      return;
    }

    this._syncAtlasTextures();

    const gl = this._gl;
    // TextAtlas 使用预乘 Alpha 混合，彻底消除细小文字边缘黑边
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this._textProg.program);
    gl.uniform2f(this._textProg.uniforms.u_resolution, viewWidth, viewHeight);
    gl.uniform1i(this._textProg.uniforms.u_atlas, 0);

    gl.bindVertexArray(this._textVao);
    gl.activeTexture(gl.TEXTURE0);

    for (const batch of batches) {
      const tex = this._atlasTextures[batch.pageIndex];
      if (!tex) {
        continue;
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindBuffer(gl.ARRAY_BUFFER, this._textInstVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(batch.data), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batch.count);
    }

    gl.bindVertexArray(null);
    // 恢复标准混合
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  // ==================== 光标 Pass ====================

  private _renderCrossCursor(cursor: CrossCursorRenderItem, width: number, height: number, dpr: number) {
    if (!cursor.x && !cursor.y) {
      return;
    }

    const halfW = cursor.strokeWidth * 0.5;
    const snapEdge = (v: number) => Math.round(v * dpr) / dpr;
    const vx0 = snapEdge(cursor.x - halfW);
    const vx1 = Math.max(vx0 + 1 / dpr, snapEdge(cursor.x + halfW));
    const hy0 = snapEdge(cursor.y - halfW);
    const hy1 = Math.max(hy0 + 1 / dpr, snapEdge(cursor.y + halfW));

    const r = cursor.stroke[0];
    const g = cursor.stroke[1];
    const b = cursor.stroke[2];
    const a = cursor.stroke[3] * cursor.opacity;

    // 轴对齐矩形直接按物理像素边界绘制，避免斜线抗锯齿羽化导致 1px 十字线发粗发虚
    const barTris = [
      // 竖线
      vx0,
      0,
      r,
      g,
      b,
      a,
      vx1,
      0,
      r,
      g,
      b,
      a,
      vx0,
      height,
      r,
      g,
      b,
      a,
      vx1,
      0,
      r,
      g,
      b,
      a,
      vx1,
      height,
      r,
      g,
      b,
      a,
      vx0,
      height,
      r,
      g,
      b,
      a,
      // 横线
      0,
      hy0,
      r,
      g,
      b,
      a,
      width,
      hy0,
      r,
      g,
      b,
      a,
      0,
      hy1,
      r,
      g,
      b,
      a,
      width,
      hy0,
      r,
      g,
      b,
      a,
      width,
      hy1,
      r,
      g,
      b,
      a,
      0,
      hy1,
      r,
      g,
      b,
      a,
    ];
    this._drawTriangles(barTris, width, height);

    const dotCommand: DrawCommand[] = [
      {
        kind: 'point',
        item: {
          x: (vx0 + vx1) * 0.5,
          y: (hy0 + hy1) * 0.5,
          radius: cursor.dotRadius,
          fill: cursor.fill,
          stroke: [0, 0, 0, 0],
          strokeWidth: 0,
          opacity: cursor.opacity,
        },
      },
    ];

    this._renderCommandList(dotCommand, width, height, dpr);
  }

  private _renderCustomCursorOverlay(renderFn: (ctx: CanvasRenderingContext2D) => void) {
    if (!this._customCursorCanvas) {
      this._customCursorCanvas = document.createElement('canvas');
      this._customCursorCanvas.style.position = 'absolute';
      this._customCursorCanvas.style.left = '0';
      this._customCursorCanvas.style.top = '0';
      this._customCursorCanvas.style.pointerEvents = 'none';
      this._customCursorCanvas.style.zIndex = '3';
      this._customCursorCanvas.width = this.canvas.width;
      this._customCursorCanvas.height = this.canvas.height;
      this._customCursorCanvas.style.width = `${this._width}px`;
      this._customCursorCanvas.style.height = `${this._height}px`;
      this._customCursorCtx = this._customCursorCanvas.getContext('2d');
      this._customCursorCtx?.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      this._container.appendChild(this._customCursorCanvas);
    }

    if (!this._customCursorCtx) {
      return;
    }

    this._customCursorCtx.save();
    this._customCursorCtx.setTransform(1, 0, 0, 1, 0, 0);
    this._customCursorCtx.clearRect(0, 0, this._customCursorCanvas.width, this._customCursorCanvas.height);
    this._customCursorCtx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    renderFn(this._customCursorCtx);
    this._customCursorCtx.restore();
  }

  private _clearCustomCursorCanvas() {
    if (!this._customCursorCanvas || !this._customCursorCtx) {
      return;
    }
    this._customCursorCtx.save();
    this._customCursorCtx.setTransform(1, 0, 0, 1, 0, 0);
    this._customCursorCtx.clearRect(0, 0, this._customCursorCanvas.width, this._customCursorCanvas.height);
    this._customCursorCtx.restore();
  }
}
