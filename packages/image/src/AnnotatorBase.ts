import { Renderer } from './core/Renderer';
import { CuboidTool, PointTool, RectTool } from './tools';
import { LineTool } from './tools/Line.tool';
import type { ImageOption } from './core/BackgroundRenderer';
import { BackgroundRenderer } from './core/BackgroundRenderer';
import type { Axis } from './core/Axis';
import type { AllTypeAnnotationDataGroup, AnnotationTool, AnnotationToolData, ToolName } from './interface';
import { EInternalEvent } from './enums';
import type { Monitor } from './core/Monitor';
import { createAxis } from './singletons/axis';
import { createMonitor, createRBush } from './singletons';
import { PolygonTool } from './tools/Polygon.tool';
import { Annotation } from './annotations';
import { TOOL_NAMES } from './constant';
import type { CursorManager } from './core/CursorManager';
import { createCursorManager } from './singletons/cursorManager';
import { createConfig } from './singletons/annotationConfig';
import type { AnnotatorOptions } from './core/AnnotatorConfig';
import { RelationTool } from './tools/Relation.tool';
import { clearDestroyedEngineContext, EngineContext, runWithEngineContext } from './core/EngineContext';
import type { EventName } from './core/EngineContext';
import type { CustomRBush } from './core/CustomRBush';
import { collectShapeCommands, collectTextLabels, resolveCursorRender } from './renderer/RenderPipeline';
import type { ActiveBackendType, DrawCommand, RenderDirtyFlags, TextLabelSpec } from './renderer/types';

const ToolMapping = {
  line: LineTool,
  point: PointTool,
  rect: RectTool,
  polygon: PolygonTool,
  cuboid: CuboidTool,
  relation: RelationTool,
} as const;

export class AnnotatorBase {
  public readonly context: EngineContext = new EngineContext();

  public renderer: Renderer | null = null;

  public backgroundRenderer: BackgroundRenderer | null = null;

  public activeToolName: ToolName | null = null;

  public container: HTMLDivElement | null = null;

  public config: AnnotatorOptions;

  protected monitor: Monitor | null = null;

  protected tools: Map<ToolName, AnnotationTool> = new Map();

  protected axis: Axis | null = null;

  protected rbush: CustomRBush | null = null;

  protected cursorManager: CursorManager | null = null;

  private _dirty: RenderDirtyFlags = {
    view: true,
    static: true,
    draft: true,
    cursor: true,
  };

  private _cachedStaticCommands: DrawCommand[] = [];

  private _cachedTextLabels: TextLabelSpec[] = [];

  private _staticVersion = 0;

  constructor(params: AnnotatorOptions) {
    const { container } = params;

    if (!container) {
      throw new Error('container is required');
    }

    this.container = container;
    this.context.markDirty = (flags) => {
      if (!flags) {
        this._dirty.view = true;
        this._dirty.static = true;
        this._dirty.draft = true;
        this._dirty.cursor = true;
        return;
      }
      if (flags.view) {
        this._dirty.view = true;
      }
      if (flags.static) {
        this._dirty.static = true;
      }
      if (flags.draft) {
        this._dirty.draft = true;
      }
      if (flags.cursor) {
        this._dirty.cursor = true;
      }
    };

    this.config = runWithEngineContext(this.context, () => {
      const cfg = createConfig(params);
      this.rbush = createRBush();
      return cfg;
    });

    this._init();
    this.render();
  }

  public get backendType(): ActiveBackendType | null {
    return this.renderer?.backendType ?? null;
  }

  public _init() {
    runWithEngineContext(this.context, () => {
      // 添加鼠标光标
      this._initialContainer();
      this._initialAxis();
      this.monitor = createMonitor(this.renderer!.canvas, {
        getTools: () => this.tools,
      });
      this.cursorManager = createCursorManager(this.container, { x: 0, y: 0 });

      if (!this.config.editable) {
        this.cursorManager?.disable();
      }

      this._initialTools();
    });
  }

