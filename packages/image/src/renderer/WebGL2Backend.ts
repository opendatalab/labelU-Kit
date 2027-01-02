import { DEFAULT_BACKGROUND_COLOR } from '../constant';
import { parseColorRGBA } from './color.util';
import { canUseEarcutDirectly, computeArrowWingOffsets, triangulatePolygon } from './geometry.util';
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

type StaticGpuBatch =
  | { kind: 'rect'; vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number }
  | { kind: 'point'; vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number }
  | { kind: 'triangle'; vao: WebGLVertexArrayObject; buffer: WebGLBuffer; vertexCount: number }
  | {
      kind: 'stencilPolygon';
      fanVao: WebGLVertexArrayObject;
      fanBuffer: WebGLBuffer;
      fanVertexCount: number;
      coverVao: WebGLVertexArrayObject;
      coverBuffer: WebGLBuffer;
    }
  | { kind: 'polyline'; vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number };

const ZERO_OFFSET = { x: 0, y: 0 };
const LABEL_LOD_DENSE_THRESHOLD = 200;
const LABEL_LOD_MIN_SCREEN_PX = 20;
const LABEL_COARSE_CULL_MARGIN = 256;
const STENCIL_POLYGON_STATIC_DIRECT_LIMIT = 100;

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

  private _hasStencil = false;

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

  private _polylineQuadVbo!: WebGLBuffer;

  private _polylineInstVbo!: WebGLBuffer;

  private _textVao!: WebGLVertexArrayObject;

  private _textQuadVbo!: WebGLBuffer;

  private _textInstVbo!: WebGLBuffer;

  // 持久化静态层 GPU 批次（仅在 staticVersion 变更时重建，平移/缩放/光标移动零上传）
  private _staticBatches: StaticGpuBatch[] = [];

  private _uploadedStaticVersion = -1;

  private _staticCoordSpace: 'origin' | 'screen' = 'origin';

  // 可复用 CPU 暂存数组与固定大小类型化数组，减少热路径 GC
  private _rectScratch: number[] = [];

  private _pointScratch: number[] = [];

  private _triScratch: number[] = [];

  private _stencilFanScratch: number[] = [];

  private _stencilCoverScratch = new Float32Array(6 * 8);

  private _polylineScratch: number[] = [];

  private _bgVerts = new Float32Array(24);

  private _cursorBarVerts = new Float32Array(12 * 8);

  private _cursorDotVerts = new Float32Array(13);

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
        stencil: true,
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
    this._hasStencil =
      typeof gl.stencilOpSeparate === 'function' && (gl.getContextAttributes?.()?.stencil ?? true) !== false;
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
    this._staticBatches = [];
    this._uploadedStaticVersion = -1;
    this._onContextLostCb?.();
  };

  private _handleContextRestored = () => {
    this._contextLost = false;
    try {
      this._initGpuResources();
      this._staticBatches = [];
      this._uploadedStaticVersion = -1;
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

    // 1. 清屏背景色与模板缓冲
    const bgColor = parseColorRGBA(frame.background?.backgroundColor ?? DEFAULT_BACKGROUND_COLOR);
    gl.clearColor(bgColor[0], bgColor[1], bgColor[2], 1.0);
    if (this._hasStencil) {
      gl.clearStencil(0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    } else {
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 2. 底图 Pass（分块纹理 + 亮度/对比度/饱和度）
    if (frame.background && this._imageTiles.length > 0) {
      this._renderBackground(frame.background, frame.width, frame.height);
    }

    // 3. 静态标注 Pass（支持持久化 GPU VBO + u_viewOffset/u_viewScale 实时变换）
    const viewOffset = frame.viewOffset ?? ZERO_OFFSET;
    const viewScale = frame.viewScale ?? 1;

    if (typeof frame.staticVersion === 'number') {
      if (frame.staticVersion !== this._uploadedStaticVersion) {
        this._rebuildStaticBatches(frame.staticCommands);
        this._uploadedStaticVersion = frame.staticVersion;
        this._staticCoordSpace = frame.staticCoordinateSpace ?? 'origin';
      }
      const staticOx = this._staticCoordSpace === 'origin' ? viewOffset.x : 0;
      const staticOy = this._staticCoordSpace === 'origin' ? viewOffset.y : 0;
      const staticScale = this._staticCoordSpace === 'origin' ? viewScale : 1;
      this._drawStaticBatches(frame.width, frame.height, frame.dpr, staticOx, staticOy, staticScale);
    } else {
      const staticSpace = frame.staticCoordinateSpace ?? 'screen';
      const staticOx = staticSpace === 'origin' ? viewOffset.x : 0;
      const staticOy = staticSpace === 'origin' ? viewOffset.y : 0;
      const staticScale = staticSpace === 'origin' ? viewScale : 1;
      this._renderCommandList(
        frame.staticCommands,
        frame.width,
        frame.height,
        frame.dpr,
        staticOx,
        staticOy,
        staticScale,
      );
    }

    // 4. 草稿 / 绘制中草图 / 吸附点 Pass（屏幕坐标）
    if (frame.overlayCommands.length > 0) {
      this._renderCommandList(frame.overlayCommands, frame.width, frame.height, frame.dpr, 0, 0, 1);
    }

    // 5. 文本图集 Pass（序号拆分子图 + 视口/密度 LOD + Instanced Textured Quads）
    if (frame.textLabels.length > 0) {
      this._renderTextLabels(
        frame.textLabels,
        frame.width,
        frame.height,
        frame.dpr,
        viewOffset,
        viewScale,
        frame.maxVisibleLabels ?? 500,
      );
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
      this._clearStaticBatches();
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
        this._polylineQuadVbo,
        this._polylineInstVbo,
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
    } else {
      this._staticBatches = [];
      this._uploadedStaticVersion = -1;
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
    this._rectProg = this._compileProgram(RECT_SDF_VERTEX_SHADER, RECT_SDF_FRAGMENT_SHADER, [
      'u_resolution',
      'u_viewOffset',
      'u_viewScale',
      'u_dpr',
    ]);
    this._pointProg = this._compileProgram(POINT_SDF_VERTEX_SHADER, POINT_SDF_FRAGMENT_SHADER, [
      'u_resolution',
      'u_viewOffset',
      'u_viewScale',
      'u_dpr',
    ]);
    this._triProg = this._compileProgram(TRIANGLE_FILL_VERTEX_SHADER, TRIANGLE_FILL_FRAGMENT_SHADER, [
      'u_resolution',
      'u_viewOffset',
      'u_viewScale',
    ]);
    this._polylineProg = this._compileProgram(POLYLINE_VERTEX_SHADER, POLYLINE_FRAGMENT_SHADER, [
      'u_resolution',
      'u_viewOffset',
      'u_viewScale',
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

    // 2. Instanced Rect Quad VBO + Streaming VAO (stride = 14 floats = 56 bytes)
    this._rectQuadVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this._rectQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
    this._rectInstVbo = gl.createBuffer()!;
    this._rectVao = this._createRectVao(this._rectInstVbo);

    // 3. Instanced Point Quad VBO + Streaming VAO (stride = 13 floats = 52 bytes)
    this._pointQuadVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this._pointQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    this._pointInstVbo = gl.createBuffer()!;
    this._pointVao = this._createPointVao(this._pointInstVbo);

    // 4. Triangle Fill Streaming VAO (stride = 8 floats = 32 bytes: a_pos, a_offsetPx, a_color)
    this._triVbo = gl.createBuffer()!;
    this._triVao = this._createTriVao(this._triVbo);

    // 5. Instanced Polyline Segment Quad VBO + Streaming VAO (stride = 12 floats = 48 bytes)
    this._polylineQuadVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this._polylineQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, -1, 1, 1, 0, 1]), gl.STATIC_DRAW);
    this._polylineInstVbo = gl.createBuffer()!;
    this._polylineVao = this._createPolylineVao(this._polylineInstVbo);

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

  private _createRectVao(instBuffer: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this._gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._rectQuadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instBuffer);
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
    gl.bindVertexArray(null);
    return vao;
  }

  private _createPointVao(instBuffer: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this._gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._pointQuadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instBuffer);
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
    gl.bindVertexArray(null);
    return vao;
  }

  private _createTriVao(vertBuffer: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this._gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertBuffer);
    const stride = 8 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 2 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 4 * 4);
    gl.bindVertexArray(null);
    return vao;
  }

  private _createPolylineVao(instBuffer: WebGLBuffer): WebGLVertexArrayObject {
    const gl = this._gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._polylineQuadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instBuffer);
    const stride = 12 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 4 * 4);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 8 * 4);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    return vao;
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

    const verts = this._bgVerts;
    for (const tile of this._imageTiles) {
      const p00 = transformPoint(tile.x0, tile.y0);
      const p10 = transformPoint(tile.x1, tile.y0);
      const p01 = transformPoint(tile.x0, tile.y1);
      const p11 = transformPoint(tile.x1, tile.y1);

      verts[0] = p00[0];
      verts[1] = p00[1];
      verts[2] = 0;
      verts[3] = 0;
      verts[4] = p10[0];
      verts[5] = p10[1];
      verts[6] = 1;
      verts[7] = 0;
      verts[8] = p01[0];
      verts[9] = p01[1];
      verts[10] = 0;
      verts[11] = 1;
      verts[12] = p10[0];
      verts[13] = p10[1];
      verts[14] = 1;
      verts[15] = 0;
      verts[16] = p11[0];
      verts[17] = p11[1];
      verts[18] = 1;
      verts[19] = 1;
      verts[20] = p01[0];
      verts[21] = p01[1];
      verts[22] = 0;
      verts[23] = 1;

      gl.bindTexture(gl.TEXTURE_2D, tile.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
      gl.bindBuffer(gl.ARRAY_BUFFER, this._imageVbo);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.bindVertexArray(null);
  }

  // ==================== 持久化静态层 GPU 批次 ====================

  private _clearStaticBatches() {
    if (!this._contextLost) {
      const gl = this._gl;
      for (let i = 0; i < this._staticBatches.length; i++) {
        const batch = this._staticBatches[i];
        if (batch.kind === 'stencilPolygon') {
          gl.deleteVertexArray(batch.fanVao);
          gl.deleteBuffer(batch.fanBuffer);
          gl.deleteVertexArray(batch.coverVao);
          gl.deleteBuffer(batch.coverBuffer);
        } else {
          gl.deleteVertexArray(batch.vao);
          gl.deleteBuffer(batch.buffer);
        }
      }
    }
    this._staticBatches = [];
    this._uploadedStaticVersion = -1;
  }

  private _rebuildStaticBatches(commands: DrawCommand[]) {
    this._clearStaticBatches();
    if (commands.length === 0) {
      return;
    }

    const gl = this._gl;
    let i = 0;
    while (i < commands.length) {
      const kind = commands[i].kind;
      let end = i + 1;
      while (end < commands.length && commands[end].kind === kind) {
        end++;
      }

      if (kind === 'rect') {
        const count = this._packRects(commands, i, end, this._rectScratch);
        if (count > 0) {
          const buffer = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._rectScratch), gl.STATIC_DRAW);
          const vao = this._createRectVao(buffer);
          this._staticBatches.push({ kind: 'rect', vao, buffer, count });
        }
      } else if (kind === 'point') {
        const count = this._packPoints(commands, i, end, this._pointScratch);
        if (count > 0) {
          const buffer = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._pointScratch), gl.STATIC_DRAW);
          const vao = this._createPointVao(buffer);
          this._staticBatches.push({ kind: 'point', vao, buffer, count });
        }
      } else if (kind === 'polygonFill') {
        this._buildStaticPolygonFillBatches(commands, i, end);
      } else if (kind === 'polyline') {
        const { segCount, arrowVertexCount } = this._packPolylines(
          commands,
          i,
          end,
          this._polylineScratch,
          this._triScratch,
        );
        if (segCount > 0) {
          const buffer = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._polylineScratch), gl.STATIC_DRAW);
          const vao = this._createPolylineVao(buffer);
          this._staticBatches.push({ kind: 'polyline', vao, buffer, count: segCount });
        }
        if (arrowVertexCount > 0) {
          const buffer = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._triScratch), gl.STATIC_DRAW);
          const vao = this._createTriVao(buffer);
          this._staticBatches.push({ kind: 'triangle', vao, buffer, vertexCount: arrowVertexCount });
        }
      }

      i = end;
    }
  }

  private _drawStaticBatches(
    width: number,
    height: number,
    dpr: number,
    offsetX: number,
    offsetY: number,
    scale: number,
  ) {
    if (this._staticBatches.length === 0) {
      return;
    }

    const gl = this._gl;
    for (let i = 0; i < this._staticBatches.length; i++) {
      const batch = this._staticBatches[i];
      if (batch.kind === 'rect') {
        gl.useProgram(this._rectProg.program);
        gl.uniform2f(this._rectProg.uniforms.u_resolution, width, height);
        gl.uniform2f(this._rectProg.uniforms.u_viewOffset, offsetX, offsetY);
        gl.uniform1f(this._rectProg.uniforms.u_viewScale, scale);
        gl.uniform1f(this._rectProg.uniforms.u_dpr, dpr);
        gl.bindVertexArray(batch.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batch.count);
      } else if (batch.kind === 'point') {
        gl.useProgram(this._pointProg.program);
        gl.uniform2f(this._pointProg.uniforms.u_resolution, width, height);
        gl.uniform2f(this._pointProg.uniforms.u_viewOffset, offsetX, offsetY);
        gl.uniform1f(this._pointProg.uniforms.u_viewScale, scale);
        gl.uniform1f(this._pointProg.uniforms.u_dpr, dpr);
        gl.bindVertexArray(batch.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batch.count);
      } else if (batch.kind === 'triangle') {
        gl.useProgram(this._triProg.program);
        gl.uniform2f(this._triProg.uniforms.u_resolution, width, height);
        gl.uniform2f(this._triProg.uniforms.u_viewOffset, offsetX, offsetY);
        gl.uniform1f(this._triProg.uniforms.u_viewScale, scale);
        gl.bindVertexArray(batch.vao);
        gl.drawArrays(gl.TRIANGLES, 0, batch.vertexCount);
      } else if (batch.kind === 'stencilPolygon') {
        this._drawStencilPolygonVaos(
          batch.fanVao,
          batch.fanVertexCount,
          batch.coverVao,
          width,
          height,
          offsetX,
          offsetY,
          scale,
        );
      } else if (batch.kind === 'polyline') {
        gl.useProgram(this._polylineProg.program);
        gl.uniform2f(this._polylineProg.uniforms.u_resolution, width, height);
        gl.uniform2f(this._polylineProg.uniforms.u_viewOffset, offsetX, offsetY);
        gl.uniform1f(this._polylineProg.uniforms.u_viewScale, scale);
        gl.uniform1f(this._polylineProg.uniforms.u_dpr, dpr);
        gl.bindVertexArray(batch.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batch.count);
      }
    }
    gl.bindVertexArray(null);
  }

  // ==================== 矢量命令打包与流式渲染（草稿/兼容模式） ====================

  private _packRects(commands: DrawCommand[], start: number, end: number, out: number[]): number {
    out.length = 0;
    let count = 0;
    for (let i = start; i < end; i++) {
      const item = (commands[i] as { kind: 'rect'; item: RectRenderItem }).item;
      if (item.opacity <= 0) {
        continue;
      }
      out.push(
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
    return count;
  }

  private _packPoints(commands: DrawCommand[], start: number, end: number, out: number[]): number {
    out.length = 0;
    let count = 0;
    for (let i = start; i < end; i++) {
      const item = (commands[i] as { kind: 'point'; item: PointRenderItem }).item;
      if (item.opacity <= 0) {
        continue;
      }
      out.push(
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
    return count;
  }

  private _packStencilPolygon(
    item: PolygonFillRenderItem,
    fanOut: number[],
    coverOut: Float32Array,
  ): { fanVertexCount: number } {
    fanOut.length = 0;
    const pts = item.points;
    if (item.opacity <= 0 || item.fill[3] <= 0.0001 || pts.length < 3) {
      return { fanVertexCount: 0 };
    }

    const p0 = pts[0];
    let minX = p0.x;
    let minY = p0.y;
    let maxX = p0.x;
    let maxY = p0.y;

    for (let k = 1; k < pts.length; k++) {
      const p = pts[k];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }

    // Pass 1 三角扇：按非零环绕规则写入模板，color.a=1 确保片元着色器不 discard
    for (let k = 1; k < pts.length - 1; k++) {
      const p1 = pts[k];
      const p2 = pts[k + 1];
      fanOut.push(p0.x, p0.y, 0, 0, 0, 0, 0, 1);
      fanOut.push(p1.x, p1.y, 0, 0, 0, 0, 0, 1);
      fanOut.push(p2.x, p2.y, 0, 0, 0, 0, 0, 1);
    }

    const r = item.fill[0];
    const g = item.fill[1];
    const b = item.fill[2];
    const a = item.fill[3] * item.opacity;

    // Pass 2 包围盒覆盖四边形（屏幕空间外扩 ±2px 保证 MSAA 边缘模板位全部清零）
    let o = 0;
    const pushVert = (x: number, y: number, ox: number, oy: number) => {
      coverOut[o++] = x;
      coverOut[o++] = y;
      coverOut[o++] = ox;
      coverOut[o++] = oy;
      coverOut[o++] = r;
      coverOut[o++] = g;
      coverOut[o++] = b;
      coverOut[o++] = a;
    };
    pushVert(minX, minY, -2, -2);
    pushVert(maxX, minY, 2, -2);
    pushVert(minX, maxY, -2, 2);
    pushVert(maxX, minY, 2, -2);
    pushVert(maxX, maxY, 2, 2);
    pushVert(minX, maxY, -2, 2);

    return { fanVertexCount: fanOut.length / 8 };
  }

  private _buildStaticPolygonFillBatches(commands: DrawCommand[], start: number, end: number) {
    const gl = this._gl;
    const runLen = end - start;
    const preferStencilAll = this._hasStencil && runLen <= STENCIL_POLYGON_STATIC_DIRECT_LIMIT;
    const triOut = this._triScratch;
    triOut.length = 0;

    const flushAccumulatedTriangles = () => {
      if (triOut.length === 0) {
        return;
      }
      const vertexCount = triOut.length / 8;
      const buffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(triOut), gl.STATIC_DRAW);
      const vao = this._createTriVao(buffer);
      this._staticBatches.push({ kind: 'triangle', vao, buffer, vertexCount });
      triOut.length = 0;
    };

    for (let i = start; i < end; i++) {
      const item = (commands[i] as { kind: 'polygonFill'; item: PolygonFillRenderItem }).item;
      if (item.opacity <= 0 || item.fill[3] <= 0.0001 || item.points.length < 3) {
        continue;
      }

      if (preferStencilAll) {
        const { fanVertexCount } = this._packStencilPolygon(item, this._stencilFanScratch, this._stencilCoverScratch);
        if (fanVertexCount > 0) {
          const fanBuffer = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, fanBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._stencilFanScratch), gl.STATIC_DRAW);
          const fanVao = this._createTriVao(fanBuffer);

          const coverBuffer = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, coverBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._stencilCoverScratch), gl.STATIC_DRAW);
          const coverVao = this._createTriVao(coverBuffer);

          this._staticBatches.push({
            kind: 'stencilPolygon',
            fanVao,
            fanBuffer,
            fanVertexCount,
            coverVao,
            coverBuffer,
          });
        }
        continue;
      }

      const indices = item.indices ?? triangulatePolygon(item.points, item.cacheKey);
      if (this._hasStencil && !canUseEarcutDirectly(item.points, indices)) {
        flushAccumulatedTriangles();
        const { fanVertexCount } = this._packStencilPolygon(item, this._stencilFanScratch, this._stencilCoverScratch);
        if (fanVertexCount > 0) {
          const fanBuffer = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, fanBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._stencilFanScratch), gl.STATIC_DRAW);
          const fanVao = this._createTriVao(fanBuffer);

          const coverBuffer = gl.createBuffer()!;
          gl.bindBuffer(gl.ARRAY_BUFFER, coverBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._stencilCoverScratch), gl.STATIC_DRAW);
          const coverVao = this._createTriVao(coverBuffer);

          this._staticBatches.push({
            kind: 'stencilPolygon',
            fanVao,
            fanBuffer,
            fanVertexCount,
            coverVao,
            coverBuffer,
          });
        }
        continue;
      }

      const r = item.fill[0];
      const g = item.fill[1];
      const b = item.fill[2];
      const a = item.fill[3] * item.opacity;
      for (let t = 0; t < indices.length; t++) {
        const pt = item.points[indices[t]];
        triOut.push(pt.x, pt.y, 0, 0, r, g, b, a);
      }
    }

    flushAccumulatedTriangles();
  }

  private _drawStencilPolygonVaos(
    fanVao: WebGLVertexArrayObject,
    fanVertexCount: number,
    coverVao: WebGLVertexArrayObject,
    width: number,
    height: number,
    offsetX: number,
    offsetY: number,
    scale: number,
  ) {
    const gl = this._gl;
    gl.useProgram(this._triProg.program);
    gl.uniform2f(this._triProg.uniforms.u_resolution, width, height);
    gl.uniform2f(this._triProg.uniforms.u_viewOffset, offsetX, offsetY);
    gl.uniform1f(this._triProg.uniforms.u_viewScale, scale);

    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(0xff);

    // Pass 1: 写入非零环绕数（完全对齐 Canvas2D ctx.fill('nonzero')）
    gl.colorMask(false, false, false, false);
    gl.stencilFunc(gl.ALWAYS, 0, 0xff);
    gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP);
    gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP);
    gl.bindVertexArray(fanVao);
    gl.drawArrays(gl.TRIANGLES, 0, fanVertexCount);

    // Pass 2: 仅填充非零区域一次并自动将模板清零
    gl.colorMask(true, true, true, true);
    gl.stencilFunc(gl.NOTEQUAL, 0, 0xff);
    gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
    gl.bindVertexArray(coverVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.bindVertexArray(null);
    gl.disable(gl.STENCIL_TEST);
  }

  private _packPolygonFills(commands: DrawCommand[], start: number, end: number, out: number[]): number {
    out.length = 0;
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
        out.push(pt.x, pt.y, 0, 0, r, g, b, a);
      }
    }
    return out.length / 8;
  }

  private _packPolylines(
    commands: DrawCommand[],
    start: number,
    end: number,
    segOut: number[],
    arrowOut: number[],
  ): { segCount: number; arrowVertexCount: number } {
    segOut.length = 0;
    arrowOut.length = 0;
    let segCount = 0;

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
      const count = item.closed ? pts.length : pts.length - 1;
      let origArcLen = 0;

      for (let s = 0; s < count; s++) {
        const p0 = pts[s];
        const p1 = pts[(s + 1) % pts.length];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-4) {
          continue;
        }

        segOut.push(p0.x, p0.y, p1.x, p1.y, halfW, origArcLen, dashOn, dashPeriod, r, g, b, a);
        segCount++;
        origArcLen += len;
      }

      // 箭头三角形：使用屏幕固定像素偏移 a_offsetPx，缩放时箭翼尺寸保持恒定且无需重建 VBO
      if ((item.arrowType === 'single' || item.arrowType === 'double') && pts.length >= 2) {
        const headLen = item.headLength ?? 15;
        const headAngle = item.headAngle ?? Math.PI / 6;
        const pushArrow = (pStart: { x: number; y: number }, pEnd: { x: number; y: number }) => {
          const wings = computeArrowWingOffsets(pStart, pEnd, headLen, headAngle);
          if (!wings) {
            return;
          }
          arrowOut.push(pEnd.x, pEnd.y, 0, 0, r, g, b, a);
          arrowOut.push(pEnd.x, pEnd.y, wings[0].x, wings[0].y, r, g, b, a);
          arrowOut.push(pEnd.x, pEnd.y, wings[1].x, wings[1].y, r, g, b, a);
        };

        pushArrow(pts[0], pts[pts.length - 1]);
        if (item.arrowType === 'double') {
          pushArrow(pts[pts.length - 1], pts[0]);
        }
      }
    }

    return { segCount, arrowVertexCount: arrowOut.length / 8 };
  }

  private _renderCommandList(
    commands: DrawCommand[],
    width: number,
    height: number,
    dpr: number,
    offsetX: number,
    offsetY: number,
    scale: number,
  ) {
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
        this._flushRects(commands, i, end, width, height, dpr, offsetX, offsetY, scale);
      } else if (kind === 'point') {
        this._flushPoints(commands, i, end, width, height, dpr, offsetX, offsetY, scale);
      } else if (kind === 'polygonFill') {
        this._flushPolygonFills(commands, i, end, width, height, offsetX, offsetY, scale);
      } else if (kind === 'polyline') {
        this._flushPolylines(commands, i, end, width, height, dpr, offsetX, offsetY, scale);
      }

      i = end;
    }
  }

  private _flushRects(
    commands: DrawCommand[],
    start: number,
    end: number,
    width: number,
    height: number,
    dpr: number,
    offsetX: number,
    offsetY: number,
    scale: number,
  ) {
    const count = this._packRects(commands, start, end, this._rectScratch);
    if (count === 0) {
      return;
    }

    const gl = this._gl;
    gl.useProgram(this._rectProg.program);
    gl.uniform2f(this._rectProg.uniforms.u_resolution, width, height);
    gl.uniform2f(this._rectProg.uniforms.u_viewOffset, offsetX, offsetY);
    gl.uniform1f(this._rectProg.uniforms.u_viewScale, scale);
    gl.uniform1f(this._rectProg.uniforms.u_dpr, dpr);

    gl.bindVertexArray(this._rectVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._rectInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._rectScratch), gl.STREAM_DRAW);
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
    offsetX: number,
    offsetY: number,
    scale: number,
  ) {
    const count = this._packPoints(commands, start, end, this._pointScratch);
    if (count === 0) {
      return;
    }

    const gl = this._gl;
    gl.useProgram(this._pointProg.program);
    gl.uniform2f(this._pointProg.uniforms.u_resolution, width, height);
    gl.uniform2f(this._pointProg.uniforms.u_viewOffset, offsetX, offsetY);
    gl.uniform1f(this._pointProg.uniforms.u_viewScale, scale);
    gl.uniform1f(this._pointProg.uniforms.u_dpr, dpr);

    gl.bindVertexArray(this._pointVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._pointInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._pointScratch), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    gl.bindVertexArray(null);
  }

  private _flushPolygonFills(
    commands: DrawCommand[],
    start: number,
    end: number,
    width: number,
    height: number,
    offsetX: number,
    offsetY: number,
    scale: number,
  ) {
    if (this._hasStencil) {
      const gl = this._gl;
      gl.useProgram(this._triProg.program);
      gl.uniform2f(this._triProg.uniforms.u_resolution, width, height);
      gl.uniform2f(this._triProg.uniforms.u_viewOffset, offsetX, offsetY);
      gl.uniform1f(this._triProg.uniforms.u_viewScale, scale);

      gl.enable(gl.STENCIL_TEST);
      gl.stencilMask(0xff);
      gl.bindVertexArray(this._triVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this._triVbo);

      for (let i = start; i < end; i++) {
        const item = (commands[i] as { kind: 'polygonFill'; item: PolygonFillRenderItem }).item;
        const { fanVertexCount } = this._packStencilPolygon(item, this._stencilFanScratch, this._stencilCoverScratch);
        if (fanVertexCount === 0) {
          continue;
        }

        // Pass 1: 模板写入非零环绕数
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, 0, 0xff);
        gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP);
        gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._stencilFanScratch), gl.STREAM_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, fanVertexCount);

        // Pass 2: 仅填充非零像素一次并自动归零模板
        gl.colorMask(true, true, true, true);
        gl.stencilFunc(gl.NOTEQUAL, 0, 0xff);
        gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
        gl.bufferData(gl.ARRAY_BUFFER, this._stencilCoverScratch, gl.STREAM_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      gl.bindVertexArray(null);
      gl.disable(gl.STENCIL_TEST);
      return;
    }

    const vertexCount = this._packPolygonFills(commands, start, end, this._triScratch);
    if (vertexCount === 0) {
      return;
    }

    this._drawTriangles(new Float32Array(this._triScratch), vertexCount, width, height, offsetX, offsetY, scale);
  }

  private _drawTriangles(
    vertexData: Float32Array,
    vertexCount: number,
    width: number,
    height: number,
    offsetX: number,
    offsetY: number,
    scale: number,
  ) {
    const gl = this._gl;
    gl.useProgram(this._triProg.program);
    gl.uniform2f(this._triProg.uniforms.u_resolution, width, height);
    gl.uniform2f(this._triProg.uniforms.u_viewOffset, offsetX, offsetY);
    gl.uniform1f(this._triProg.uniforms.u_viewScale, scale);

    gl.bindVertexArray(this._triVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._triVbo);
    gl.bufferData(gl.ARRAY_BUFFER, vertexData, gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
    gl.bindVertexArray(null);
  }

  private _flushPolylines(
    commands: DrawCommand[],
    start: number,
    end: number,
    width: number,
    height: number,
    dpr: number,
    offsetX: number,
    offsetY: number,
    scale: number,
  ) {
    const { segCount, arrowVertexCount } = this._packPolylines(
      commands,
      start,
      end,
      this._polylineScratch,
      this._triScratch,
    );

    if (segCount > 0) {
      const gl = this._gl;
      gl.useProgram(this._polylineProg.program);
      gl.uniform2f(this._polylineProg.uniforms.u_resolution, width, height);
      gl.uniform2f(this._polylineProg.uniforms.u_viewOffset, offsetX, offsetY);
      gl.uniform1f(this._polylineProg.uniforms.u_viewScale, scale);
      gl.uniform1f(this._polylineProg.uniforms.u_dpr, dpr);

      gl.bindVertexArray(this._polylineVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this._polylineInstVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this._polylineScratch), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, segCount);
      gl.bindVertexArray(null);
    }

    if (arrowVertexCount > 0) {
      this._drawTriangles(new Float32Array(this._triScratch), arrowVertexCount, width, height, offsetX, offsetY, scale);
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

  private _renderTextLabels(
    labels: TextLabelSpec[],
    viewWidth: number,
    viewHeight: number,
    dpr: number,
    viewOffset: { x: number; y: number },
    viewScale: number,
    maxVisibleLabels: number,
  ) {
    // 收集实例，按 pageIndex 保序合批（单页时 1 次 Instanced Draw Call）
    const batches: { pageIndex: number; data: number[]; count: number }[] = [];
    const denseMode = labels.length > LABEL_LOD_DENSE_THRESHOLD;
    let renderedNormal = 0;

    for (let i = 0; i < labels.length; i++) {
      const spec = labels[i];
      if (!spec.visible || spec.opacity <= 0 || (!spec.text && !spec.orderPrefix)) {
        continue;
      }

      // 1. 密度上限裁剪（始终保留 onTop 悬浮高亮标签）
      if (!spec.onTop && maxVisibleLabels > 0 && renderedNormal >= maxVisibleLabels) {
        continue;
      }

      // 2. 高密度场景下的极小框 LOD 裁剪（在触发 TextAtlas 之前跳过）
      if (denseMode && !spec.onTop && spec.hostOriginSize) {
        const sw = spec.hostOriginSize.width * viewScale;
        const sh = spec.hostOriginSize.height * viewScale;
        if (Math.max(sw, sh) < LABEL_LOD_MIN_SCREEN_PX) {
          continue;
        }
      }

      // 3. 粗略视口裁剪（纯原始包围盒 O(1) 运算，避免屏外标签触发 TextAtlas 查询）
      const ob = spec.bindShape?.originBBox;
      if (ob) {
        const sx0 = viewOffset.x + ob.minX * viewScale;
        const sy0 = viewOffset.y + ob.minY * viewScale;
        const sx1 = viewOffset.x + ob.maxX * viewScale;
        const sy1 = viewOffset.y + ob.maxY * viewScale;
        if (
          sx1 + LABEL_COARSE_CULL_MARGIN < 0 ||
          sy1 + LABEL_COARSE_CULL_MARGIN < 0 ||
          sx0 - LABEL_COARSE_CULL_MARGIN > viewWidth ||
          sy0 - LABEL_COARSE_CULL_MARGIN > viewHeight
        ) {
          continue;
        }
      }

      const resolved = this._textAtlas.resolveLabelEntries({
        text: spec.text,
        orderPrefix: spec.orderPrefix,
        backgroundColor: spec.backgroundColor,
        textColor: spec.textColor,
        fontSize: spec.fontSize,
        fontFamily: spec.fontFamily,
        maxWidth: spec.maxWidth,
        paddingX: spec.paddingX,
        paddingY: spec.paddingY,
      });

      if (!resolved) {
        continue;
      }

      const { entries, totalWidth, height } = resolved;
      const pos = spec.getScreenPosition
        ? spec.getScreenPosition(spec.bindShape, { width: totalWidth, height }, viewOffset, viewScale)
        : spec.getPosition(spec.bindShape, { width: totalWidth, height });

      const diag = Math.hypot(totalWidth, height);
      if (pos.x + diag < 0 || pos.y + diag < 0 || pos.x - diag > viewWidth || pos.y - diag > viewHeight) {
        continue;
      }

      if (!spec.onTop) {
        renderedNormal += 1;
      }

      const rotRad = pos.rotate ? (pos.rotate * Math.PI) / 180 : 0;

      if (rotRad === 0) {
        let cursorX = Math.round(pos.x * dpr) / dpr;
        const baseY = Math.round(pos.y * dpr) / dpr;
        for (let eIdx = 0; eIdx < entries.length; eIdx++) {
          const entry = entries[eIdx];
          let batch = batches[batches.length - 1];
          if (!batch || batch.pageIndex !== entry.pageIndex) {
            batch = { pageIndex: entry.pageIndex, data: [], count: 0 };
            batches.push(batch);
          }
          batch.data.push(
            cursorX + entry.logicalWidth * 0.5,
            baseY + entry.logicalHeight * 0.5,
            entry.logicalWidth,
            entry.logicalHeight,
            entry.u0,
            entry.v0,
            entry.u1,
            entry.v1,
            0,
            spec.opacity,
          );
          batch.count++;
          cursorX += entry.logicalWidth;
        }
      } else {
        const totalCx = pos.x + totalWidth * 0.5;
        const totalCy = pos.y + height * 0.5;
        const cosR = Math.cos(rotRad);
        const sinR = Math.sin(rotRad);
        let localX = -totalWidth * 0.5;

        for (let eIdx = 0; eIdx < entries.length; eIdx++) {
          const entry = entries[eIdx];
          const lx = localX + entry.logicalWidth * 0.5;
          let batch = batches[batches.length - 1];
          if (!batch || batch.pageIndex !== entry.pageIndex) {
            batch = { pageIndex: entry.pageIndex, data: [], count: 0 };
            batches.push(batch);
          }
          batch.data.push(
            totalCx + lx * cosR,
            totalCy + lx * sinR,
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
          localX += entry.logicalWidth;
        }
      }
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

    const v = this._cursorBarVerts;
    let o = 0;
    const writeVert = (x: number, y: number) => {
      v[o++] = x;
      v[o++] = y;
      v[o++] = 0;
      v[o++] = 0;
      v[o++] = r;
      v[o++] = g;
      v[o++] = b;
      v[o++] = a;
    };

    // 竖线
    writeVert(vx0, 0);
    writeVert(vx1, 0);
    writeVert(vx0, height);
    writeVert(vx1, 0);
    writeVert(vx1, height);
    writeVert(vx0, height);
    // 横线
    writeVert(0, hy0);
    writeVert(width, hy0);
    writeVert(0, hy1);
    writeVert(width, hy0);
    writeVert(width, hy1);
    writeVert(0, hy1);

    this._drawTriangles(v, 12, width, height, 0, 0, 1);

    const dot = this._cursorDotVerts;
    dot[0] = (vx0 + vx1) * 0.5;
    dot[1] = (hy0 + hy1) * 0.5;
    dot[2] = cursor.dotRadius;
    dot[3] = cursor.fill[0];
    dot[4] = cursor.fill[1];
    dot[5] = cursor.fill[2];
    dot[6] = cursor.fill[3];
    dot[7] = 0;
    dot[8] = 0;
    dot[9] = 0;
    dot[10] = 0;
    dot[11] = 0;
    dot[12] = cursor.opacity;

    const gl = this._gl;
    gl.useProgram(this._pointProg.program);
    gl.uniform2f(this._pointProg.uniforms.u_resolution, width, height);
    gl.uniform2f(this._pointProg.uniforms.u_viewOffset, 0, 0);
    gl.uniform1f(this._pointProg.uniforms.u_viewScale, 1);
    gl.uniform1f(this._pointProg.uniforms.u_dpr, dpr);

    gl.bindVertexArray(this._pointVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._pointInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, dot, gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 1);
    gl.bindVertexArray(null);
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
