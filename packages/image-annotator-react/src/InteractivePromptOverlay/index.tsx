import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from '@labelu/i18n';
import type { Annotator, ToolName } from '@labelu/image';
import { EInternalEvent } from '@labelu/image';
import type { ILabel } from '@labelu/interface';

export interface InteractivePromptPoint {
  x: number;
  y: number;
  label: 0 | 1;
}

export interface InteractivePromptBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface InteractivePromptRequest {
  points: InteractivePromptPoint[];
  box?: InteractivePromptBox;
  imageMeta: {
    url: string;
    width: number;
    height: number;
    rotate: number;
  };
  activeLabel?: ILabel;
  activeTool?: ToolName;
}

export interface InteractivePromptCandidate {
  tool: 'polygon' | 'rect';
  label?: string;
  score?: number;
  points?: { x: number; y: number }[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  attributes?: Record<string, string | string[]>;
}

export type InteractivePromptHandler = (request: InteractivePromptRequest) => Promise<InteractivePromptCandidate[]>;

interface InteractivePromptOverlayProps {
  engine: Annotator | null;
  active: boolean;
  sampleUrl?: string;
  activeLabel?: ILabel;
  activeTool?: ToolName;
  onInteractivePrompt: InteractivePromptHandler;
  onAccept: (candidates: InteractivePromptCandidate[]) => void;
  onExit: () => void;
}

const OverlayRoot = styled.div`
  position: absolute;
  inset: 0 0 36px 0;
  z-index: 20;
  cursor: crosshair;
  user-select: none;
  overflow: hidden;
`;

const OverlaySvg = styled.svg`
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
`;

const HudBar = styled.div`
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 25;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.86);
  color: #f8fafc;
  font-size: 12px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
  backdrop-filter: blur(6px);
  white-space: nowrap;
  cursor: default;
`;

const HudBadge = styled.span`
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(59, 130, 246, 0.25);
  color: #93c5fd;
  font-weight: 600;
`;

const HudMeta = styled.span`
  color: #cbd5e1;
`;

const HudButton = styled.button<{ primary?: boolean }>`
  border: 1px solid ${({ primary }) => (primary ? '#2563eb' : 'rgba(148, 163, 184, 0.45)')};
  background: ${({ primary }) => (primary ? '#2563eb' : 'rgba(255, 255, 255, 0.08)')};
  color: #fff;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  cursor: pointer;
  transition: opacity 0.15s ease;

  &:hover:not(:disabled) {
    opacity: 0.9;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`;

export function InteractivePromptOverlay({
  engine,
  active,
  sampleUrl,
  activeLabel,
  activeTool,
  onInteractivePrompt,
  onAccept,
  onExit,
}: InteractivePromptOverlayProps) {
  const { t } = useTranslation();
  const overlayRef = useRef<HTMLDivElement>(null);
  const [points, setPoints] = useState<InteractivePromptPoint[]>([]);
  const [box, setBox] = useState<InteractivePromptBox | undefined>(undefined);
  const [dragBox, setDragBox] = useState<InteractivePromptBox | undefined>(undefined);
  const [candidates, setCandidates] = useState<InteractivePromptCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [, setViewportTick] = useState(0);

  const dragStartRef = useRef<{ canvasX: number; canvasY: number; imgX: number; imgY: number } | null>(null);
  const requestSeqRef = useRef(0);

  // Keep SVG coordinates locked to image during zoom / pan / image load
  useEffect(() => {
    if (!engine || !active) {
      return;
    }

    const bump = () => setViewportTick((tick) => tick + 1);
    engine.on(EInternalEvent.AxisChange, bump);
    engine.on(EInternalEvent.Zoom, bump);
    engine.on('backgroundImageLoaded', bump);

    return () => {
      engine.off(EInternalEvent.AxisChange, bump);
      engine.off(EInternalEvent.Zoom, bump);
      engine.off('backgroundImageLoaded', bump);
    };
  }, [engine, active]);

  const clearPromptState = useCallback(() => {
    requestSeqRef.current += 1;
    setPoints([]);
    setBox(undefined);
    setDragBox(undefined);
    setCandidates([]);
    setLoading(false);
    setErrorMsg(null);
  }, []);

  // Reset prompts when sample changes or mode exits
  useEffect(() => {
    clearPromptState();
  }, [sampleUrl, active, clearPromptState]);

  const runPrompt = useCallback(
    async (nextPoints: InteractivePromptPoint[], nextBox?: InteractivePromptBox) => {
      if (!engine || (nextPoints.length === 0 && !nextBox)) {
        return;
      }

      const seq = ++requestSeqRef.current;
      setLoading(true);
      setErrorMsg(null);

      try {
        const meta = engine.getImageMeta();
        const result = await onInteractivePrompt({
          points: nextPoints,
          box: nextBox,
          imageMeta: {
            url: sampleUrl ?? '',
            width: meta.width,
            height: meta.height,
            rotate: meta.rotate,
          },
          activeLabel,
          activeTool,
        });

        if (seq !== requestSeqRef.current) {
          return;
        }

        const list = Array.isArray(result) ? result : [];
        setCandidates(list);
        if (list.length === 0) {
          setErrorMsg(String(t('smartSelectNoResult')));
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) {
          return;
        }
        setCandidates([]);
        setErrorMsg(err?.message || String(t('smartSelectNoResult')));
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [engine, onInteractivePrompt, sampleUrl, activeLabel, activeTool, t],
  );

  const getLocalCoords = useCallback(
    (e: React.MouseEvent) => {
      const rect = overlayRef.current?.getBoundingClientRect();
      const canvasX = rect ? e.clientX - rect.left : e.nativeEvent.offsetX;
      const canvasY = rect ? e.clientY - rect.top : e.nativeEvent.offsetY;
      const imgPt = engine ? engine.canvasToImagePoint({ x: canvasX, y: canvasY }) : { x: canvasX, y: canvasY };
      return { canvasX, canvasY, imgX: imgPt.x, imgY: imgPt.y };
    },
    [engine],
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button === 2) {
        // Right-click adds negative prompt point
        e.preventDefault();
        e.stopPropagation();
        const { imgX, imgY } = getLocalCoords(e);
        const nextPoints: InteractivePromptPoint[] = [...points, { x: imgX, y: imgY, label: 0 }];
        setPoints(nextPoints);
        runPrompt(nextPoints, box);
        return;
      }

      if (e.button !== 0) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      if (e.altKey) {
        const { imgX, imgY } = getLocalCoords(e);
        const nextPoints: InteractivePromptPoint[] = [...points, { x: imgX, y: imgY, label: 0 }];
        setPoints(nextPoints);
        runPrompt(nextPoints, box);
        return;
      }

      dragStartRef.current = getLocalCoords(e);
    },
    [box, getLocalCoords, points, runPrompt],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!dragStartRef.current) {
        return;
      }

      const current = getLocalCoords(e);
      const dx = current.canvasX - dragStartRef.current.canvasX;
      const dy = current.canvasY - dragStartRef.current.canvasY;
      if (Math.hypot(dx, dy) >= 5) {
        setDragBox({
          x1: Math.min(dragStartRef.current.imgX, current.imgX),
          y1: Math.min(dragStartRef.current.imgY, current.imgY),
          x2: Math.max(dragStartRef.current.imgX, current.imgX),
          y2: Math.max(dragStartRef.current.imgY, current.imgY),
        });
      }
    },
    [getLocalCoords],
  );

  const handleMouseUp = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!dragStartRef.current) {
        return;
      }

      const start = dragStartRef.current;
      dragStartRef.current = null;
      const end = getLocalCoords(e);
      const dist = Math.hypot(end.canvasX - start.canvasX, end.canvasY - start.canvasY);

      if (dist >= 5) {
        const nextBox: InteractivePromptBox = {
          x1: Math.min(start.imgX, end.imgX),
          y1: Math.min(start.imgY, end.imgY),
          x2: Math.max(start.imgX, end.imgX),
          y2: Math.max(start.imgY, end.imgY),
        };
        setDragBox(undefined);
        setBox(nextBox);
        runPrompt(points, nextBox);
      } else {
        setDragBox(undefined);
        const nextPoints: InteractivePromptPoint[] = [...points, { x: end.imgX, y: end.imgY, label: 1 }];
        setPoints(nextPoints);
        runPrompt(nextPoints, box);
      }
    },
    [box, getLocalCoords, points, runPrompt],
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (!engine || e.deltaY === 0) {
        return;
      }
      e.preventDefault();
      if (e.deltaY < 0) {
        engine.zoomIn();
      } else {
        engine.zoomOut();
      }
    },
    [engine],
  );

  const handleAccept = useCallback(() => {
    if (candidates.length === 0 || loading) {
      return;
    }

    onAccept(candidates);
    clearPromptState();
  }, [candidates, clearPromptState, loading, onAccept]);

  const handleCancelOrClear = useCallback(() => {
    if (points.length > 0 || box || candidates.length > 0) {
      clearPromptState();
    } else {
      onExit();
    }
  }, [box, candidates.length, clearPromptState, onExit, points.length]);

  useHotkeys(
    'enter',
    handleAccept,
    {
      enabled: active && candidates.length > 0 && !loading,
      preventDefault: true,
    },
    [active, candidates.length, loading, handleAccept],
  );

  useHotkeys(
    'escape',
    handleCancelOrClear,
    {
      enabled: active,
      preventDefault: true,
    },
    [active, handleCancelOrClear],
  );

  const strokeColor = activeLabel?.color || '#2563eb';

  const renderedBox = dragBox || box;
  const topScore = useMemo(() => {
    const scores = candidates.map((c) => c.score).filter((s): s is number => typeof s === 'number');
    if (scores.length === 0) {
      return null;
    }
    return Math.round(Math.max(...scores) * 100);
  }, [candidates]);

  if (!active || !engine) {
    return null;
  }

  return (
    <OverlayRoot
      ref={overlayRef}
      data-testid="interactive-prompt-overlay"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onWheel={handleWheel}
      onContextMenu={(e: React.MouseEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <HudBar
        onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
        onMouseUp={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
      >
        <HudBadge>{t('smartSelect')}</HudBadge>
        {loading ? (
          <HudMeta>{t('smartSelectLoading')}</HudMeta>
        ) : errorMsg ? (
          <HudMeta style={{ color: '#fca5a5' }}>{errorMsg}</HudMeta>
        ) : points.length === 0 && !box ? (
          <HudMeta>{t('smartSelectEmpty')}</HudMeta>
        ) : (
          <HudMeta>
            {points.length > 0 ? `${points.length} ${t('smartSelectPoints')}` : ''}
            {points.length > 0 && box ? ' · ' : ''}
            {box ? 'Box' : ''}
            {topScore !== null ? ` · ${t('smartSelectConfidence')} ${topScore}%` : ''}
          </HudMeta>
        )}
        <HudButton primary type="button" disabled={candidates.length === 0 || loading} onClick={handleAccept}>
          {t('smartSelectAccept')} (Enter)
        </HudButton>
        <HudButton type="button" onClick={handleCancelOrClear}>
          {t('smartSelectClear')} (Esc)
        </HudButton>
      </HudBar>

      <OverlaySvg>
        {/* Prompt box */}
        {renderedBox &&
          (() => {
            const tl = engine.imageToCanvasPoint({ x: renderedBox.x1, y: renderedBox.y1 });
            const br = engine.imageToCanvasPoint({ x: renderedBox.x2, y: renderedBox.y2 });
            return (
              <rect
                x={Math.min(tl.x, br.x)}
                y={Math.min(tl.y, br.y)}
                width={Math.abs(br.x - tl.x)}
                height={Math.abs(br.y - tl.y)}
                fill="rgba(37, 99, 235, 0.12)"
                stroke="#3b82f6"
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            );
          })()}

        {/* Candidate ghost previews */}
        {candidates.map((cand, index) => {
          if (cand.tool === 'polygon' && Array.isArray(cand.points) && cand.points.length >= 3) {
            const canvasPts = cand.points.map((pt) => engine.imageToCanvasPoint(pt));
            const pointsAttr = canvasPts.map((pt) => `${pt.x},${pt.y}`).join(' ');
            const anchor = canvasPts[0];
            return (
              <g key={`cand-poly-${index}`}>
                <polygon
                  points={pointsAttr}
                  fill={strokeColor}
                  fillOpacity={0.24}
                  stroke={strokeColor}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                />
                {typeof cand.score === 'number' && anchor && (
                  <g transform={`translate(${anchor.x}, ${Math.max(18, anchor.y - 8)})`}>
                    <rect x={0} y={-14} width={46} height={18} rx={4} fill="rgba(15,23,42,0.82)" />
                    <text x={23} y={-1} fill="#fff" fontSize={11} textAnchor="middle" fontWeight={600}>
                      {Math.round(cand.score * 100)}%
                    </text>
                  </g>
                )}
              </g>
            );
          }

          if (
            cand.tool === 'rect' &&
            typeof cand.x === 'number' &&
            typeof cand.y === 'number' &&
            typeof cand.width === 'number' &&
            typeof cand.height === 'number'
          ) {
            const tl = engine.imageToCanvasPoint({ x: cand.x, y: cand.y });
            const br = engine.imageToCanvasPoint({ x: cand.x + cand.width, y: cand.y + cand.height });
            const rx = Math.min(tl.x, br.x);
            const ry = Math.min(tl.y, br.y);
            const rw = Math.abs(br.x - tl.x);
            const rh = Math.abs(br.y - tl.y);
            return (
              <g key={`cand-rect-${index}`}>
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={strokeColor}
                  fillOpacity={0.2}
                  stroke={strokeColor}
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                />
                {typeof cand.score === 'number' && (
                  <g transform={`translate(${rx}, ${Math.max(18, ry - 6)})`}>
                    <rect x={0} y={-14} width={46} height={18} rx={4} fill="rgba(15,23,42,0.82)" />
                    <text x={23} y={-1} fill="#fff" fontSize={11} textAnchor="middle" fontWeight={600}>
                      {Math.round(cand.score * 100)}%
                    </text>
                  </g>
                )}
              </g>
            );
          }

          return null;
        })}

        {/* Prompt points (+ green / - red) */}
        {points.map((pt, index) => {
          const canvasPt = engine.imageToCanvasPoint(pt);
          const isPositive = pt.label === 1;
          return (
            <g key={`prompt-pt-${index}`} transform={`translate(${canvasPt.x}, ${canvasPt.y})`}>
              <circle r={7} fill={isPositive ? '#16a34a' : '#dc2626'} stroke="#ffffff" strokeWidth={2} />
              <text x={0} y={4} fill="#ffffff" fontSize={12} fontWeight={700} textAnchor="middle">
                {isPositive ? '+' : '−'}
              </text>
            </g>
          );
        })}
      </OverlaySvg>
    </OverlayRoot>
  );
}
