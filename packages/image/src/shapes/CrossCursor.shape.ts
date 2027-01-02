import { DEFAULT_LABEL_COLOR } from '../constant';

export interface CursorStyle {
  /** 线条颜色 */
  stroke?: string;

  /** 线条宽度（逻辑 CSS 像素） */
  strokeWidth?: number;

  fill?: string;
}

export interface CursorParams {
  /** 起始点x坐标 */
  x: number;

  /** 起始点y坐标 */
  y: number;

  /** 线条样式 */
  style?: CursorStyle;
}

function getDpr() {
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}

export class Cursor {
  private _style: Required<CursorStyle> = {
    stroke: DEFAULT_LABEL_COLOR,
    strokeWidth: 1,
    fill: '#fff',
  };

  public coordinate: { x: number; y: number } = {
    x: 0,
    y: 0,
  };

  constructor(params: CursorParams) {
    this.coordinate = {
      x: params.x,
      y: params.y,
    };

    if (params.style) {
      this._style = {
        ...this.style,
        ...params.style,
      } as Required<CursorStyle>;
    }
  }

  public setStyle(style: CursorStyle) {
    this._style = {
      ...this._style,
      ...style,
    };
  }

  public get style() {
    return this._style;
  }

  public updateCoordinate(x: number, y: number) {
    this.coordinate = {
      x,
      y,
    };
  }

  public render(_ctx: CanvasRenderingContext2D | null) {
    // eslint-disable-next-line no-console
    console.log('not implemented');
  }
}

export class CrossCursor extends Cursor {
  public render(ctx: CanvasRenderingContext2D | null) {
    if (!ctx) {
      throw Error('No context specific!');
    }

    const finalX = this.coordinate.x;
    const finalY = this.coordinate.y;

    if (!finalX && !finalY) {
      return;
    }

    const { stroke, strokeWidth, fill } = this.style;
    const dpr = getDpr();
    const canvas = ctx.canvas;
    const logicalWidth = canvas.width / dpr;
    const logicalHeight = canvas.height / dpr;
    const halfW = strokeWidth * 0.5;
    const snapEdge = (v: number) => Math.round(v * dpr) / dpr;
    const vx0 = snapEdge(finalX - halfW);
    const vx1 = Math.max(vx0 + 1 / dpr, snapEdge(finalX + halfW));
    const hy0 = snapEdge(finalY - halfW);
    const hy1 = Math.max(hy0 + 1 / dpr, snapEdge(finalY + halfW));

    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = stroke;
    // 对齐物理像素网格绘制十字细线，避免 HiDPI 下重复乘 dpr 或亚像素模糊发粗
    ctx.fillRect(vx0, 0, vx1 - vx0, logicalHeight);
    ctx.fillRect(0, hy0, logicalWidth, hy1 - hy0);

    // 中心点白色
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc((vx0 + vx1) * 0.5, (hy0 + hy1) * 0.5, Math.max(1, strokeWidth), 0, 2 * Math.PI, false);
    ctx.fill();
    ctx.restore();
  }
}