  private _initialContainer() {
    const { container, width, height, image, renderer: rendererMode } = this.config;

    container.style.width = `${width}px`;
    container.style.height = `${height}px`;
    container.style.position = 'relative';
    container.style.overflow = 'hidden';

    this.renderer = new Renderer({
      container,
      width,
      height,
      zIndex: 2,
      mode: rendererMode ?? 'auto',
      onContextRestored: () => {
        this.context.markDirty();
        this.render();
      },
      onBackendDowngraded: (newCanvas) => {
        // WebGL2 -> Canvas2D 热降级后无缝迁移 Monitor 的鼠标/滚轮监听
        this.monitor?.setCanvas(newCanvas);
        this.context.markDirty();
      },
    });

    this.backgroundRenderer = new BackgroundRenderer({
      container,
      width,
      height,
      rotate: image?.rotate,
      zIndex: 1,
      renderer: this.renderer,
      onRequestRender: () => {
        this.context.markDirty({ view: true });
        this.render();
      },
    });
  }

  private _initialAxis() {
    if (!this.renderer) {
      return;
    }

    this.axis = createAxis({
      renderer: this.renderer,
    });

    this.context.eventEmitter.on(EInternalEvent.Render, this.render);
  }

  private _initialTools() {
    const { config } = this;

    if (config.strokeWidth) {
      Annotation.strokeWidth = config.strokeWidth;
    }

    if (config.strokeOpacity) {
      Annotation.strokeOpacity = config.strokeOpacity;
    }

    if (config.fillOpacity) {
      Annotation.fillOpacity = config.fillOpacity;
    }

    TOOL_NAMES.forEach((toolName) => {
      if (config[toolName]) {
        const ToolClass = ToolMapping[toolName];
        this.use(
          ToolClass.create({
            ...(config[toolName] as any),
            requestEdit: typeof config.requestEdit === 'function' ? config.requestEdit : () => true,
            showOrder: config.showOrder ?? false,
            getTools: () => this.tools,
          }),
        );
      }
    });
  }

  public use(instance: AnnotationTool) {
    const { tools } = this;
    if (tools.has(instance.name)) {
      throw new Error(`Tool ${instance.name} already exists!`);
    }

    tools.set(instance.name, instance);

    return this;
  }

  public render = () => {
    return runWithEngineContext(this.context, () => {
      const { renderer, backgroundRenderer, tools, rbush, cursorManager } = this;

      if (!renderer) {
        return this;
      }

      const bgState = backgroundRenderer ? backgroundRenderer.getRenderState() : null;

      // 仅在静态层发生增删改或样式变化时重建原始坐标系下的静态命令与文本标签缓存；
      // 平移/缩放（view）和十字光标移动（cursor）完全复用持久化静态命令与 GPU VBO！
      if (this._dirty.static) {
        const annotations: Annotation<any, any>[] = [];

        tools.forEach((tool) => {
          if (tool.drawing) {
            tool.drawing.forEach((ann) => {
              annotations.push(ann as Annotation<any, any>);
            });
          }
        });

        annotations.sort((a, b) => a.data.order - b.data.order);

        const staticCommands: DrawCommand[] = [];
        for (let i = 0; i < annotations.length; i++) {
          collectShapeCommands(annotations[i].group, staticCommands, 'origin');
        }

        this._cachedStaticCommands = staticCommands;
        this._cachedTextLabels = collectTextLabels(annotations);
        this._staticVersion += 1;
      }

      // 收集草稿、绘制中的草图与吸附预设点（屏幕坐标）
      const overlayCommands: DrawCommand[] = [];
      let activeDraft: any = null;

      tools.forEach((tool) => {
        if (tool.sketch) {
          collectShapeCommands(tool.sketch, overlayCommands, 'screen');
        }
        if (tool.draft) {
          activeDraft = tool.draft;
        }
      });

      if (activeDraft?.group) {
        collectShapeCommands(activeDraft.group, overlayCommands, 'screen');
        if (activeDraft.selectionShape) {
          collectShapeCommands(activeDraft.selectionShape, overlayCommands, 'screen');
        }
      }

      if (rbush?.nearestPoint) {
        collectShapeCommands(rbush.nearestPoint, overlayCommands, 'screen');
      }

      const { cursor, customCursorRender } = resolveCursorRender(cursorManager, renderer.ratio);
      const currentAxis = this.axis;

      renderer.renderFrame({
        width: renderer.options.width,
        height: renderer.options.height,
        dpr: renderer.ratio,
        viewOffset: {
          x: currentAxis?.offsetX ?? 0,
          y: currentAxis?.offsetY ?? 0,
        },
        viewScale: currentAxis?.scale ?? 1,
        staticVersion: this._staticVersion,
        staticCoordinateSpace: 'origin',
        maxVisibleLabels: this.config?.maxVisibleLabels ?? 500,
        background: bgState,
        staticCommands: this._cachedStaticCommands,
        overlayCommands,
        textLabels: this._cachedTextLabels,
        cursor,
        customCursorRender,
      });

      this._dirty.view = false;
      this._dirty.static = false;
      this._dirty.draft = false;
      this._dirty.cursor = false;

      return this;
    });
  };

