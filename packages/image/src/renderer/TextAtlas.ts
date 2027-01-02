export interface TextRenderStyle {
  text: string;
  orderPrefix?: string;
  backgroundColor: string;
  textColor?: string;
  fontSize?: number;
  fontFamily?: string;
  maxWidth?: number;
  paddingX?: number;
  paddingY?: number;
}

interface InternalTextRenderStyle extends TextRenderStyle {
  paddingLeft?: number;
  paddingRight?: number;
  compactWidth?: boolean;
}

export interface TextAtlasEntry {
  key: string;
  pageIndex: number;
  /** 图集物理像素区域 */
  atlasX: number;
  atlasY: number;
  atlasW: number;
  atlasH: number;
  /** 归一化 UV [0..1] */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** 逻辑 CSS 像素宽高（用于定位和构建 Quad） */
  logicalWidth: number;
  logicalHeight: number;
  lastUsedFrame: number;
}

export interface TextAtlasPage {
  index: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  size: number;
  /** Shelf packing 游标 */
  shelfX: number;
  shelfY: number;
  shelfHeight: number;
  /** 增量脏区域列表，供 WebGL2 texSubImage2D 精确上传 */
  dirtyRects: { x: number; y: number; w: number; h: number }[];
  /** 整页是否需要完整上传（新建或清空后） */
  needsFullUpload: boolean;
}

const DEFAULT_FONT_SIZE = 12;
const DEFAULT_FONT_FAMILY = 'sans-serif';
const DEFAULT_TEXT_COLOR = '#ffffff';
const DEFAULT_PADDING_X = 4;
const DEFAULT_PADDING_Y = 2;
const LINE_HEIGHT_RATIO = 1.35;
const ITEM_GUTTER = 2; // 物理像素间距，避免线性采样串色

/**
 * 动态文本纹理图集（Shelf Packing + 多页 + DPR 自适应 + LRU 淘汰）。
 *
 * - 使用离屏 Canvas2D 按 DPR 栅格化中文/英文/Emoji/多行换行/背景胶囊，
 *   WebGL2 后端通过 texSubImage2D 增量上传并以 Instanced Quad 一次性绘制；
 * - Canvas2D 降级后端也可以直接从图集 page.canvas 做 drawImage 复用，
 *   彻底替代只读 DomPortal 并消灭 clientWidth/clientHeight 强制同步回流。
 */
export class TextAtlas {
  public readonly pageSize: number;

  public readonly maxPages: number;

  private _dpr: number;

  private _pages: TextAtlasPage[] = [];

  private _entries: Map<string, TextAtlasEntry> = new Map();

  private _frameCounter = 0;

  private _measureCanvas: HTMLCanvasElement | null = null;

  private _measureCtx: CanvasRenderingContext2D | null = null;

  constructor(options?: { pageSize?: number; maxPages?: number; dpr?: number }) {
    this.pageSize = options?.pageSize ?? 2048;
    this.maxPages = options?.maxPages ?? 4;
    this._dpr = options?.dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  }

  public get dpr(): number {
    return this._dpr;
  }

  public get pages(): readonly TextAtlasPage[] {
    return this._pages;
  }

  public get entryCount(): number {
    return this._entries.size;
  }

  public beginFrame() {
    this._frameCounter += 1;
  }

  /**
   * 当 devicePixelRatio 变化时清空图集，按新像素比重建保证文字锐利。
   */
  public setDpr(nextDpr: number): boolean {
    const safeDpr = Math.max(1, nextDpr || 1);
    if (Math.abs(safeDpr - this._dpr) < 0.01) {
      return false;
    }

    this._dpr = safeDpr;
    this.clear();
    return true;
  }

  public buildKey(style: TextRenderStyle): string {
    const px = style.paddingX ?? DEFAULT_PADDING_X;
    return this._buildInternalKey({ ...style, paddingLeft: px, paddingRight: px, compactWidth: false });
  }

