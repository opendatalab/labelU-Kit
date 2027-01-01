import styled from 'styled-components';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from '@labelu/i18n';
import { useHotkeys } from 'react-hotkeys-hook';

import type { PlayerType } from './SpeedController';
import { SpeedController } from './SpeedController';
import { ReactComponent as PauseIcon } from './pause.svg';
import { ReactComponent as PlayIcon } from './play.svg';
import { secondsToMinute } from '../utils';

const ControllerWrapper = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  padding: 0.75rem 0;
  background-color: #fff;
`;

const MIN_WAVEFORM_ZOOM = 1;
const MAX_WAVEFORM_ZOOM = 8;

const Zoom = styled.div`
  display: flex;
  margin: 0.25rem 1rem 0.25rem auto;

  button {
    min-width: 2rem;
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

const PlayStatus = styled.div`
  margin: 0 1rem;

  font-size: 24px;
  cursor: pointer;
  display: flex;
`;

const Duration = styled.div`
  margin: 0 1rem;
`;

export interface PlayerControllerProps {
  type: PlayerType;
  waveformZoom?: { level: number; onChange: (level: number) => void };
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
  { type, waveformZoom, duration = 0, onPlaying, getCurrentTime, onRateChange, onChange, disabled, rate = 1 },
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

  return (
    <ControllerWrapper>
      <PlayStatus onClick={disabled ? undefined : handlePlayStatusChange}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </PlayStatus>
      <Duration>
        {secondsToMinute(currentTime)} / -{secondsToMinute(remainingTime)}
      </Duration>
      <SpeedController disabled={disabled} playerType={type} onChange={onRateChange} rate={rate} />
      {waveformZoom && (
        <Zoom>
          <button
            type="button"
            aria-label={String(t('zoomOutWaveform'))}
            disabled={disabled || waveformZoom.level <= MIN_WAVEFORM_ZOOM}
            onClick={() => waveformZoom.onChange(Math.max(MIN_WAVEFORM_ZOOM, waveformZoom.level / 2))}
          >
            −
          </button>
          <button
            type="button"
            title={String(t('fitContainer'))}
            disabled={disabled || waveformZoom.level <= MIN_WAVEFORM_ZOOM}
            onClick={() => waveformZoom.onChange(MIN_WAVEFORM_ZOOM)}
          >
            {waveformZoom.level}×
          </button>
          <button
            type="button"
            aria-label={String(t('zoomInWaveform'))}
            disabled={disabled || !duration || waveformZoom.level >= MAX_WAVEFORM_ZOOM}
            onClick={() => waveformZoom.onChange(Math.min(MAX_WAVEFORM_ZOOM, waveformZoom.level * 2))}
          >
            +
          </button>
        </Zoom>
      )}
    </ControllerWrapper>
  );
});
