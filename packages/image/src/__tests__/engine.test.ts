import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Annotator } from '../Annotator';
import { BackgroundRenderer } from '../core/BackgroundRenderer';
import {
  computeArrowTriangle,
  tessellateClosedSpline,
  tessellateCubicBezier,
  triangulatePolygon,
} from '../renderer/geometry.util';
import { TextAtlas } from '../renderer/TextAtlas';

function createMock2DContext() {
  return {
    imageSmoothingEnabled: false,
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    lineCap: 'round',
    globalAlpha: 1,
    textBaseline: 'alphabetic',
    textAlign: 'left',
    filter: 'none',
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    rect: vi.fn(),
    arc: vi.fn(),
    clip: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    setLineDash: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    bezierCurveTo: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
  };
}

function createMockWebGL2Context(options?: { throwOnImageUpload?: boolean; maxTextureSize?: number }) {
  let idCounter = 1;
  const calls: Record<string, number> = {};
  const track = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
  };

  const gl: Record<string, any> = {
    _calls: calls,
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    STREAM_DRAW: 0x88e0,
    FLOAT: 0x1406,
    TRIANGLES: 0x0004,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    CLAMP_TO_EDGE: 0x812f,
    LINEAR: 0x2601,
    LINEAR_MIPMAP_LINEAR: 0x2703,
    NEAREST: 0x2600,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    ONE: 1,
    COLOR_BUFFER_BIT: 0x4000,
    STENCIL_BUFFER_BIT: 0x0400,
    STENCIL_TEST: 0x0b90,
    ALWAYS: 0x0207,
    NOTEQUAL: 0x0205,
    KEEP: 0x1e00,
    ZERO: 0,
    INCR_WRAP: 0x8507,
    DECR_WRAP: 0x8508,
    FRONT: 0x0404,
    BACK: 0x0405,
    MAX_TEXTURE_SIZE: 0x0d33,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    UNPACK_ROW_LENGTH: 0x0cf2,
    UNPACK_SKIP_PIXELS: 0x0cf4,
    UNPACK_SKIP_ROWS: 0x0cf3,

    getParameter: vi.fn((param: number) => {
      if (param === 0x0d33) {
        return options?.maxTextureSize ?? 4096;
      }
      return 0;
    }),
    createShader: vi.fn(() => ({ id: idCounter++ })),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    getShaderInfoLog: vi.fn(() => ''),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({ id: idCounter++ })),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    getProgramInfoLog: vi.fn(() => ''),
    deleteProgram: vi.fn(),
    getUniformLocation: vi.fn((_p: any, name: string) => ({ name })),
    createVertexArray: vi.fn(() => ({ id: idCounter++ })),
    bindVertexArray: vi.fn(),
    deleteVertexArray: vi.fn(),
    createBuffer: vi.fn(() => ({ id: idCounter++ })),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    deleteBuffer: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    vertexAttribDivisor: vi.fn(),
    createTexture: vi.fn(() => ({ id: idCounter++ })),
    bindTexture: vi.fn(),
    deleteTexture: vi.fn(),
    activeTexture: vi.fn(),
    texParameteri: vi.fn(),
    pixelStorei: vi.fn(),
    generateMipmap: vi.fn(),
    texImage2D: vi.fn((...args: any[]) => {
      track('texImage2D');
      const source = args[args.length - 1];
      if (options?.throwOnImageUpload && source instanceof HTMLImageElement) {
        throw new DOMException('Tainted canvases may not be exported', 'SecurityError');
      }
    }),
    texSubImage2D: vi.fn(() => track('texSubImage2D')),
    viewport: vi.fn(),
    clearColor: vi.fn(),
    clearStencil: vi.fn(),
    clear: vi.fn(() => track('clear')),
    enable: vi.fn(),
    disable: vi.fn(),
    colorMask: vi.fn(),
    stencilMask: vi.fn(),
    stencilFunc: vi.fn(),
    stencilOp: vi.fn(),
    stencilOpSeparate: vi.fn(),
    getContextAttributes: vi.fn(() => ({ stencil: true })),
    blendFunc: vi.fn(),
    blendFuncSeparate: vi.fn(),
    useProgram: vi.fn(),
    uniform1f: vi.fn(),
    uniform2f: vi.fn(),
    uniform1i: vi.fn(),
    drawArrays: vi.fn(() => track('drawArrays')),
    drawArraysInstanced: vi.fn(() => track('drawArraysInstanced')),
  };

  return gl;
}

describe('geometry.util', () => {
  it('triangulates concave polygons and caches indices', () => {
    // 凹 L 形多边形（6 顶点 -> 4 个三角形 -> 12 个索引）
    const lShape = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 40 },
      { x: 40, y: 40 },
      { x: 40, y: 100 },
      { x: 0, y: 100 },
    ];
    const indices1 = triangulatePolygon(lShape, 'poly-L');
    const indices2 = triangulatePolygon(lShape, 'poly-L');

    expect(indices1).toHaveLength(12);
    expect(indices2).toBe(indices1); // 命中缓存
  });

  it('adaptively tessellates cubic bezier & closed splines and builds arrow triangles', () => {
    const pts = tessellateCubicBezier({ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 0 }, 0.5);
    expect(pts.length).toBeGreaterThan(4);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[pts.length - 1]).toEqual({ x: 100, y: 0 });

    const closed = tessellateClosedSpline(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 50, y: 100 },
      ],
      [
        { x: 30, y: -20 },
        { x: 70, y: -20 },
        { x: 110, y: 50 },
        { x: 80, y: 90 },
        { x: 20, y: 90 },
        { x: -10, y: 50 },
      ],
    );
    expect(closed.length).toBeGreaterThan(6);

    const arrow = computeArrowTriangle({ x: 0, y: 0 }, { x: 100, y: 0 }, 15, Math.PI / 6);
    expect(arrow).not.toBeNull();
    expect(arrow![0]).toEqual({ x: 100, y: 0 });
  });
});

describe('TextAtlas', () => {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => createMock2DContext()) as any;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
  });

  it('packs labels, reuses cache entries, handles multiline wrapping, DPR changes, and LRU eviction', () => {
    const atlas = new TextAtlas({ pageSize: 128, maxPages: 2, dpr: 1 });
    atlas.beginFrame();

    const e1 = atlas.getOrCreate({ text: '1 汽车', backgroundColor: '#ff0000' });
    const e1Again = atlas.getOrCreate({ text: '1 汽车', backgroundColor: '#ff0000' });
    expect(e1).not.toBeNull();
    expect(e1Again).toBe(e1);
    expect(atlas.entryCount).toBe(1);

    // 多行超宽自动换行
    const multi = atlas.getOrCreate({
      text: '属性名: 这是一段非常长的中文属性描述需要自动折行显示',
      backgroundColor: '#00aa00',
      maxWidth: 80,
    });
    expect(multi).not.toBeNull();
    expect(multi!.logicalHeight).toBeGreaterThan(e1!.logicalHeight);

    // DPR 切换后清空重建
    expect(atlas.setDpr(2)).toBe(true);
    expect(atlas.entryCount).toBe(0);

    // 塞满 2 页后触发 LRU 淘汰，页数不超过 maxPages
    for (let i = 0; i < 40; i++) {
      atlas.beginFrame();
      atlas.getOrCreate({ text: `标签_${i}`, backgroundColor: '#123456' });
    }
    expect(atlas.pages.length).toBeLessThanOrEqual(2);
    atlas.destroy();
  });
});