  private _buildInternalKey(style: InternalTextRenderStyle): string {
    const fontSize = style.fontSize ?? DEFAULT_FONT_SIZE;
    const fontFamily = style.fontFamily ?? DEFAULT_FONT_FAMILY;
    const textColor = style.textColor ?? DEFAULT_TEXT_COLOR;
    const maxWidth = style.maxWidth ?? 0;
    const px = style.paddingX ?? DEFAULT_PADDING_X;
    const pL = style.paddingLeft ?? px;
    const pR = style.paddingRight ?? px;
    const py = style.paddingY ?? DEFAULT_PADDING_Y;
    const compact = style.compactWidth ? 1 : 0;
    if (pL === px && pR === px && !compact) {
      return `${this._dpr}|${fontSize}|${fontFamily}|${textColor}|${style.backgroundColor}|${maxWidth}|${px}|${py}|${style.text}`;
    }
    return `${this._dpr}|${fontSize}|${fontFamily}|${textColor}|${style.backgroundColor}|${maxWidth}|${pL}:${pR}|${py}|${compact}|${style.text}`;
  }

  public getOrCreate(style: TextRenderStyle): TextAtlasEntry | null {
    const px = style.paddingX ?? DEFAULT_PADDING_X;
    return this._getOrCreateInternal({ ...style, paddingLeft: px, paddingRight: px, compactWidth: false });
  }

  /**
   * 解析标签对应的图集条目列表：
   * - 无 orderPrefix 或存在折行/换行时退回整串单条目；
   * - 存在 orderPrefix 且主体为单行时，拆分为「数字/空格独立字形 + 标签主体」，
   *   使 10,000 个带序号标注在图集中仅占 ~100 余个小槽位，彻底消除多页 LRU 抖动。
   */
  public resolveLabelEntries(style: TextRenderStyle): {
    entries: TextAtlasEntry[];
    totalWidth: number;
    height: number;
  } | null {
    const prefix = style.orderPrefix;
    const maxWidth = style.maxWidth ?? 0;

    if (!prefix || maxWidth > 0 || (style.text && style.text.includes('\n'))) {
      const fullText = prefix ? `${prefix}${style.text}` : style.text;
      if (!fullText) {
        return null;
      }
      const entry = this.getOrCreate({ ...style, text: fullText });
      if (!entry) {
        return null;
      }
      return {
        entries: [entry],
        totalWidth: entry.logicalWidth,
        height: entry.logicalHeight,
      };
    }

    const px = style.paddingX ?? DEFAULT_PADDING_X;
    const hasBody = Boolean(style.text && style.text.length > 0);
    const entries: TextAtlasEntry[] = [];
    let totalWidth = 0;
    let height = 0;

    for (let i = 0; i < prefix.length; i++) {
      const ch = prefix[i];
      const padL = i === 0 ? px : 0;
      const padR = !hasBody && i === prefix.length - 1 ? px : 0;
      const glyph = this._getOrCreateInternal({
        ...style,
        text: ch,
        paddingLeft: padL,
        paddingRight: padR,
        compactWidth: true,
      });
      if (!glyph) {
        return null;
      }
      entries.push(glyph);
      totalWidth += glyph.logicalWidth;
      if (glyph.logicalHeight > height) {
        height = glyph.logicalHeight;
      }
    }

    if (hasBody) {
      const body = this._getOrCreateInternal({
        ...style,
        text: style.text,
        paddingLeft: 0,
        paddingRight: px,
        compactWidth: true,
      });
      if (!body) {
        return null;
      }
      entries.push(body);
      totalWidth += body.logicalWidth;
      if (body.logicalHeight > height) {
        height = body.logicalHeight;
      }
    }

    if (entries.length === 0) {
      return null;
    }

    return { entries, totalWidth, height };
  }

