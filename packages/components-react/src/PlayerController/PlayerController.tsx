import styled from 'styled-components';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from '@labelu/i18n';
import { useHotkeys } from 'react-hotkeys-hook';

import type { PlayerType } from './SpeedController';
import { SpeedController } from './SpeedController';
import { ReactComponent as PauseIcon } from './pause.svg';
import { ReactComponent as PlayIcon } from './play.svg';
import { Tooltip } from '../Tooltip';
import { Kbd } from '../Kbd';
import { getOS, secondsToMinute } from '../utils';

const MOD_KEY = getOS() === 'MacOS' ? '⌘' : 'Ctrl';

const ControllerWrapper = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  padding: 0.75rem 0;
  background-color: #fff;
`;

const MIN_WAVEFORM_ZOOM = 1;
const MAX_WAVEFORM_ZOOM = 8;
const SEEK_INTERVAL_OPTIONS = [0.1, 0.5, 1, 2, 5, 10, 30] as const;
const DEFAULT_SEEK_INTERVAL = 10;

function getSeekIntervalStorageKey(type: PlayerType) {
  return `labelu:${type}-seek-interval`;
}

function readStoredSeekInterval(type: PlayerType): number {
  try {
    const raw = localStorage.getItem(getSeekIntervalStorageKey(type));
    if (raw !== null) {
      const parsed = Number(raw);
      if ((SEEK_INTERVAL_OPTIONS as readonly number[]).includes(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage access errors (e.g. restricted iframe or private browsing)
  }
  return DEFAULT_SEEK_INTERVAL;
}

function writeStoredSeekInterval(type: PlayerType, seconds: number) {
  try {
    localStorage.setItem(getSeekIntervalStorageKey(type), String(seconds));
  } catch {
    // Ignore storage access errors
  }
}

const Zoom = styled.div`
  display: flex;
  margin: 0.25rem 0.75rem 0.25rem auto;

  button {
    min-width: 1.75rem;
    height: 2rem;
    background: #fff;
    border: 1px solid #ddd;
    cursor: pointer;

    &:enabled:hover {
      background: #f0f5ff;
    }

    &:disabled {
      cursor: default;
    }
  }
`;

const ZoomButtonWrap = styled.span`
  display: inline-flex;
`;

const ZoomTooltipContent = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  white-space: nowrap;
`;

const PlayStatus = styled.div`
  margin: 0 0.5rem 0 0.75rem;

  font-size: 24px;
  cursor: pointer;
  display: flex;
`;

const Duration = styled.div`
  margin: 0 0.625rem 0 0.25rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`;

const ActionGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-left: 0.5rem;
`;

const ActionButton = styled.button<{ active?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 1.75rem;
  height: 2rem;
  padding: 0 0.375rem;
  font-size: 12px;
  background: ${({ active }) => (active ? '#eff6ff' : '#fff')};
  color: ${({ active }) => (active ? '#2563eb' : '#334155')};
  border: 1px solid ${({ active }) => (active ? '#3b82f6' : '#ddd')};
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;

  &:enabled:hover {
    background: #f0f5ff;
    border-color: #93c5fd;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`;

const FrameBadge = styled.span`
  display: inline-flex;
  align-items: center;
  height: 2rem;
  padding: 0 0.375rem;
  font-size: 12px;
  color: #475569;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`;

const SeekSelect = styled.select`
  height: 2rem;
  padding: 0 0.25rem;
  font-size: 12px;
  color: #334155;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;

  &:enabled:hover {
    background: #f0f5ff;
    border-color: #93c5fd;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`;

export interface PlayerControllerProps {
  type: PlayerType;
  seek?: { by: (deltaSeconds: number) => void; disabled?: boolean };
  waveformZoom?: { level: number; onChange: (level: number) => void };
  loop?: { active: boolean; disabled?: boolean; onToggle: () => void };
  onSplit?: { disabled?: boolean; onClick: () => void };
  frameStep?: { fps: number; onPrevFrame: () => void; onNextFrame: () => void };
  disabled?: boolean;
  onRateChange?: (rate: number) => void;
  onChange?: (playing: boolean) => void;
  duration?: number;
  rate?: number;
  onPlaying?: (currentTime: number) => void;
  getCurrentTime: () => number;
}