  public loadImage(url: string, options?: Omit<ImageOption, 'container' | 'width' | 'height' | 'url' | 'zIndex'>) {
    return runWithEngineContext(this.context, () => {
      const { config } = this;
      this.context.markDirty();

      return this.backgroundRenderer!.loadImage(url, {
        ...options,
        width: config.width,
        height: config.height,
        container: config.container,
        rotate: config?.image?.rotate ?? 0,
      });
    });
  }

  /**
   * 加载标注数据
   */
  public loadData<T extends ToolName>(toolName: T, data: AnnotationToolData<T>) {
    runWithEngineContext(this.context, () => {
      if (!data) {
        return;
      }

      const { config, tools } = this;
      const tool = tools.get(toolName);

      if (!config) {
        return;
      }

      const ToolClass = ToolMapping[toolName];
      const toolConfig = config[toolName];

      if (tool) {
        tool.load(data as AllTypeAnnotationDataGroup);
      } else if (TOOL_NAMES.includes(toolName)) {
        this.use(
          ToolClass.create({
            ...toolConfig,
            showOrder: config.showOrder ?? false,
            requestEdit: typeof config.requestEdit === 'function' ? config.requestEdit : () => true,
            data: data as AllTypeAnnotationDataGroup,
            getTools: () => this.tools,
          }),
        );
      } else {
        // eslint-disable-next-line no-console
        console.warn(`Tool ${toolName} is not supported`);
        return;
      }

      this.context.markDirty({ static: true });
      this.render();
      this.emit('load', toolName, data);
    });
  }

  public destroy() {
    runWithEngineContext(this.context, () => {
      this.tools.forEach((tool) => {
        tool.clear();
        tool.destroy();
      });
      this.context.eventEmitter.removeAllListeners();
      this.tools.clear();
      this.axis?.destroy();
      this.monitor?.destroy();
      this.rbush?.destroy();
      this.monitor = null;
      this.axis = null;
      this.rbush = null;
      this.renderer?.destroy();
      this.renderer = null;
      this.backgroundRenderer?.destroy();
      this.backgroundRenderer = null;
      this._cachedStaticCommands = [];
      this._cachedTextLabels = [];
      this.config = null as any;
    });
    clearDestroyedEngineContext(this.context);
  }

  public on = (name: EventName, callback: (...args: any[]) => void) => this.context.eventEmitter.on(name, callback);

  public off = (name: EventName, callback: (...args: any[]) => void) => this.context.eventEmitter.off(name, callback);

  public emit = (name: EventName, ...args: any[]) => this.context.eventEmitter.emit(name, ...args);

  public once = (name: EventName, callback: (...args: any[]) => void) => this.context.eventEmitter.once(name, callback);

  public removeAllListeners = () => this.context.eventEmitter.removeAllListeners();
}