  private _getOrCreateInternal(style: InternalTextRenderStyle): TextAtlasEntry | null {
    const key = this._buildInternalKey(style);
    const existing = this._entries.get(key);
    if (existing) {
      existing.lastUsedFrame = this._frameCounter;
      return existing;
    }

    const fontSize = style.fontSize ?? DEFAULT_FONT_SIZE;
    const fontFamily = style.fontFamily ?? DEFAULT_FONT_FAMILY;
    const textColor = style.textColor ?? DEFAULT_TEXT_COLOR;
    const maxWidth = style.maxWidth ?? 0;
    const paddingX = style.paddingX ?? DEFAULT_PADDING_X;
    const paddingLeft = style.paddingLeft ?? paddingX;
    const paddingRight = style.paddingRight ?? paddingX;
    const paddingY = style.paddingY ?? DEFAULT_PADDING_Y;
    const compactWidth = Boolean(style.compactWidth);

    const layout = this._measureAndWrap(
      style.text,
      fontSize,
      fontFamily,
      maxWidth,
      paddingLeft,
      paddingRight,
      paddingY,
      compactWidth,
    );
    if (!layout) {
      return null;
    }

    const physW = Math.min(this.pageSize - ITEM_GUTTER * 2, Math.max(1, Math.ceil(layout.logicalWidth * this._dpr)));
    const physH = Math.min(this.pageSize - ITEM_GUTTER * 2, Math.max(1, Math.ceil(layout.logicalHeight * this._dpr)));

    const alloc = this._allocateRect(physW, physH);
    if (!alloc) {
      return null;
    }

    const { page, x, y } = alloc;
    const { ctx } = page;

    ctx.save();
    ctx.clearRect(x, y, physW, physH);
    ctx.beginPath();
    ctx.rect(x, y, physW, physH);
    ctx.clip();

    // 绘制背景胶囊
    if (style.backgroundColor && style.backgroundColor !== 'transparent') {
      ctx.fillStyle = style.backgroundColor;
      ctx.fillRect(x, y, physW, physH);
    }

    // 绘制文本（按 DPR 缩放）
    ctx.scale(this._dpr, this._dpr);
    ctx.font = `${fontSize}px ${fontFamily}`;
    ctx.fillStyle = textColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const baseX = x / this._dpr + paddingLeft;
    const startY = y / this._dpr + paddingY + layout.lineHeight * 0.5;

    for (let i = 0; i < layout.lines.length; i++) {
      ctx.fillText(layout.lines[i], baseX, startY + i * layout.lineHeight);
    }

    ctx.restore();

    page.dirtyRects.push({ x, y, w: physW, h: physH });

    const entry: TextAtlasEntry = {
      key,
      pageIndex: page.index,
      atlasX: x,
      atlasY: y,
      atlasW: physW,
      atlasH: physH,
      u0: x / page.size,
      v0: y / page.size,
      u1: (x + physW) / page.size,
      v1: (y + physH) / page.size,
      logicalWidth: compactWidth ? physW / this._dpr : layout.logicalWidth,
      logicalHeight: compactWidth ? physH / this._dpr : layout.logicalHeight,
      lastUsedFrame: this._frameCounter,
    };

    this._entries.set(key, entry);
    return entry;
  }

  public getPage(index: number): TextAtlasPage | undefined {
    return this._pages[index];
  }

  public clear() {
    this._entries.clear();
    for (const page of this._pages) {
      page.ctx.clearRect(0, 0, page.size, page.size);
      page.shelfX = ITEM_GUTTER;
      page.shelfY = ITEM_GUTTER;
      page.shelfHeight = 0;
      page.dirtyRects = [];
      page.needsFullUpload = true;
    }
  }

  public destroy() {
    this._entries.clear();
    this._pages = [];
    this._measureCanvas = null;
    this._measureCtx = null;
  }

  private _getMeasureCtx(): CanvasRenderingContext2D | null {
    if (!this._measureCtx) {
      if (typeof document === 'undefined') {
        return null;
      }
      this._measureCanvas = document.createElement('canvas');
      this._measureCanvas.width = 1;
      this._measureCanvas.height = 1;
      this._measureCtx = this._measureCanvas.getContext('2d');
    }
    return this._measureCtx;
  }

  private _measureAndWrap(
    text: string,
    fontSize: number,
    fontFamily: string,
    maxWidth: number,
    paddingLeft: number,
    paddingRight: number,
    paddingY: number,
    compactWidth: boolean,
  ): { lines: string[]; lineHeight: number; logicalWidth: number; logicalHeight: number } | null {
    const ctx = this._getMeasureCtx();
    const lineHeight = Math.ceil(fontSize * LINE_HEIGHT_RATIO);
    const rawLines = (text ?? '').split('\n');
    const wrappedLines: string[] = [];

    if (ctx) {
      ctx.font = `${fontSize}px ${fontFamily}`;
    }

    const measure = (s: string) => {
      if (ctx) {
        const w = ctx.measureText(s).width;
        if (w > 0 || s.length === 0) {
          return w;
        }
      }
      // 无 DOM Canvas2D（例如极简 jsdom 环境）下的回退估算
      let width = 0;
      for (let i = 0; i < s.length; i++) {
        width += s.charCodeAt(i) > 255 ? fontSize : fontSize * 0.6;
      }
      return width;
    };

    const innerMaxWidth = maxWidth > 0 ? Math.max(fontSize, maxWidth - paddingLeft - paddingRight) : 0;

    for (const rawLine of rawLines) {
      if (!innerMaxWidth || measure(rawLine) <= innerMaxWidth) {
        wrappedLines.push(rawLine);
        continue;
      }

      let current = '';
      for (let i = 0; i < rawLine.length; i++) {
        const ch = rawLine[i];
        const candidate = current + ch;
        if (current.length > 0 && measure(candidate) > innerMaxWidth) {
          wrappedLines.push(current);
          current = ch;
        } else {
          current = candidate;
        }
      }
      if (current.length > 0) {
        wrappedLines.push(current);
      }
    }

    let maxLineWidth = 0;
    for (const line of wrappedLines) {
      const w = measure(line);
      if (w > maxLineWidth) {
        maxLineWidth = w;
      }
    }

    const exactWidth = Math.max(1, maxLineWidth + paddingLeft + paddingRight);
    const logicalWidth = compactWidth ? exactWidth : Math.ceil(exactWidth);
    const logicalHeight = Math.max(lineHeight, Math.ceil(wrappedLines.length * lineHeight + paddingY * 2));

    return {
      lines: wrappedLines,
      lineHeight,
      logicalWidth,
      logicalHeight,
    };
  }

