import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import styled from 'styled-components';
import type { PlayerControllerProps, PlayerControllerRef } from '@labelu/components-react';
import { PlayerController, VIDEO_PLAYBACK_RATE_SPEED } from '@labelu/components-react';
import { i18n } from '@labelu/i18n';

import './video-js.css';
import invalidVideoIcon from './icons/video-error.svg';

const VIDEO_RATE_STORAGE_KEY = 'labelu:video-rate';

function inferVideoMimeType(url?: string): string {
  if (!url) {
    return 'video/mp4';
  }

  const pathname = url.split(/[?#]/)[0].toLowerCase();

  if (pathname.endsWith('.webm')) {
    return 'video/webm';
  }
  if (pathname.endsWith('.ogg') || pathname.endsWith('.ogv')) {
    return 'video/ogg';
  }
  if (pathname.endsWith('.mov')) {
    return 'video/quicktime';
  }
  if (pathname.endsWith('.m3u8')) {
    return 'application/x-mpegURL';
  }
  if (pathname.endsWith('.mpd')) {
    return 'application/dash+xml';
  }

  return 'video/mp4';
}

/** 视频不支持的样式 */
const notSupportedErrorContent = () => {
  const errorImage = document.createElement('img');
  errorImage.src = invalidVideoIcon;

  const description = document.createElement('div');
  description.innerText = i18n.t('videoNotSupported');

  const container = document.createElement('div');
  container.className = 'videojs-error-notSupported';

  container.appendChild(errorImage);
  container.appendChild(description);

  return container;
};

const defaultOptions = {
  playbackRates: VIDEO_PLAYBACK_RATE_SPEED,
  controls: false,
  controlBar: {
    children: ['progressControl'],
  },
};

const videoPlayerClassName = 'video-player';
const cachedRate = localStorage.getItem(VIDEO_RATE_STORAGE_KEY) ?? '1';

const StyledVideoPlayer = styled.div.attrs((props) => ({
  ...props,
  className: videoPlayerClassName,
}))`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;

  .${videoPlayerClassName}__wrap {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    text-align: center;
    height: var(--height);
  }

  .${videoPlayerClassName}__video {
    display: inline-block;
    flex-grow: 1;
    width: 100%;
    vertical-align: middle;
    outline: none;
    user-select: none;
  }
`;

interface IProps {
  src?: string;
  showControllers?: boolean;
  size?: {
    width: number;
    height: number;
  };
  paused?: boolean;
  className?: string;
  onMetaDataLoad?: (videoRef: HTMLVideoElement) => void;
  children?: React.ReactNode;
  onPlaying?: (time: number) => void;
  onStatusChange?: (isPlaying: boolean) => void;
  seek?: PlayerControllerProps['seek'];
  waveformZoom?: PlayerControllerProps['waveformZoom'];
  loop?: PlayerControllerProps['loop'];
  onSplit?: PlayerControllerProps['onSplit'];
  frameStep?: PlayerControllerProps['frameStep'];
  disabled?: boolean;
  wrapperRef: React.ForwardedRef<HTMLDivElement | null>;
}

/**
 * 视频播放器
 * @param props
 * @returns
 */
export const VideoPlayer = memo(
  forwardRef<any, React.PropsWithChildren<IProps>>(
    (
      {
        src,
        paused,
        className,
        showControllers = true,
        children,
        onMetaDataLoad,
        onPlaying,
        onStatusChange,
        waveformZoom,
        seek,
        loop,
        onSplit,
        frameStep,
        disabled,
        wrapperRef: propsWrapperRef,
      },
      ref,
    ) => {
      const playerRef = useRef<any>(null);
      const wrapperRef = useRef<HTMLDivElement>(null);
      const controllerRef = useRef<PlayerControllerRef>(null);
      const [, setPlaying] = useState<boolean>(false);
      const [duration, setDuration] = useState<number>(0);
      const videoRef = useRef<any>(undefined); // 记录slider拖动前是否正在播放
      const [parentHeight, setParentHeight] = useState<number>(0);
      // rate 缓存在浏览器
      const [rate, setRate] = useState(Number(cachedRate));
      const handleRateChange = useCallback((value: number) => {
        localStorage.setItem(VIDEO_RATE_STORAGE_KEY, value.toString());
        setRate(value);
        playerRef.current?.playbackRate(value);
      }, []);

      useLayoutEffect(() => {
        if (!wrapperRef.current) {
          return;
        }

        setParentHeight(wrapperRef.current.clientHeight);
      }, []);

      // 暴露给 ref 的一些方法
      useImperativeHandle(
        ref,
        () => {
          return playerRef.current;
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [playerRef.current],
      );

      useImperativeHandle(
        propsWrapperRef,
        () => {
          return wrapperRef.current as HTMLDivElement;
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [wrapperRef.current],
      );

      const handlePlayerReady = useCallback(() => {
        if (!playerRef.current) {
          return;
        }

        const onPause = () => {
          controllerRef.current?.pause();
        };

        const onPlay = () => {
          controllerRef.current?.play();
        };

        const onTimeSync = () => {
          const time = playerRef.current?.currentTime();
          if (typeof time === 'number' && !Number.isNaN(time)) {
            controllerRef.current?.updateTime(time);
          }
        };

        const onError = () => {
          console.log(playerRef.current?.error());
        };

        playerRef.current.off('pause', onPause);
        playerRef.current.off('play', onPlay);
        playerRef.current.off('seeked', onTimeSync);
        playerRef.current.off('timeupdate', onTimeSync);
        playerRef.current.off('error', onError);
        playerRef.current.on('pause', onPause);
        playerRef.current.on('play', onPlay);
        playerRef.current.on('seeked', onTimeSync);
        playerRef.current.on('timeupdate', onTimeSync);
        playerRef.current.on('error', onError);

        /**
         * 改写错误显示方法
         * sourceLine: https://github.com/videojs/video.js/blob/master/src/js/error-display.js#L10 line:47
         */
        playerRef.current.errorDisplay.content = () => {
          let error;
          if (playerRef.current) {
            error = playerRef.current.error();

            if (error?.code === 4) {
              return notSupportedErrorContent();
            }

            return error ? playerRef.current.localize(error.message) : '';
          }
          return 'Unknown Error';
        };
      }, []);

      /** 实例化videojs */
      useEffect(() => {
        if (!videoRef.current || !document.contains(videoRef.current)) {
          return;
        }
        import('video.js').then((m) => {
          const mimeType = inferVideoMimeType(src);
          if (playerRef.current) {
            playerRef.current.src(
              src
                ? [
                    {
                      src,
                      type: mimeType,
                    },
                  ]
                : [],
            );
          } else {
            playerRef.current = m.default(
              videoRef.current,
              {
                ...defaultOptions,
                sources: src
                  ? [
                      {
                        src,
                        type: mimeType,
                      },
                    ]
                  : [],
              },
              handlePlayerReady,
            );
          }
        });
      }, [src, handlePlayerReady, videoRef, parentHeight]);

      useEffect(() => {
        if (paused) {
          setPlaying(false);
        }
      }, [paused]);

      useEffect(() => {
        const player = playerRef.current;

        return () => {
          if (player) {
            player.dispose();
            playerRef.current = null;
          }
        };
      }, [playerRef]);

      const initProcessPosition = () => {
        const processDom: HTMLDivElement | null = document.querySelector('.video-player-progressWrap');
        if (!processDom) {
          return;
        }
        const { offsetTop, offsetHeight, offsetLeft, offsetWidth } = videoRef.current;
        processDom.style.top = `${offsetTop + offsetHeight - 52}px`;
        processDom.style.left = `${offsetLeft}px`;
        processDom.style.width = `${offsetWidth}px`;
      };

      useEffect(() => {
        window.addEventListener('resize', initProcessPosition);
        return () => {
          window.removeEventListener('resize', initProcessPosition);
        };
      }, []);

      const togglePlaying = useCallback(
        (isPlay: boolean) => {
          if (!playerRef.current) {
            return;
          }

          onStatusChange?.(isPlay);
          playerRef.current.playbackRate(rate);

          if (isPlay) {
            playerRef.current.play();
          } else {
            playerRef.current.pause();
          }

          setPlaying((prev) => (typeof isPlay === 'boolean' ? isPlay : !prev));
        },
        [onStatusChange, rate],
      );

      const handleMetaDataOnLoad = useCallback(() => {
        setDuration(videoRef.current.duration);
        onMetaDataLoad?.(videoRef.current);
      }, [onMetaDataLoad]);

      const getCurrentTime = useCallback(() => {
        return playerRef.current?.currentTime() || 0;
      }, []);

      const handlePlaying = useCallback(
        (time: number) => {
          onPlaying?.(time);
        },
        [onPlaying],
      );

      return (
        // @ts-ignore
        <StyledVideoPlayer className={className} ref={wrapperRef}>
          {/* @ts-ignore */}
          <div className={`${videoPlayerClassName}__wrap`} style={{ '--height': `${parentHeight}px` }}>
            <video
              className={`${videoPlayerClassName}__video video-js vjs-big-play-centered`}
              ref={videoRef}
              onLoadedMetadata={handleMetaDataOnLoad}
            />
            {children}
            {showControllers && (
              <PlayerController
                duration={duration}
                ref={controllerRef}
                type="video"
                disabled={disabled}
                seek={seek}
                waveformZoom={waveformZoom}
                loop={loop}
                onSplit={onSplit}
                frameStep={frameStep}
                rate={rate}
                onRateChange={handleRateChange}
                getCurrentTime={getCurrentTime}
                onPlaying={handlePlaying}
                onChange={togglePlaying}
              />
            )}
          </div>
        </StyledVideoPlayer>
      );
    },
  ),
);