export interface PlayerControllerRef {
  play: () => void;
  pause: () => void;
  updateTime: (time: number) => void;
}

/**
 * 播放器控制器
 */
export const PlayerController = forwardRef<PlayerControllerRef, PlayerControllerProps>(function ForwardRefPlayer(
  {
    type,
    waveformZoom,
    seek,
    loop,
    onSplit,
    frameStep,
    duration = 0,
    onPlaying,
    getCurrentTime,
    onRateChange,
    onChange,
    disabled,
    rate = 1,
  },
  ref,
) {
  const { t } = useTranslation('translation');
  const [playing, togglePlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [remainingTime, setRemainingTime] = useState<number>(duration);
  const frameIdRef = useRef<number | null>(null);

  useEffect(() => {
    setRemainingTime(duration);
  }, [duration]);

  const [seekSeconds, setSeekSeconds] = useState<number>(() => readStoredSeekInterval(type));

  useEffect(() => {
    setSeekSeconds(readStoredSeekInterval(type));
  }, [type]);

  const handleSeekIntervalChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      const nextSeconds = Number(event.currentTarget.value);
      if ((SEEK_INTERVAL_OPTIONS as readonly number[]).includes(nextSeconds)) {
        setSeekSeconds(nextSeconds);
        writeStoredSeekInterval(type, nextSeconds);
      }
      event.currentTarget.blur();
    },
    [type],
  );

  const seekDisabled = Boolean(disabled || seek?.disabled || !duration);
  useHotkeys(
    'ArrowLeft, ArrowRight',
    (event) => {
      if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      seek?.by(event.key === 'ArrowLeft' ? -seekSeconds : seekSeconds);
    },
    { enabled: Boolean(seek) && !seekDisabled, preventDefault: true },
    [seek, seekSeconds, seekDisabled],
  );

  const handlePlayStatusChange = useCallback(() => {
    const nextState = !playing;
    togglePlaying(nextState);

    if (typeof onChange === 'function') {
      onChange(nextState);
    }
  }, [onChange, playing]);

  useEffect(() => {
    // 更新进度
    const updateProgress = () => {
      const currentTimeFromPlayer = getCurrentTime() || 0;

      onPlaying?.(currentTimeFromPlayer);
      setRemainingTime(Math.max(duration - currentTimeFromPlayer, 0));
      setCurrentTime(currentTimeFromPlayer);

      frameIdRef.current = requestAnimationFrame(updateProgress);
    };

    if (playing) {
      if (frameIdRef.current) {
        cancelAnimationFrame(frameIdRef.current);
      }

      frameIdRef.current = requestAnimationFrame(updateProgress);
    } else {
      cancelAnimationFrame(frameIdRef.current!);
    }

    return () => {
      cancelAnimationFrame(frameIdRef.current!);
    };
  }, [duration, getCurrentTime, onPlaying, playing]);

  // 暂停/播放
  useHotkeys(
    'space',
    handlePlayStatusChange,
    {
      preventDefault: true,
      enabled: !disabled,
    },
    [handlePlayStatusChange],
  );

  // 波形缩放快捷键：= / + 放大，- 缩小，0 适应窗口
  const canUseZoomHotkeys = Boolean(waveformZoom) && !disabled && duration > 0;

  useHotkeys(
    'equal, shift+equal, add',
    () => {
      if (waveformZoom && waveformZoom.level < MAX_WAVEFORM_ZOOM) {
        waveformZoom.onChange(Math.min(MAX_WAVEFORM_ZOOM, waveformZoom.level * 2));
      }
    },
    {
      preventDefault: true,
      enabled: canUseZoomHotkeys,
    },
    [waveformZoom, canUseZoomHotkeys],
  );

  useHotkeys(
    'minus, subtract',
    () => {
      if (waveformZoom && waveformZoom.level > MIN_WAVEFORM_ZOOM) {
        waveformZoom.onChange(Math.max(MIN_WAVEFORM_ZOOM, waveformZoom.level / 2));
      }
    },
    {
      preventDefault: true,
      enabled: canUseZoomHotkeys,
    },
    [waveformZoom, canUseZoomHotkeys],
  );

  useHotkeys(
    '0',
    () => {
      if (waveformZoom && waveformZoom.level !== MIN_WAVEFORM_ZOOM) {
        waveformZoom.onChange(MIN_WAVEFORM_ZOOM);
      }
    },
    {
      preventDefault: true,
      enabled: canUseZoomHotkeys,
    },
    [waveformZoom, canUseZoomHotkeys],
  );

  useImperativeHandle(
    ref,
    () => {
      return {
        play: () => {
          togglePlaying(true);
        },
        pause: () => {
          togglePlaying(false);
        },
        updateTime: (time) => {
          const _time = +time;

          if (isNaN(_time)) {
            console.log('time is not a number');

            return;
          }

          setCurrentTime(time);
          setRemainingTime(duration - time);
        },
      };
    },
    [duration],
  );

  const zoomOutLabel = type === 'video' ? t('zoomOutTimeline') : t('zoomOutWaveform');
  const zoomInLabel = type === 'video' ? t('zoomInTimeline') : t('zoomInWaveform');
  const currentFrameNumber = frameStep ? Math.max(0, Math.round(currentTime * frameStep.fps)) : 0;

  return (
    <ControllerWrapper>
      <PlayStatus onClick={disabled ? undefined : handlePlayStatusChange}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </PlayStatus>
      <Duration>
        {secondsToMinute(currentTime)} / -{secondsToMinute(remainingTime)}
      </Duration>
      <SpeedController disabled={disabled} playerType={type} onChange={onRateChange} rate={rate} />
      {seek && (
        <ActionGroup>
          <Tooltip
            placement="top"
            overlay={
              <ZoomTooltipContent>
                {t('backward')} <Kbd dark>←</Kbd>
              </ZoomTooltipContent>
            }
          >
            <ZoomButtonWrap>
              <ActionButton
                type="button"
                aria-label={String(t('backward'))}
                disabled={seekDisabled}
                onClick={() => seek.by(-seekSeconds)}
              >
                ←
              </ActionButton>
            </ZoomButtonWrap>
          </Tooltip>
          <Tooltip placement="top" overlay={<ZoomTooltipContent>{t('seekInterval')}</ZoomTooltipContent>}>
            <ZoomButtonWrap>
              <SeekSelect
                aria-label={String(t('seekInterval'))}
                value={seekSeconds}
                disabled={seekDisabled}
                onChange={handleSeekIntervalChange}
              >
                {SEEK_INTERVAL_OPTIONS.map((seconds) => (
                  <option key={seconds} value={seconds}>
                    {seconds}s
                  </option>
                ))}
              </SeekSelect>
            </ZoomButtonWrap>
          </Tooltip>
          <Tooltip
            placement="top"
            overlay={
              <ZoomTooltipContent>
                {t('forward')} <Kbd dark>→</Kbd>
              </ZoomTooltipContent>
            }
          >
            <ZoomButtonWrap>
              <ActionButton
                type="button"
                aria-label={String(t('forward'))}
                disabled={seekDisabled}
                onClick={() => seek.by(seekSeconds)}
              >
                →
              </ActionButton>
            </ZoomButtonWrap>
          </Tooltip>
        </ActionGroup>
      )}
      {frameStep && (
        <ActionGroup>
          <Tooltip
            placement="top"
            overlay={
              <ZoomTooltipContent>
                {t('prevFrame')} <Kbd dark>,</Kbd>
              </ZoomTooltipContent>
            }
          >
            <ZoomButtonWrap>
              <ActionButton
                type="button"
                aria-label={String(t('prevFrame'))}
                disabled={disabled || !duration}
                onClick={frameStep.onPrevFrame}
              >
                ‹
              </ActionButton>
            </ZoomButtonWrap>
          </Tooltip>
          <FrameBadge>
            {t('frame')} #{currentFrameNumber}
          </FrameBadge>
          <Tooltip
            placement="top"
            overlay={
              <ZoomTooltipContent>
                {t('nextFrame')} <Kbd dark>.</Kbd>
              </ZoomTooltipContent>
            }
          >
            <ZoomButtonWrap>
              <ActionButton
                type="button"
                aria-label={String(t('nextFrame'))}
                disabled={disabled || !duration}
                onClick={frameStep.onNextFrame}
              >
                ›
              </ActionButton>
            </ZoomButtonWrap>
          </Tooltip>
        </ActionGroup>
      )}
      {(loop || onSplit) && (
        <ActionGroup>
          {loop && (
            <Tooltip
              placement="top"
              overlay={
                <ZoomTooltipContent>
                  {t('loopSegment')} <Kbd dark>L</Kbd>
                </ZoomTooltipContent>
              }
            >
              <ZoomButtonWrap>
                <ActionButton
                  type="button"
                  active={loop.active}
                  aria-pressed={loop.active}
                  aria-label={String(t('loopSegment'))}
                  disabled={disabled || loop.disabled}
                  onClick={loop.onToggle}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M17 2l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M3 11V9a4 4 0 0 1 4-4h14" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M7 22l-4-4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M21 13v2a4 4 0 0 1-4 4H3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </ActionButton>
              </ZoomButtonWrap>
            </Tooltip>
          )}
          {onSplit && (
            <Tooltip placement="top" overlay={<ZoomTooltipContent>{t('splitSegment')}</ZoomTooltipContent>}>
              <ZoomButtonWrap>
                <ActionButton
                  type="button"
                  aria-label={String(t('splitSegment'))}
                  disabled={disabled || onSplit.disabled}
                  onClick={onSplit.onClick}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="6" cy="6" r="3" />
                    <circle cx="6" cy="18" r="3" />
                    <line x1="20" y1="4" x2="8.12" y2="15.88" strokeLinecap="round" />
                    <line x1="14.47" y1="14.48" x2="20" y2="20" strokeLinecap="round" />
                    <line x1="8.12" y1="8.12" x2="12" y2="12" strokeLinecap="round" />
                  </svg>
                </ActionButton>
              </ZoomButtonWrap>
            </Tooltip>
          )}
        </ActionGroup>
      )}
      {waveformZoom && (
        <Zoom>
          <Tooltip
            placement="top"
            overlay={
              <ZoomTooltipContent>
                {zoomOutLabel} <Kbd dark>-</Kbd> {t('or')} <Kbd dark>{MOD_KEY}</Kbd> + <Kbd dark>{t('mouseWheel')}</Kbd>
              </ZoomTooltipContent>
            }
          >
            <ZoomButtonWrap>
              <button
                type="button"
                aria-label={String(zoomOutLabel)}
                disabled={disabled || waveformZoom.level <= MIN_WAVEFORM_ZOOM}
                onClick={() => waveformZoom.onChange(Math.max(MIN_WAVEFORM_ZOOM, waveformZoom.level / 2))}
              >
                −
              </button>
            </ZoomButtonWrap>
          </Tooltip>
          <Tooltip
            placement="top"
            overlay={
              <ZoomTooltipContent>
                {t('fitContainer')} <Kbd dark>0</Kbd>
              </ZoomTooltipContent>
            }
          >
            <ZoomButtonWrap>
              <button
                type="button"
                aria-label={String(t('fitContainer'))}
                disabled={disabled || waveformZoom.level <= MIN_WAVEFORM_ZOOM}
                onClick={() => waveformZoom.onChange(MIN_WAVEFORM_ZOOM)}
              >
                {waveformZoom.level}×
              </button>
            </ZoomButtonWrap>
          </Tooltip>
          <Tooltip
            placement="top"
            overlay={
              <ZoomTooltipContent>
                {zoomInLabel} <Kbd dark>+</Kbd> {t('or')} <Kbd dark>{MOD_KEY}</Kbd> + <Kbd dark>{t('mouseWheel')}</Kbd>
              </ZoomTooltipContent>
            }
          >
            <ZoomButtonWrap>
              <button
                type="button"
                aria-label={String(zoomInLabel)}
                disabled={disabled || !duration || waveformZoom.level >= MAX_WAVEFORM_ZOOM}
                onClick={() => waveformZoom.onChange(Math.min(MAX_WAVEFORM_ZOOM, waveformZoom.level * 2))}
              >
                +
              </button>
            </ZoomButtonWrap>
          </Tooltip>
        </Zoom>
      )}
    </ControllerWrapper>
  );
});