  private _createPage(): TextAtlasPage | null {
    if (typeof document === 'undefined') {
      return null;
    }

    const canvas = document.createElement('canvas');
    canvas.width = this.pageSize;
    canvas.height = this.pageSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }

    const page: TextAtlasPage = {
      index: this._pages.length,
      canvas,
      ctx,
      size: this.pageSize,
      shelfX: ITEM_GUTTER,
      shelfY: ITEM_GUTTER,
      shelfHeight: 0,
      dirtyRects: [],
      needsFullUpload: true,
    };

    this._pages.push(page);
    return page;
  }

  private _tryPlaceInPage(
    page: TextAtlasPage,
    w: number,
    h: number,
  ): { page: TextAtlasPage; x: number; y: number } | null {
    if (page.shelfX + w + ITEM_GUTTER > page.size) {
      page.shelfX = ITEM_GUTTER;
      page.shelfY += page.shelfHeight + ITEM_GUTTER;
      page.shelfHeight = 0;
    }

    if (page.shelfY + h + ITEM_GUTTER > page.size) {
      return null;
    }

    const x = page.shelfX;
    const y = page.shelfY;
    page.shelfX += w + ITEM_GUTTER;
    if (h > page.shelfHeight) {
      page.shelfHeight = h;
    }

    return { page, x, y };
  }

  private _allocateRect(w: number, h: number): { page: TextAtlasPage; x: number; y: number } | null {
    for (const page of this._pages) {
      const placed = this._tryPlaceInPage(page, w, h);
      if (placed) {
        return placed;
      }
    }

    if (this._pages.length < this.maxPages) {
      const nextPage = this._createPage();
      if (!nextPage) {
        return null;
      }
      return this._tryPlaceInPage(nextPage, w, h);
    }

    // 达到页数上限：按 LRU 淘汰最久未使用的页（复用其空间）
    const lruPageIndex = this._findLruPageIndex();
    this._resetPage(lruPageIndex);
    return this._tryPlaceInPage(this._pages[lruPageIndex], w, h);
  }

  private _findLruPageIndex(): number {
    const lastUsedPerPage = new Array(this._pages.length).fill(-1);
    for (const entry of this._entries.values()) {
      if (entry.lastUsedFrame > lastUsedPerPage[entry.pageIndex]) {
        lastUsedPerPage[entry.pageIndex] = entry.lastUsedFrame;
      }
    }

    let minFrame = Infinity;
    let minIndex = 0;
    for (let i = 0; i < lastUsedPerPage.length; i++) {
      if (lastUsedPerPage[i] < minFrame) {
        minFrame = lastUsedPerPage[i];
        minIndex = i;
      }
    }
    return minIndex;
  }

  private _resetPage(pageIndex: number) {
    for (const [key, entry] of this._entries.entries()) {
      if (entry.pageIndex === pageIndex) {
        this._entries.delete(key);
      }
    }

    const page = this._pages[pageIndex];
    if (!page) {
      return;
    }
    page.ctx.clearRect(0, 0, page.size, page.size);
    page.shelfX = ITEM_GUTTER;
    page.shelfY = ITEM_GUTTER;
    page.shelfHeight = 0;
    page.dirtyRects = [];
    page.needsFullUpload = true;
  }
}