describe('Annotator multi-instance isolation & WebGL2/Canvas2D backends', () => {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  let mockGlInstances: Array<ReturnType<typeof createMockWebGL2Context>> = [];
  let webglAvailable = true;
  let throwOnImageUpload = false;

  beforeEach(() => {
    mockGlInstances = [];
    webglAvailable = true;
    throwOnImageUpload = false;
    HTMLCanvasElement.prototype.getContext = vi.fn(function (type: string) {
      if (type === 'webgl2') {
        if (!webglAvailable) {
          return null;
        }
        const gl = createMockWebGL2Context({ throwOnImageUpload });
        mockGlInstances.push(gl);
        return gl;
      }
      if (type === '2d') {
        return createMock2DContext();
      }
      return null;
    }) as any;
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  function makeContainer() {
    const div = document.createElement('div');
    document.body.appendChild(div);
    return div;
  }

  it('isolates two concurrent Annotator instances completely (context, rbush, events, styles, labels)', () => {
    const containerA = makeContainer();
    const containerB = makeContainer();

    const engineA = new Annotator({
      container: containerA,
      width: 600,
      height: 400,
      image: { url: '', rotate: 0 },
      rect: { labels: [{ key: '红车', value: 'car', color: '#ff0000' }] } as any,
    });

    const engineB = new Annotator({
      container: containerB,
      width: 600,
      height: 400,
      image: { url: '', rotate: 0 },
      rect: { labels: [{ key: '蓝车', value: 'car', color: '#0000ff' }] } as any,
    });

    expect(engineA.context).not.toBe(engineB.context);
    expect(engineA.context.rbush).not.toBe(engineB.context.rbush);
    expect(engineA.context.axis).not.toBe(engineB.context.axis);
    expect(engineA.context.monitor).not.toBe(engineB.context.monitor);
    expect(engineA.context.labelBases.rect?.getLabelColor('car')).toBe('#ff0000');
    expect(engineB.context.labelBases.rect?.getLabelColor('car')).toBe('#0000ff');

    // 样式隔离
    engineA.strokeWidth = 5;
    expect(engineA.context.strokeWidth).toBe(5);
    expect(engineB.context.strokeWidth).toBe(2);

    // 事件隔离
    const onLoadA = vi.fn();
    const onLoadB = vi.fn();
    engineA.on('load', onLoadA);
    engineB.on('load', onLoadB);

    engineA.loadData('rect', [{ id: 'a1', order: 1, x: 10, y: 10, width: 50, height: 50, label: 'car' }]);
    expect(onLoadA).toHaveBeenCalledTimes(1);
    expect(onLoadB).not.toHaveBeenCalled();
    expect(engineA.getDataByTool().rect).toHaveLength(1);
    expect(engineB.getDataByTool().rect).toHaveLength(0);

    // 销毁 A 不影响 B
    engineA.destroy();
    engineB.loadData('rect', [{ id: 'b1', order: 1, x: 20, y: 20, width: 40, height: 40, label: 'car' }]);
    expect(onLoadB).toHaveBeenCalledTimes(1);
    expect(engineB.getDataByTool().rect).toHaveLength(1);

    engineB.destroy();
  });

  it('prefers WebGL2, renders shapes & text labels via instancing with ZERO read-only DomPortal divs', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 800,
      height: 600,
      showOrder: true,
      image: { url: '', rotate: 0 },
      rect: { labels: [{ key: '汽车', value: 'car', color: '#ff0000' }] } as any,
      polygon: { labels: [{ key: '道路', value: 'road', color: '#00ff00' }] } as any,
      point: { labels: [{ key: '关键点', value: 'kp', color: '#0000ff' }] } as any,
      line: { labels: [{ key: '车道线', value: 'lane', color: '#ffaa00' }] } as any,
    });

    expect(engine.backendType).toBe('webgl2');
    // 统一单 <canvas>
    expect(container.querySelectorAll('canvas').length).toBe(1);

    engine.loadData('rect', [
      { id: 'r1', order: 1, x: 10, y: 20, width: 100, height: 60, label: 'car', attributes: { note: '轿车' } },
      { id: 'r2', order: 2, x: 150, y: 30, width: 80, height: 50, label: 'car' },
    ]);
    engine.loadData('polygon', [
      {
        id: 'p1',
        order: 3,
        type: 'line',
        label: 'road',
        points: [
          { id: 'v1', x: 10, y: 100 },
          { id: 'v2', x: 120, y: 100 },
          { id: 'v3', x: 80, y: 180 },
        ],
      },
    ]);
    engine.loadData('point', [{ id: 'pt1', order: 4, x: 200, y: 200, label: 'kp' }]);
    engine.loadData('line', [
      {
        id: 'l1',
        order: 5,
        type: 'line',
        label: 'lane',
        points: [
          { id: 'lv1', x: 300, y: 50 },
          { id: 'lv2', x: 400, y: 120 },
        ],
      },
    ]);

    // 关键验证：所有只读标签和属性文本均纳入 WebGL2 TextAtlas，不创建任何 DomPortal div！
    expect(container.querySelectorAll('div').length).toBe(0);

    const gl = mockGlInstances[0];
    expect(gl._calls.drawArraysInstanced).toBeGreaterThan(0);
    expect(gl._calls.drawArrays).toBeGreaterThan(0);
    expect(gl._calls.texImage2D).toBeGreaterThan(0);

    // 模拟 webglcontextlost & webglcontextrestored 自动恢复
    const lostEvent = new Event('webglcontextlost', { cancelable: true });
    engine.renderer!.canvas.dispatchEvent(lostEvent);
    expect(lostEvent.defaultPrevented).toBe(true);

    const clearBeforeRestore = gl._calls.clear;
    engine.renderer!.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(gl._calls.clear).toBeGreaterThan(clearBeforeRestore);

    engine.destroy();
  });

  it('auto-falls back to Canvas2D when WebGL2 is unavailable or image lacks CORS', async () => {
    // Case 1: WebGL2 不可用 -> 启动直接降级 Canvas2D
    webglAvailable = false;
    const c1 = makeContainer();
    const e1 = new Annotator({
      container: c1,
      width: 400,
      height: 300,
      image: { url: '', rotate: 0 },
    });
    expect(e1.backendType).toBe('canvas2d');
    e1.destroy();

    // Case 2: WebGL2 可用，但图片服务端拒绝 CORS -> 自动无 CORS 重试并热降级到 Canvas2D
    webglAvailable = true;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const createImageSpy = vi
      .spyOn(BackgroundRenderer, 'createImage')
      .mockImplementation((_url: string, withCors?: boolean) => {
        if (withCors) {
          return Promise.reject(new Error('CORS blocked'));
        }
        const img = new Image();
        Object.defineProperty(img, 'width', { value: 640 });
        Object.defineProperty(img, 'height', { value: 480 });
        return Promise.resolve(img);
      });

    const c2 = makeContainer();
    const e2 = new Annotator({
      container: c2,
      width: 640,
      height: 480,
      image: { url: '', rotate: 0 },
    });

    expect(e2.backendType).toBe('webgl2');
    await e2.loadImage('https://no-cors.example.com/photo.jpg');

    expect(e2.backendType).toBe('canvas2d');
    expect(createImageSpy).toHaveBeenCalledWith('https://no-cors.example.com/photo.jpg', true);
    expect(createImageSpy).toHaveBeenCalledWith('https://no-cors.example.com/photo.jpg', false);
    expect(warnSpy).toHaveBeenCalled();
    expect(c2.querySelectorAll('canvas').length).toBe(1);

    e2.destroy();
  });

  it('respects explicit renderer: "canvas2d" option', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 400,
      height: 300,
      renderer: 'canvas2d',
      image: { url: '', rotate: 0 },
    });

    expect(engine.backendType).toBe('canvas2d');
    expect(mockGlInstances).toHaveLength(0);
    engine.destroy();
  });

  it('tiles oversized images exceeding MAX_TEXTURE_SIZE in WebGL2', async () => {
    HTMLCanvasElement.prototype.getContext = vi.fn(function (type: string) {
      if (type === 'webgl2') {
        const gl = createMockWebGL2Context({ maxTextureSize: 512 });
        mockGlInstances.push(gl);
        return gl;
      }
      if (type === '2d') {
        return createMock2DContext();
      }
      return null;
    }) as any;

    vi.spyOn(BackgroundRenderer, 'createImage').mockImplementation(() => {
      const img = new Image();
      Object.defineProperty(img, 'width', { value: 1200 });
      Object.defineProperty(img, 'height', { value: 800 });
      Object.defineProperty(img, 'naturalWidth', { value: 1200 });
      Object.defineProperty(img, 'naturalHeight', { value: 800 });
      return Promise.resolve(img);
    });

    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 600,
      height: 400,
      image: { url: '', rotate: 0 },
    });

    await engine.loadImage('https://cors-ok.example.com/huge.jpg');
    expect(engine.backendType).toBe('webgl2');

    // 1200x800 with maxTextureSize=512 -> ceil(1200/512) * ceil(800/512) = 3 * 2 = 6 tiles
    const gl = mockGlInstances[0];
    expect(gl._calls.texImage2D).toBeGreaterThanOrEqual(6);
    expect(gl._calls.drawArrays).toBeGreaterThanOrEqual(6);

    engine.destroy();
  });

  it('downgrades to Canvas2D on WebGL2 SecurityError and migrates Monitor canvas listeners', async () => {
    throwOnImageUpload = true;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(BackgroundRenderer, 'createImage').mockImplementation(() => {
      const img = new Image();
      Object.defineProperty(img, 'width', { value: 400 });
      Object.defineProperty(img, 'height', { value: 300 });
      return Promise.resolve(img);
    });

    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 400,
      height: 300,
      image: { url: '', rotate: 0 },
    });

    expect(engine.backendType).toBe('webgl2');
    const oldCanvas = engine.renderer!.canvas;

    await engine.loadImage('https://tainted.example.com/img.png');
    expect(engine.backendType).toBe('canvas2d');
    expect(warnSpy).toHaveBeenCalled();

    const newCanvas = engine.renderer!.canvas;
    expect(newCanvas).not.toBe(oldCanvas);

    // 验证 Monitor 事件已无缝迁移到降级后的 Canvas2D 画布
    const onMouseUp = vi.fn();
    engine.on('mouseup', onMouseUp);
    newCanvas.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    expect(onMouseUp).toHaveBeenCalledTimes(1);

    engine.destroy();
  });

  it('renders relation rotated text labels, cuboid, spline, and handles visibility toggles cleanly', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 800,
      height: 600,
      showOrder: true,
      image: { url: '', rotate: 0 },
      rect: { labels: [{ key: '实体', value: 'entity', color: '#1b67ff' }] } as any,
      cuboid: { labels: [{ key: '车辆', value: 'box3d', color: '#00cc88' }] } as any,
      line: { labels: [{ key: '曲线', value: 'curve', color: '#ff6600' }] } as any,
      relation: { labels: [{ key: '属于', value: 'belongs', color: '#9933ff' }] } as any,
    });

    engine.loadData('rect', [
      { id: 'e1', order: 1, x: 50, y: 50, width: 80, height: 60, label: 'entity' },
      { id: 'e2', order: 2, x: 300, y: 200, width: 80, height: 60, label: 'entity' },
    ]);
    engine.loadData('relation', [
      {
        id: 'rel1',
        order: 3,
        sourceId: 'e1',
        targetId: 'e2',
        label: 'belongs',
        attributes: { confidence: '高' },
      },
    ]);
    engine.loadData('cuboid', [
      {
        id: 'c1',
        order: 4,
        direction: 'front',
        label: 'box3d',
        front: {
          tl: { x: 400, y: 100 },
          tr: { x: 500, y: 100 },
          br: { x: 500, y: 200 },
          bl: { x: 400, y: 200 },
        },
        back: {
          tl: { x: 430, y: 70 },
          tr: { x: 530, y: 70 },
          br: { x: 530, y: 170 },
          bl: { x: 430, y: 170 },
        },
      },
    ]);
    engine.loadData('line', [
      {
        id: 'sp1',
        order: 5,
        type: 'spline',
        label: 'curve',
        points: [
          { id: 's1', x: 100, y: 300 },
          { id: 's2', x: 250, y: 350 },
        ],
        controlPoints: [
          { x: 150, y: 250 },
          { x: 200, y: 400 },
        ],
      },
    ]);

    expect(container.querySelectorAll('div').length).toBe(0);

    // 切换可见性应同步隐藏 textLabels
    engine.toggleAnnotationsVisibility('rect', ['e1'], false);
    const rectAnn = engine.toolMap.get('rect')?.drawing?.get('e1');
    expect(rectAnn?.textLabels.every((l) => !l.visible && l.opacity === 0)).toBe(true);

    engine.toggleAnnotationsVisibility('rect', ['e1'], true);
    expect(rectAnn?.textLabels.every((l) => l.visible && l.opacity === 1)).toBe(true);

    engine.destroy();
  });

  it('uses crisp 1px crosshair stroke width regardless of devicePixelRatio', () => {
    const originalDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });

    try {
      const container = makeContainer();
      const engine = new Annotator({
        container,
        width: 400,
        height: 300,
        image: { url: '', rotate: 0 },
      });

      const cursor = engine.context.cursorManager?.cursor;
      expect(cursor?.style.strokeWidth).toBe(1);

      // 触发一次光标渲染（WebGL2 路径）
      engine.context.cursorManager?.moveCursor(100, 120);
      engine.render();

      const gl = mockGlInstances[0];
      expect(gl._calls.drawArrays).toBeGreaterThan(0);

      engine.destroy();
    } finally {
      Object.defineProperty(window, 'devicePixelRatio', { value: originalDpr, configurable: true });
    }
  });

  it('keeps origin-space RBush hit-testing exact after zoom/pan without rebuilding spatial index', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 800,
      height: 600,
      image: { url: '', rotate: 0 },
      rect: { labels: [{ key: '框', value: 'car', color: '#ff0000' }] } as any,
      point: { labels: [{ key: '点', value: 'kp', color: '#00ff00' }] } as any,
      polygon: { labels: [{ key: '面', value: 'road', color: '#0000ff' }] } as any,
    });

    engine.loadData('rect', [{ id: 'r-hit', order: 1, x: 100, y: 100, width: 80, height: 60, label: 'car' }]);
    engine.loadData('point', [{ id: 'pt-hit', order: 2, x: 300, y: 200, label: 'kp' }]);
    engine.loadData('polygon', [
      {
        id: 'pg-hit',
        order: 3,
        type: 'line',
        label: 'road',
        points: [
          { id: 'v1', x: 400, y: 100 },
          { id: 'v2', x: 520, y: 100 },
          { id: 'v3', x: 460, y: 220 },
        ],
      },
    ]);

    const axis = engine.context.axis!;
    const rbush = engine.context.rbush!;

    // 先触发一次查询确保初始 R-Tree 已 flush
    expect(rbush.scanCanvasObject(axis.getScaledCoord({ x: 140, y: 130 })).some((i) => i.id === 'r-hit')).toBe(true);

    const queueSpy = vi.spyOn(rbush, 'queueUpdate');

    // 缩放至 2.5 倍并平移视图
    engine.setScale(2.5);
    const canvas = engine.renderer!.canvas;
    const mkMouse = (type: string, x: number, y: number, button = 2) => {
      const ev = new MouseEvent(type, { button });
      Object.defineProperty(ev, 'offsetX', { value: x });
      Object.defineProperty(ev, 'offsetY', { value: y });
      return ev;
    };
    canvas.dispatchEvent(mkMouse('mousedown', 200, 200, 2));
    canvas.dispatchEvent(mkMouse('mousemove', 260, 240, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 260, 240, 2));

    // 平移与缩放全程不应触发任何 R-Tree 更新入队
    expect(queueSpy).not.toHaveBeenCalled();

    // 变换后各图形屏幕坐标仍可精准命中
    const hitRect = rbush.scanCanvasObject(axis.getScaledCoord({ x: 140, y: 130 }));
    expect(hitRect.some((i) => i.id === 'r-hit')).toBe(true);
    expect(
      hitRect.find((i) => i.id === 'r-hit')?._group?.isShapesUnderCursor(axis.getScaledCoord({ x: 140, y: 130 })),
    ).toBeTruthy();

    const hitPoint = rbush.scanCanvasObject(axis.getScaledCoord({ x: 300, y: 200 }));
    expect(hitPoint.some((i) => i.id === 'pt-hit')).toBe(true);

    const hitPoly = rbush.scanCanvasObject(axis.getScaledCoord({ x: 460, y: 150 }));
    expect(hitPoly.some((i) => i.id === 'pg-hit')).toBe(true);
    expect(
      hitPoly.find((i) => i.id === 'pg-hit')?._group?.isShapesUnderCursor(axis.getScaledCoord({ x: 460, y: 150 })),
    ).toBeTruthy();

    // 空白区域不命中任何图形
    expect(rbush.scanCanvasObject(axis.getScaledCoord({ x: 10, y: 10 }))).toHaveLength(0);

    engine.destroy();
  });

  it('reuses persistent static GPU VBOs on pan/zoom and cursor moves with ZERO static bufferData uploads', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 1200,
      height: 800,
      showOrder: false,
      image: { url: '', rotate: 0 },
      rect: { labels: [{ key: '车', value: 'car', color: '#ff0000' }] } as any,
    });

    const rects = Array.from({ length: 500 }, (_, i) => ({
      id: `r-${i}`,
      order: i + 1,
      x: (i % 25) * 40,
      y: Math.floor(i / 25) * 35,
      width: 30,
      height: 25,
      label: 'car',
    }));
    engine.loadData('rect', rects);

    const gl = mockGlInstances[0];
    gl.bufferData.mockClear();

    // 缩放只更新 Uniform，静态 VBO（STATIC_DRAW）上传次数必须为 0
    engine.setScale(1.6);
    const staticUploadsOnZoom = gl.bufferData.mock.calls.filter((call: any[]) => call[2] === gl.STATIC_DRAW);
    expect(staticUploadsOnZoom).toHaveLength(0);

    // 仅移动光标，静态 VBO 零重传，总上传字节极小（不包含 500 个静态框 28KB 数据）
    gl.bufferData.mockClear();
    engine.context.cursorManager?.moveCursor(320, 240);
    engine.context.markDirty({ cursor: true });
    engine.render();
    const staticUploadsOnCursor = gl.bufferData.mock.calls.filter((call: any[]) => call[2] === gl.STATIC_DRAW);
    expect(staticUploadsOnCursor).toHaveLength(0);
    const maxSingleUploadBytes = gl.bufferData.mock.calls.reduce(
      (max: number, call: any[]) => Math.max(max, call[1]?.byteLength ?? 0),
      0,
    );
    // 500 个矩形 * 56 bytes = 28,000 bytes；未重传静态框时单次上传远小于 28KB
    expect(maxSingleUploadBytes).toBeLessThan(28000);

    engine.destroy();
  });

  it('splits order digits in TextAtlas so 2,000 ordered labels at dpr=2 stay under 150 entries with ZERO thrashing', () => {
    const originalDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });

    try {
      // 1. 单元测试 TextAtlas.resolveLabelEntries 序号拆分复用
      const atlas = new TextAtlas({ pageSize: 2048, maxPages: 4, dpr: 2 });
      const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffaa00', '#aa00ff'];
      atlas.beginFrame();
      for (let i = 1; i <= 2000; i++) {
        const idx = i % colors.length;
        const resolved = atlas.resolveLabelEntries({
          orderPrefix: `${i} `,
          text: `类别${idx}`,
          backgroundColor: colors[idx],
          paddingX: 3,
          paddingY: 1,
        });
        expect(resolved).not.toBeNull();
        expect(resolved!.entries.length).toBeGreaterThanOrEqual(3); // 至少 1 位数字 + 空格 + 标签主体
      }
      expect(atlas.pages.length).toBe(1);
      expect(atlas.entryCount).toBeLessThan(150);
      atlas.destroy();

      // 2. 端到端验证 Annotator 1,000 个带序号标注在 dpr=2 平移缩放时零纹理重传
      const container = makeContainer();
      const engine = new Annotator({
        container,
        width: 1200,
        height: 800,
        showOrder: true,
        image: { url: '', rotate: 0 },
        rect: {
          labels: colors.map((color, idx) => ({ key: `类别${idx}`, value: `c${idx}`, color })),
        } as any,
      });

      const rects = Array.from({ length: 1000 }, (_, i) => ({
        id: `ord-${i}`,
        order: i + 1,
        x: (i % 40) * 28,
        y: Math.floor(i / 40) * 28,
        width: 24,
        height: 24,
        label: `c${i % colors.length}`,
      }));
      engine.loadData('rect', rects);

      const gl = mockGlInstances[mockGlInstances.length - 1];
      const texFullBefore = gl._calls.texImage2D ?? 0;
      const texSubBefore = gl._calls.texSubImage2D ?? 0;

      // 连续缩放渲染，所有数字与类别已全部命中图集缓存，零纹理上传
      engine.setScale(1.2);
      engine.setScale(1.5);
      expect(gl._calls.texImage2D ?? 0).toBe(texFullBefore);
      expect(gl._calls.texSubImage2D ?? 0).toBe(texSubBefore);

      engine.destroy();
    } finally {
      Object.defineProperty(window, 'devicePixelRatio', { value: originalDpr, configurable: true });
    }
  });

  it('preserves RBush index on unselect/reselect for single polygon & rect and fills self-intersecting polygons via stencil', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 800,
      height: 600,
      image: { url: '', rotate: 0 },
      polygon: { labels: [{ key: '多边形', value: 'poly', color: '#22c55e' }] } as any,
      rect: { labels: [{ key: '矩形', value: 'rect', color: '#ff0000' }] } as any,
    });

    const canvas = engine.renderer!.canvas;
    const mkMouse = (type: string, x: number, y: number, button = 0) => {
      const ev = new MouseEvent(type, { button });
      Object.defineProperty(ev, 'offsetX', { value: x });
      Object.defineProperty(ev, 'offsetY', { value: y });
      return ev;
    };

    // 1. 鼠标绘制一个 4 点多边形并右键闭合
    engine.switch('polygon', 'poly');
    for (const [x, y] of [
      [100, 100],
      [300, 100],
      [300, 300],
      [100, 300],
    ]) {
      canvas.dispatchEvent(mkMouse('mousemove', x, y, 0));
      canvas.dispatchEvent(mkMouse('mousedown', x, y, 0));
      canvas.dispatchEvent(mkMouse('mouseup', x, y, 0));
      engine.context.axis!.resetOffset();
    }
    canvas.dispatchEvent(mkMouse('mousemove', 200, 200, 0));
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', 200, 200, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 200, 200, 2));

    const polyTool = engine.toolMap.get('polygon')!;
    expect(polyTool.draft).not.toBeNull();
    expect(polyTool.drawing!.size).toBe(0);

    // 2. 右键空白处取消选中（归档唯一标注时 RBush 内部 clear 不得清空待入树的归档标注）
    canvas.dispatchEvent(mkMouse('mousemove', 550, 500, 0));
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', 550, 500, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 550, 500, 2));

    expect(polyTool.draft).toBeNull();
    expect(polyTool.drawing!.size).toBe(1);
    expect(engine.context.rbush!.all().length).toBeGreaterThan(0);

    // 3. 鼠标移回多边形内部并右键再次选中
    canvas.dispatchEvent(mkMouse('mousemove', 200, 200, 0));
    expect(engine.context.monitor!.hoveredGroup).not.toBeNull();
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', 200, 200, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 200, 200, 2));

    expect(polyTool.draft).not.toBeNull();
    expect(engine.context.monitor!.selectedAnnotationId).toBe(polyTool.draft!.id);

    // 4. 缩放后再取消选中 -> 再次右键选中
    engine.setScale(1.5);
    canvas.dispatchEvent(mkMouse('mousemove', 700, 550, 0));
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', 700, 550, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 700, 550, 2));
    expect(polyTool.draft).toBeNull();

    const scaledInside = engine.context.axis!.getScaledCoord({ x: 200, y: 200 });
    canvas.dispatchEvent(mkMouse('mousemove', scaledInside.x, scaledInside.y, 0));
    expect(engine.context.monitor!.hoveredGroup).not.toBeNull();
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', scaledInside.x, scaledInside.y, 2));
    canvas.dispatchEvent(mkMouse('mouseup', scaledInside.x, scaledInside.y, 2));
    expect(polyTool.draft).not.toBeNull();

    // 5. 验证 WebGL2 对多边形填充使用硬件 Stencil 非零环绕规则（兼容自相交多边形）
    const gl = mockGlInstances[mockGlInstances.length - 1];
    expect(gl.stencilOpSeparate).toHaveBeenCalled();

    engine.destroy();
  });

  it('maintains full backward compatibility for hover & right-click selection across rect, point, line, cuboid, and showOrder toggle', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 800,
      height: 600,
      showOrder: false,
      image: { url: '', rotate: 0 },
      rect: { labels: [{ key: '矩形', value: 'r', color: '#ff0000' }] } as any,
      point: { labels: [{ key: '点', value: 'p', color: '#00ff00' }] } as any,
      line: { labels: [{ key: '线', value: 'l', color: '#0000ff' }] } as any,
      polygon: { labels: [{ key: '面', value: 'pg', color: '#ffaa00' }] } as any,
      cuboid: { labels: [{ key: '框3D', value: 'c', color: '#aa00ff' }] } as any,
    });

    engine.loadData('rect', [{ id: 'r1', order: 1, x: 20, y: 20, width: 80, height: 60, label: 'r' }]);
    engine.loadData('point', [{ id: 'p1', order: 2, x: 160, y: 50, label: 'p' }]);
    engine.loadData('line', [
      {
        id: 'l1',
        order: 3,
        type: 'line',
        label: 'l',
        points: [
          { id: 'lv1', x: 220, y: 50 },
          { id: 'lv2', x: 320, y: 50 },
        ],
      },
    ]);
    engine.loadData('polygon', [
      {
        id: 'pg1',
        order: 4,
        type: 'line',
        label: 'pg',
        points: [
          { id: 'pv1', x: 360, y: 20 },
          { id: 'pv2', x: 460, y: 20 },
          { id: 'pv3', x: 410, y: 120 },
        ],
      },
    ]);
    engine.loadData('cuboid', [
      {
        id: 'c1',
        order: 5,
        direction: 'front',
        label: 'c',
        front: {
          tl: { x: 500, y: 40 },
          tr: { x: 580, y: 40 },
          br: { x: 580, y: 120 },
          bl: { x: 500, y: 120 },
        },
        back: {
          tl: { x: 520, y: 20 },
          tr: { x: 600, y: 20 },
          br: { x: 600, y: 100 },
          bl: { x: 520, y: 100 },
        },
      },
    ]);

    // 切换 showOrder 后，所有工具的 RBush 索引都应完好保留（不因某工具 clearDrawing 误清其他工具）
    engine.showOrder = true;

    const canvas = engine.renderer!.canvas;
    const mkMouse = (type: string, x: number, y: number, button = 0) => {
      const ev = new MouseEvent(type, { button });
      Object.defineProperty(ev, 'offsetX', { value: x });
      Object.defineProperty(ev, 'offsetY', { value: y });
      return ev;
    };

    const verifyRightClickSelect = (
      toolName: 'rect' | 'point' | 'line' | 'polygon' | 'cuboid',
      x: number,
      y: number,
      expectedId: string,
    ) => {
      canvas.dispatchEvent(mkMouse('mousemove', x, y, 0));
      expect(engine.context.monitor!.hoveredGroup?.id).toBe(expectedId);
      engine.context.axis!.resetOffset();
      canvas.dispatchEvent(mkMouse('mousedown', x, y, 2));
      canvas.dispatchEvent(mkMouse('mouseup', x, y, 2));
      expect(engine.toolMap.get(toolName)!.draft?.id).toBe(expectedId);

      // 右键空白处取消选中
      canvas.dispatchEvent(mkMouse('mousemove', 750, 550, 0));
      engine.context.axis!.resetOffset();
      canvas.dispatchEvent(mkMouse('mousedown', 750, 550, 2));
      canvas.dispatchEvent(mkMouse('mouseup', 750, 550, 2));
      expect(engine.toolMap.get(toolName)!.draft).toBeNull();
    };

    verifyRightClickSelect('rect', 60, 50, 'r1');
    verifyRightClickSelect('point', 160, 50, 'p1');
    verifyRightClickSelect('line', 270, 50, 'l1');
    verifyRightClickSelect('polygon', 410, 60, 'pg1');
    verifyRightClickSelect('cuboid', 540, 80, 'c1');

    engine.destroy();
  });

  it('allows hovering, selecting, and dragging control points, control edges, and draft bodies across polygon, rect, line, cuboid, and spline', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 800,
      height: 600,
      image: { url: '', rotate: 0 },
      rect: { labels: [{ key: '矩形', value: 'r', color: '#ff0000' }], outOfImage: true } as any,
      line: { labels: [{ key: '线', value: 'l', color: '#0000ff' }], outOfImage: true } as any,
      polygon: {
        labels: [{ key: '面', value: 'pg', color: '#ffaa00' }],
        outOfImage: true,
        edgeAdsorptive: false,
      } as any,
      cuboid: { labels: [{ key: '框3D', value: 'c', color: '#aa00ff' }], outOfImage: true } as any,
    });

    engine.loadData('polygon', [
      {
        id: 'pg-drag',
        order: 1,
        type: 'line',
        label: 'pg',
        points: [
          { id: 'pv1', x: 100, y: 100 },
          { id: 'pv2', x: 260, y: 100 },
          { id: 'pv3', x: 260, y: 260 },
          { id: 'pv4', x: 100, y: 260 },
        ],
      },
      {
        id: 'pg-spline',
        order: 2,
        type: 'spline',
        label: 'pg',
        points: [
          { id: 'sv1', x: 500, y: 100 },
          { id: 'sv2', x: 640, y: 100 },
          { id: 'sv3', x: 570, y: 220 },
        ],
        controlPoints: [
          { x: 540, y: 80 },
          { x: 600, y: 80 },
          { x: 630, y: 160 },
          { x: 600, y: 200 },
          { x: 540, y: 200 },
          { x: 510, y: 160 },
        ],
      },
    ]);
    engine.loadData('rect', [{ id: 'r-drag', order: 3, x: 320, y: 100, width: 100, height: 80, label: 'r' }]);
    engine.loadData('line', [
      {
        id: 'l-drag',
        order: 4,
        type: 'line',
        label: 'l',
        points: [
          { id: 'lv1', x: 100, y: 360 },
          { id: 'lv2', x: 240, y: 360 },
        ],
      },
    ]);
    engine.loadData('cuboid', [
      {
        id: 'c-drag',
        order: 5,
        direction: 'front',
        label: 'c',
        front: {
          tl: { x: 340, y: 340 },
          tr: { x: 420, y: 340 },
          br: { x: 420, y: 420 },
          bl: { x: 340, y: 420 },
        },
        back: {
          tl: { x: 360, y: 320 },
          tr: { x: 440, y: 320 },
          br: { x: 440, y: 400 },
          bl: { x: 360, y: 400 },
        },
      },
    ]);

    const canvas = engine.renderer!.canvas;
    const mkMouse = (type: string, x: number, y: number, button = 0) => {
      const ev = new MouseEvent(type, { button });
      Object.defineProperty(ev, 'offsetX', { value: x });
      Object.defineProperty(ev, 'offsetY', { value: y });
      return ev;
    };

    const rightClickAt = (x: number, y: number) => {
      canvas.dispatchEvent(mkMouse('mousemove', x, y, 0));
      engine.context.axis!.resetOffset();
      canvas.dispatchEvent(mkMouse('mousedown', x, y, 2));
      canvas.dispatchEvent(mkMouse('mouseup', x, y, 2));
    };

    const dragFromTo = (x1: number, y1: number, x2: number, y2: number, skipPreMove = false) => {
      if (!skipPreMove) {
        canvas.dispatchEvent(mkMouse('mousemove', x1, y1, 0));
      }
      engine.context.axis!.resetOffset();
      canvas.dispatchEvent(mkMouse('mousedown', x1, y1, 0));
      canvas.dispatchEvent(mkMouse('mousemove', x2, y2, 0));
      canvas.dispatchEvent(mkMouse('mouseup', x2, y2, 0));
      engine.context.axis!.resetOffset();
    };

    // 1. 多边形：右键选中 -> 悬浮控制点 (100,100) 并拖拽到 (70, 80) -> 再拖拽控制边 -> 再取消选中验证归档坐标
    rightClickAt(180, 180);
    const polyTool = engine.toolMap.get('polygon')!;
    expect(polyTool.draft?.id).toBe('pg-drag');

    canvas.dispatchEvent(mkMouse('mousemove', 100, 100, 0));
    const hoveredPt = engine.context.monitor!.hoveredShape as any;
    expect(hoveredPt).toBeTruthy();
    expect(hoveredPt.isMouseOver).toBe(true);
    expect(hoveredPt.style.stroke).toBe('#fff');

    dragFromTo(100, 100, 70, 80, true);
    expect(polyTool.draft!.data.points[0].x).toBeCloseTo(70, 1);
    expect(polyTool.draft!.data.points[0].y).toBeCloseTo(80, 1);

    // 拖拽多边形右侧控制边 (260, 180) -> (290, 180)
    dragFromTo(260, 180, 290, 180);
    expect(polyTool.draft!.data.points[1].x).toBeCloseTo(290, 1);
    expect(polyTool.draft!.data.points[2].x).toBeCloseTo(290, 1);

    // 拖拽多边形整体 (180, 180) -> (190, 195)
    dragFromTo(180, 180, 190, 195);
    expect(polyTool.draft!.data.points[0].x).toBeCloseTo(80, 1);
    expect(polyTool.draft!.data.points[0].y).toBeCloseTo(95, 1);

    // 缩放 2x 后继续拖拽控制点，校验坐标精确同步
    engine.setScale(2);
    const scaledPt0 = engine.context.axis!.getScaledCoord({ x: 80, y: 95 });
    dragFromTo(scaledPt0.x, scaledPt0.y, scaledPt0.x - 20, scaledPt0.y + 10);
    expect(polyTool.draft!.data.points[0].x).toBeCloseTo(70, 1);
    expect(polyTool.draft!.data.points[0].y).toBeCloseTo(100, 1);

    // 还原缩放并取消选中
    engine.setScale(1);
    rightClickAt(760, 560);
    expect(polyTool.draft).toBeNull();

    // 2. 矩形：直接右键点在左上角控制点上 -> 不动鼠标直接左键拖拽，也应立即可拖
    rightClickAt(320, 100);
    const rectTool = engine.toolMap.get('rect')!;
    expect(rectTool.draft?.id).toBe('r-drag');
    expect((engine.context.monitor!.hoveredShape as any)?.isMouseOver).toBe(true);
    dragFromTo(320, 100, 300, 90, true);
    expect(rectTool.draft!.data.x).toBeCloseTo(300, 1);
    expect(rectTool.draft!.data.y).toBeCloseTo(90, 1);
    expect(rectTool.draft!.data.width).toBeCloseTo(120, 1);
    expect(rectTool.draft!.data.height).toBeCloseTo(90, 1);

    // 拖拽矩形右边控制边 (420, 135) -> (450, 135)
    dragFromTo(420, 135, 450, 135);
    expect(rectTool.draft!.data.width).toBeCloseTo(150, 1);
    rightClickAt(760, 560);
    expect(rectTool.draft).toBeNull();

    // 3. 线条：右键选中 -> 拖拽起点控制点 (100, 360) -> (80, 340)
    rightClickAt(170, 360);
    const lineTool = engine.toolMap.get('line')!;
    expect(lineTool.draft?.id).toBe('l-drag');
    dragFromTo(100, 360, 80, 340);
    expect(lineTool.draft!.data.points[0].x).toBeCloseTo(80, 1);
    expect(lineTool.draft!.data.points[0].y).toBeCloseTo(340, 1);
    rightClickAt(760, 560);
    expect(lineTool.draft).toBeNull();

    // 4. 立体框：右键选中 -> 拖拽 front-tl 控制点 (340, 340) -> (320, 330)
    rightClickAt(380, 380);
    const cuboidTool = engine.toolMap.get('cuboid')!;
    expect(cuboidTool.draft?.id).toBe('c-drag');
    dragFromTo(340, 340, 320, 330);
    expect(cuboidTool.draft!.data.front.tl.x).toBeCloseTo(320, 1);
    expect(cuboidTool.draft!.data.front.tl.y).toBeCloseTo(330, 1);
    rightClickAt(760, 560);
    expect(cuboidTool.draft).toBeNull();

    // 5. 曲线多边形：右键选中 -> 拖拽曲率控制柄 (540, 80) -> (540, 50)，验证控制柄可拖且 Draft.group 仍在 RBush 中
    rightClickAt(570, 140);
    expect(polyTool.draft?.id).toBe('pg-spline');
    dragFromTo(540, 80, 540, 50);
    expect(polyTool.draft!.data.controlPoints![0].y).toBeCloseTo(50, 1);
    expect(engine.context.rbush!.all().some((item) => item._group === polyTool.draft!.group)).toBe(true);

    engine.destroy();
  });

  it('never leaves cursor stuck in grabbing/move state after right-click jitter, out-of-canvas release, blur, or draft destruction', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 800,
      height: 600,
      image: { url: '', rotate: 0 },
      polygon: { labels: [{ key: '面', value: 'pg', color: '#ffaa00' }] } as any,
    });

    engine.loadData('polygon', [
      {
        id: 'pg-cursor',
        order: 1,
        type: 'line',
        label: 'pg',
        points: [
          { id: 'p1', x: 100, y: 100 },
          { id: 'p2', x: 260, y: 100 },
          { id: 'p3', x: 260, y: 260 },
          { id: 'p4', x: 100, y: 260 },
        ],
      },
    ]);

    const canvas = engine.renderer!.canvas;
    const cm = engine.context.cursorManager!;
    const mkMouse = (type: string, x: number, y: number, button = 0) => {
      const ev = new MouseEvent(type, { button });
      Object.defineProperty(ev, 'offsetX', { value: x });
      Object.defineProperty(ev, 'offsetY', { value: y });
      return ev;
    };

    // 1. 右键按下 -> 零位移 mousemove -> 右键松开：不应切入 grabbing，也不应卡在 grabbing
    canvas.dispatchEvent(mkMouse('mousemove', 180, 180, 0));
    canvas.dispatchEvent(mkMouse('mousedown', 180, 180, 2));
    canvas.dispatchEvent(mkMouse('mousemove', 180, 180, 2));
    expect(cm.currentCursor).toBe('default');
    canvas.dispatchEvent(mkMouse('mouseup', 180, 180, 2));
    expect(cm.currentCursor).toBe('default');
    expect(engine.toolMap.get('polygon')!.draft?.id).toBe('pg-cursor');

    // 2. 右键按下 -> 抖动 +2px 后回到原点 (-2px) -> 松开（此时 isMoved=false）：光标必须立即恢复 default
    canvas.dispatchEvent(mkMouse('mousedown', 500, 400, 2));
    canvas.dispatchEvent(mkMouse('mousemove', 502, 400, 2));
    expect(cm.currentCursor).toBe('grabbing');
    canvas.dispatchEvent(mkMouse('mousemove', 500, 400, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 500, 400, 2));
    expect(cm.currentCursor).toBe('default');
    expect(engine.context.axis!.isPanning).toBe(false);

    // 3. 右键在画布内按下并开始拖拽，但在画布外（window）松开：必须结束拖拽并恢复 default
    canvas.dispatchEvent(mkMouse('mousedown', 400, 300, 2));
    canvas.dispatchEvent(mkMouse('mousemove', 430, 320, 2));
    expect(cm.currentCursor).toBe('grabbing');
    expect(engine.context.axis!.isPanning).toBe(true);
    window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
    expect(engine.context.axis!.isPanning).toBe(false);
    expect(cm.currentCursor).toBe('default');

    // 4. 窗口 blur 兜底恢复
    canvas.dispatchEvent(mkMouse('mousedown', 400, 300, 2));
    canvas.dispatchEvent(mkMouse('mousemove', 420, 310, 2));
    expect(cm.currentCursor).toBe('grabbing');
    window.dispatchEvent(new Event('blur'));
    expect(engine.context.axis!.isPanning).toBe(false);
    expect(cm.currentCursor).toBe('default');

    // 5. 悬停在控制点（光标为 move）时直接销毁草稿（例如按 Delete / clearData），光标应恢复 default
    const centerPt = engine.context.axis!.getScaledCoord({ x: 180, y: 180 });
    const cornerPt = engine.context.axis!.getScaledCoord({ x: 100, y: 100 });
    canvas.dispatchEvent(mkMouse('mousemove', centerPt.x, centerPt.y, 0));
    canvas.dispatchEvent(mkMouse('mousedown', centerPt.x, centerPt.y, 2));
    canvas.dispatchEvent(mkMouse('mouseup', centerPt.x, centerPt.y, 2));
    expect(engine.toolMap.get('polygon')!.draft?.id).toBe('pg-cursor');
    canvas.dispatchEvent(mkMouse('mousemove', cornerPt.x, cornerPt.y, 0));
    expect(cm.currentCursor).toBe('move');
    engine.clearData();
    expect(cm.currentCursor).toBe('default');

    engine.destroy();
  });

  it('supports keyboard shortcuts across all shapes (Alt+Click insert/delete, Alt+X crop, Shift line, Ctrl+Z vertex, Esc, Delete/Backspace, Space pan, blur reset)', async () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 800,
      height: 600,
      image: { url: '', rotate: 0 },
      rect: { labels: [{ key: '矩形', value: 'r', color: '#ff0000' }], outOfImage: true } as any,
      point: { labels: [{ key: '点', value: 'p', color: '#00ff00' }], outOfImage: true } as any,
      line: { labels: [{ key: '线', value: 'l', color: '#0000ff' }], outOfImage: true, edgeAdsorptive: false } as any,
      polygon: {
        labels: [{ key: '面', value: 'pg', color: '#ffaa00' }],
        outOfImage: true,
        edgeAdsorptive: false,
      } as any,
      cuboid: { labels: [{ key: '框3D', value: 'c', color: '#aa00ff' }], outOfImage: true } as any,
    });

    const canvas = engine.renderer!.canvas;
    const mkMouse = (type: string, x: number, y: number, button = 0) => {
      const ev = new MouseEvent(type, { button });
      Object.defineProperty(ev, 'offsetX', { value: x });
      Object.defineProperty(ev, 'offsetY', { value: y });
      return ev;
    };
    const keyDown = (key: string, init: KeyboardEventInit = {}) =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
    const keyUp = (key: string, init: KeyboardEventInit = {}) =>
      document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, ...init }));

    // 1. 多边形绘制中 Ctrl+Z 撤回顶点 & Esc 取消绘制
    engine.switch('polygon', 'pg');
    const polyTool = engine.toolMap.get('polygon')!;
    for (const [x, y] of [
      [50, 50],
      [150, 50],
      [150, 150],
    ]) {
      canvas.dispatchEvent(mkMouse('mousemove', x, y, 0));
      canvas.dispatchEvent(mkMouse('mousedown', x, y, 0));
      canvas.dispatchEvent(mkMouse('mouseup', x, y, 0));
      engine.context.axis!.resetOffset();
    }
    expect(polyTool.sketch!.shapes[0].coordinate.length).toBe(4);
    expect(engine.undoSketchVertex()).toBe(true);
    expect(polyTool.sketch!.shapes[0].coordinate.length).toBe(3);
    keyDown('Escape');
    keyUp('Escape');
    expect(polyTool.sketch).toBeNull();

    // 2. 多边形选中后：Alt+悬停边+左键插点、Alt+左键删点、Esc(selectAnnotation(undefined,undefined))取消选中
    engine.loadData('polygon', [
      {
        id: 'pg-main',
        order: 1,
        type: 'line',
        label: 'pg',
        points: [
          { id: 'v1', x: 100, y: 100 },
          { id: 'v2', x: 300, y: 100 },
          { id: 'v3', x: 300, y: 300 },
          { id: 'v4', x: 100, y: 300 },
        ],
      },
      {
        id: 'pg-overlap',
        order: 2,
        type: 'line',
        label: 'pg',
        points: [
          { id: 'o1', x: 200, y: 150 },
          { id: 'o2', x: 360, y: 150 },
          { id: 'o3', x: 360, y: 250 },
          { id: 'o4', x: 200, y: 250 },
        ],
      },
    ]);

    engine.selectAnnotation('polygon', 'pg-main');
    expect(polyTool.draft?.id).toBe('pg-main');

    // Alt + 悬停上边 (200, 100) + 左键点击插入顶点
    keyDown('Alt', { altKey: true });
    canvas.dispatchEvent(mkMouse('mousemove', 200, 100, 0));
    canvas.dispatchEvent(mkMouse('mousedown', 200, 100, 0));
    canvas.dispatchEvent(mkMouse('mouseup', 200, 100, 0));
    keyUp('Alt');
    expect(polyTool.draft!.data.points.length).toBe(5);

    // Alt + 点击刚插入的顶点 (200, 100) 删除顶点
    keyDown('Alt', { altKey: true });
    canvas.dispatchEvent(mkMouse('mousemove', 200, 100, 0));
    canvas.dispatchEvent(mkMouse('mousedown', 200, 100, 0));
    canvas.dispatchEvent(mkMouse('mouseup', 200, 100, 0));
    keyUp('Alt');
    expect(polyTool.draft!.data.points.length).toBe(4);

    // 3. Alt + X 裁剪多边形重叠区域：异步返回后仍保持实例 EngineContext，新控制点可继续拖拽
    keyDown('Alt', { altKey: true });
    keyDown('x', { code: 'KeyX', altKey: true });
    keyUp('x', { code: 'KeyX' });
    keyUp('Alt');
    // 等待异步 polygon-clipping 完成
    await new Promise((resolve) => setTimeout(resolve, 50));
    // 裁剪后的多边形应当凹进去（顶点 > 4）且新的顶点控制点仍在当前实例上下文内可悬停拖拽
    expect(polyTool.draft!.data.points.length).toBeGreaterThan(4);
    const pt0 = { ...polyTool.draft!.data.points[0] };
    canvas.dispatchEvent(mkMouse('mousemove', pt0.x, pt0.y, 0));
    expect((engine.context.monitor!.hoveredShape as any)?.isMouseOver).toBe(true);
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', pt0.x, pt0.y, 0));
    canvas.dispatchEvent(mkMouse('mousemove', pt0.x - 10, pt0.y - 10, 0));
    canvas.dispatchEvent(mkMouse('mouseup', pt0.x - 10, pt0.y - 10, 0));
    engine.context.axis!.resetOffset();
    expect(polyTool.draft!.data.points[0].x).toBeCloseTo(pt0.x - 10, 1);

    // Esc 取消选中态（selectAnnotation(undefined, undefined)）
    engine.selectAnnotation(undefined, undefined);
    expect(polyTool.draft).toBeNull();

    // 4. Line：Shift 绘制水平线、Ctrl+Z 撤回顶点、Alt+插点/删点、Backspace 删除
    engine.switch('line', 'l');
    const lineTool = engine.toolMap.get('line')!;
    canvas.dispatchEvent(mkMouse('mousemove', 50, 420, 0));
    canvas.dispatchEvent(mkMouse('mousedown', 50, 420, 0));
    canvas.dispatchEvent(mkMouse('mouseup', 50, 420, 0));
    keyDown('Shift', { shiftKey: true });
    canvas.dispatchEvent(mkMouse('mousemove', 200, 432, 0));
    // Shift 水平对齐后 y 应锁定在 420
    expect(lineTool.sketch!.last()!.coordinate[1].y).toBeCloseTo(420, 1);
    canvas.dispatchEvent(mkMouse('mousedown', 200, 432, 0));
    canvas.dispatchEvent(mkMouse('mouseup', 200, 432, 0));
    keyUp('Shift');
    // 撤回一个顶点后再继续绘制并右键完成
    expect(engine.undoSketchVertex()).toBe(true);
    canvas.dispatchEvent(mkMouse('mousemove', 250, 420, 0));
    canvas.dispatchEvent(mkMouse('mousedown', 250, 420, 0));
    canvas.dispatchEvent(mkMouse('mouseup', 250, 420, 0));
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', 250, 420, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 250, 420, 2));
    expect(lineTool.draft).not.toBeNull();
    expect(lineTool.draft!.data.points.length).toBe(2);

    // Line 选中后 Alt+悬停线段插点 -> 变成 3 点，再 Alt+点击中间点删点 -> 变回 2 点
    keyDown('Alt', { altKey: true });
    canvas.dispatchEvent(mkMouse('mousemove', 150, 420, 0));
    canvas.dispatchEvent(mkMouse('mousedown', 150, 420, 0));
    canvas.dispatchEvent(mkMouse('mouseup', 150, 420, 0));
    keyUp('Alt');
    expect(lineTool.draft!.data.points.length).toBe(3);

    keyDown('Alt', { altKey: true });
    canvas.dispatchEvent(mkMouse('mousemove', 150, 420, 0));
    canvas.dispatchEvent(mkMouse('mousedown', 150, 420, 0));
    canvas.dispatchEvent(mkMouse('mouseup', 150, 420, 0));
    keyUp('Alt');
    expect(lineTool.draft!.data.points.length).toBe(2);

    // Backspace 删除选中线条
    keyDown('Backspace');
    keyUp('Backspace');
    expect(lineTool.draft).toBeNull();
    expect(lineTool.data.length).toBe(0);

    // 5. Rect：Esc 取消草图、Delete 删除选中矩形
    engine.switch('rect', 'r');
    const rectTool = engine.toolMap.get('rect')!;
    canvas.dispatchEvent(mkMouse('mousemove', 450, 400, 0));
    canvas.dispatchEvent(mkMouse('mousedown', 450, 400, 0));
    canvas.dispatchEvent(mkMouse('mousemove', 550, 480, 0));
    expect(rectTool.sketch).not.toBeNull();
    keyDown('Escape');
    keyUp('Escape');
    expect(rectTool.sketch).toBeNull();

    engine.loadData('rect', [{ id: 'r-del', order: 10, x: 450, y: 400, width: 80, height: 60, label: 'r' }]);
    engine.selectAnnotation('rect', 'r-del');
    expect(rectTool.draft?.id).toBe('r-del');
    keyDown('Delete');
    keyUp('Delete');
    expect(rectTool.draft).toBeNull();
    expect(rectTool.data.length).toBe(0);

    // 6. Space + 左键拖拽平移画布（不误触绘制），且 window blur 清空卡住的修饰键
    const prevOffsetX = engine.context.axis!.offsetX;
    keyDown(' ');
    expect(engine.keyboard?.Space).toBe(true);
    canvas.dispatchEvent(mkMouse('mousedown', 500, 300, 0));
    canvas.dispatchEvent(mkMouse('mousemove', 540, 320, 0));
    expect(engine.context.axis!.offsetX).toBeCloseTo(prevOffsetX + 40, 1);
    expect(rectTool.sketch).toBeNull();
    window.dispatchEvent(new Event('blur'));
    expect(engine.keyboard?.Space).toBe(false);
    expect(engine.keyboard?.Alt).toBe(false);
    expect(engine.keyboard?.Shift).toBe(false);

    engine.destroy();
  });

  it('uses exact Bezier bounding box and curve/contour hit-testing for Spline and ClosedSpline selection', () => {
    const container = makeContainer();
    const engine = new Annotator({
      container,
      width: 800,
      height: 600,
      image: { url: '', rotate: 0 },
      line: { labels: [{ key: '曲线', value: 'l', color: '#0000ff' }], lineType: 'spline', outOfImage: true } as any,
      polygon: {
        labels: [{ key: '闭合曲线', value: 'pg', color: '#ffaa00' }],
        lineType: 'spline',
        outOfImage: true,
      } as any,
    });

    // 1. 开放拱形曲线：锚点都在 y=200 (100,200) -> (300,200)，但控制点把弧线大幅向上拉到 y=125（完全超出锚点矩形！）
    engine.loadData('line', [
      {
        id: 'arch-spline',
        order: 1,
        type: 'spline',
        label: 'l',
        points: [
          { id: 'a1', x: 100, y: 200 },
          { id: 'a2', x: 300, y: 200 },
        ],
        controlPoints: [
          { x: 100, y: 100 },
          { x: 300, y: 100 },
        ],
      },
    ]);

    // 2. C 形凹闭合曲线：上弧鼓出锚点、右侧大幅内凹，用于同时验证鼓出区可点中 & 凹口空白不误中
    engine.loadData('polygon', [
      {
        id: 'c-closed-spline',
        order: 2,
        type: 'spline',
        label: 'pg',
        points: [
          { id: 'c1', x: 450, y: 150 },
          { id: 'c2', x: 650, y: 150 },
          { id: 'c3', x: 650, y: 350 },
          { id: 'c4', x: 450, y: 350 },
        ],
        controlPoints: [
          // c1->c2 上弧向上鼓出到 y ≈ 75
          { x: 450, y: 50 },
          { x: 650, y: 50 },
          // c2->c3 右边大幅向左凹进到 x ≈ 500，使 (630, 250) 位于凹口外部空白
          { x: 450, y: 150 },
          { x: 450, y: 350 },
          // c3->c4 底边直线
          { x: 650, y: 350 },
          { x: 450, y: 350 },
          // c4->c1 左边直线
          { x: 450, y: 350 },
          { x: 450, y: 150 },
        ],
      },
    ]);

    const canvas = engine.renderer!.canvas;
    const mkMouse = (type: string, x: number, y: number, button = 0) => {
      const ev = new MouseEvent(type, { button });
      Object.defineProperty(ev, 'offsetX', { value: x });
      Object.defineProperty(ev, 'offsetY', { value: y });
      return ev;
    };

    // --- 验证开放曲线 Spline ---
    // 拱顶中点 B(0.5) = (200, 125) 超出锚点 y=200，必须精确命中并可右键选中！
    canvas.dispatchEvent(mkMouse('mousemove', 200, 125, 0));
    expect(engine.context.monitor!.hoveredGroup?.id).toBe('arch-spline');

    // 拱下方空心区域 (200, 185) 虽在包围盒内但距弧线 60px，必须不命中！
    canvas.dispatchEvent(mkMouse('mousemove', 200, 185, 0));
    expect(engine.context.monitor!.hoveredGroup).toBeNull();

    // 右键拱顶选中开放曲线 -> 再右键拱下方空白 (200, 185) 应能取消选中！
    canvas.dispatchEvent(mkMouse('mousemove', 200, 125, 0));
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', 200, 125, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 200, 125, 2));
    expect(engine.toolMap.get('line')!.draft?.id).toBe('arch-spline');

    canvas.dispatchEvent(mkMouse('mousemove', 200, 185, 0));
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', 200, 185, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 200, 185, 2));
    expect(engine.toolMap.get('line')!.draft).toBeNull();

    // --- 验证闭合曲线 ClosedSpline ---
    // 向上鼓出的弧顶内侧 (550, 100) 超出锚点 y=150，必须精确命中！
    canvas.dispatchEvent(mkMouse('mousemove', 550, 100, 0));
    expect(engine.context.monitor!.hoveredGroup?.id).toBe('c-closed-spline');

    // 右侧凹口空白 (630, 250) 虽在包围盒内但在曲线外，必须不命中！
    canvas.dispatchEvent(mkMouse('mousemove', 630, 250, 0));
    expect(engine.context.monitor!.hoveredGroup).toBeNull();

    // 左侧实心填充内部 (475, 250) 必须命中且可右键选中，再右键凹口空白 (630, 250) 取消选中！
    canvas.dispatchEvent(mkMouse('mousemove', 475, 250, 0));
    expect(engine.context.monitor!.hoveredGroup?.id).toBe('c-closed-spline');
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', 475, 250, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 475, 250, 2));
    expect(engine.toolMap.get('polygon')!.draft?.id).toBe('c-closed-spline');

    canvas.dispatchEvent(mkMouse('mousemove', 630, 250, 0));
    engine.context.axis!.resetOffset();
    canvas.dispatchEvent(mkMouse('mousedown', 630, 250, 2));
    canvas.dispatchEvent(mkMouse('mouseup', 630, 250, 2));
    expect(engine.toolMap.get('polygon')!.draft).toBeNull();

    engine.destroy();
  });
});
