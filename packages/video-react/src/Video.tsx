import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import styled from 'styled-components';
import type {
  VideoAnnotationType,
  Attribute,
  VideoSegmentName,
  VideoFrameName,
  EnumerableAttribute,
  VideoAnnotationInUI,
} from '@labelu/interface';
import type { MediaAnnotatorProps, MediaAnnotatorRef } from '@labelu/components-react';
import { MediaAnnotator, MediaAnnotationContext, AttributeOverlay, parseTime } from '@labelu/components-react';

import { VideoPlayer } from './VideoPlayer';

const Timeline = styled.div`
  overflow-x: auto;
  width: 100%;
`;

function updateTimelineCenter(timeline: HTMLDivElement) {
  timeline.style.setProperty('--timeline-center', `${timeline.scrollLeft + timeline.clientWidth / 2}px`);
}

export interface VideoProps {
  src: string;
  annotations: VideoAnnotationInUI[];
  selectedAnnotation?: VideoAnnotationInUI;
  toolConfig?: {
    segment?: Attribute[];
    frame?: Attribute[];
  };
  editingType?: VideoAnnotationType;
  editingLabel?: string;
  annotatorRef?: React.RefObject<MediaAnnotatorRef>;
  disabled?: boolean;
  showOrder?: boolean;
  /** Video frame rate for frame-accurate stepping (defaults to 30). */
  fps?: number;
  playerRef?: React.RefObject<any>;
  onChange?: (annotations: VideoAnnotationInUI) => void;
  onAdd?: (annotations: VideoAnnotationInUI) => void;
  onAnnotationSelect?: (annotation: VideoAnnotationInUI, e: React.MouseEvent) => void;
  onAnnotateEnd?: (annotation: VideoAnnotationInUI, e?: MouseEvent) => void;
  onSplitSegment?: (annotation: VideoAnnotationInUI, splitTime: number) => void;
  requestEdit?: MediaAnnotatorProps['requestEdit'];
  className?: string;
}

const VideoAnnotator = forwardRef<HTMLDivElement | null, VideoProps>(function ForwardRefVideo(
  {
    src,
    annotations,
    toolConfig,
    editingType,
    playerRef: propsPlayerRef,
    annotatorRef: propsAnnotatorRef,
    editingLabel,
    onChange,
    onAnnotationSelect,
    selectedAnnotation: propsSelectedAnnotation,
    onAnnotateEnd,
    onAdd,
    onSplitSegment,
    requestEdit,
    showOrder = true,
    fps = 30,
    disabled,
    className,
  },
  ref,
) {
  const safeFps = fps > 0 ? fps : 30;
  const [duration, setDuration] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [looping, setLooping] = useState(false);
  const [selectedAnnotation, setSelectedAnnotation] = useState<VideoAnnotationInUI | undefined>(
    propsSelectedAnnotation,
  );
  const timelineRef = useRef<HTMLDivElement>(null);
  const editTypeRef = useRef<VideoAnnotationType | undefined>(editingType);
  const playerRef = useRef<any>(null);
  const annotatorRef = useRef<MediaAnnotatorRef | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const [playingAnnotationIds, setPlayingAnnotationIds] = useState<string[]>([]);

  useEffect(() => {
    if (editTypeRef.current !== editingType) {
      editTypeRef.current = editingType;
      setSelectedAnnotation(undefined);
    }
  }, [editingType]);

  useEffect(() => {
    setSelectedAnnotation(propsSelectedAnnotation);
  }, [propsSelectedAnnotation]);

  useEffect(() => {
    if (!selectedAnnotation || selectedAnnotation.type !== 'segment') {
      setLooping(false);
    }
  }, [selectedAnnotation]);

  useLayoutEffect(() => {
    setZoom(1);
    setDuration(0);
    setLooping(false);
  }, [src]);

  useEffect(() => {
    if (playerRef.current) {
      playerRef.current.pause();
    }
  }, [src]);

  useImperativeHandle(
    propsPlayerRef,
    () => {
      return playerRef.current;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [duration],
  );

  const scrollTimelineToTime = useCallback(
    (time: number) => {
      const timeline = timelineRef.current;
      if (!timeline || !duration || zoom <= 1) {
        return;
      }

      const clampedTime = Math.max(0, Math.min(duration, time));
      const cursor = (clampedTime / duration) * timeline.clientWidth * zoom;
      if (cursor < timeline.scrollLeft || cursor > timeline.scrollLeft + timeline.clientWidth) {
        timeline.scrollLeft = cursor - timeline.clientWidth / 2;
        updateTimelineCenter(timeline);
      }
    },
    [duration, zoom],
  );

  useLayoutEffect(() => {
    const timeline = timelineRef.current;
    const player = playerRef.current;
    if (!timeline) {
      return;
    }
    if (!player || !duration) {
      timeline.style.removeProperty('--timeline-center');
      return;
    }

    const getTime = () => (typeof player.currentTime === 'function' ? player.currentTime() || 0 : 0);
    let prevCursor = (getTime() / duration) * timeline.clientWidth * zoom;
    let lastScrollLeft = timeline.scrollLeft;

    const center = () => {
      const time = getTime();
      prevCursor = (time / duration) * timeline.clientWidth * zoom;
      timeline.scrollLeft = prevCursor - timeline.clientWidth / 2;
      lastScrollLeft = timeline.scrollLeft;
      updateTimelineCenter(timeline);
    };

    center();

    let lastWidth = timeline.clientWidth;
    const observer = new ResizeObserver(() => {
      if (timeline.clientWidth === lastWidth) {
        return;
      }
      lastWidth = timeline.clientWidth;
      center();
    });
    observer.observe(timeline);

    const onTimeUpdate = () => {
      const time = getTime();
      const cursor = (time / duration) * timeline.clientWidth * zoom;
      const viewStart = timeline.scrollLeft;
      const viewEnd = viewStart + timeline.clientWidth;

      if (viewStart !== lastScrollLeft) {
        lastScrollLeft = viewStart;
        prevCursor = cursor;
        return;
      }

      const wasVisible = prevCursor >= viewStart && prevCursor <= viewEnd;
      const isVisible = cursor >= viewStart && cursor <= viewEnd;
      prevCursor = cursor;

      if (zoom > 1 && isPlayingRef.current && wasVisible && !isVisible) {
        timeline.scrollLeft = cursor - timeline.clientWidth / 2;
        lastScrollLeft = timeline.scrollLeft;
        updateTimelineCenter(timeline);
      }
    };

    player.on?.('timeupdate', onTimeUpdate);

    return () => {
      observer.disconnect();
      player.off?.('timeupdate', onTimeUpdate);
    };
  }, [zoom, duration]);

  useEffect(() => {
    const timeline = timelineRef.current;
    if (!timeline) {
      return;
    }

    let lastWheelZoomAt = 0;
    const handleWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.deltaY === 0) {
        return;
      }

      e.preventDefault();
      if (!duration) {
        return;
      }

      const now = Date.now();
      if (now - lastWheelZoomAt < 180) {
        return;
      }
      lastWheelZoomAt = now;

      setZoom((prev) => (e.deltaY < 0 ? Math.min(8, prev * 2) : Math.max(1, prev / 2)));
    };

    timeline.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      timeline.removeEventListener('wheel', handleWheel);
    };
  }, [duration]);

  const finishAnnotation = useCallback(
    (_annotation: VideoAnnotationInUI, e?: MouseEvent) => {
      onAdd?.(_annotation);
      onAnnotateEnd?.(_annotation, e);
      setSelectedAnnotation(_annotation);
      annotatorRef.current?.scrollToAnnotation(_annotation);
    },
    [onAdd, onAnnotateEnd],
  );

  const handlePlayStatusChange = useCallback((isPlaying: boolean) => {
    isPlayingRef.current = isPlaying;
  }, []);

  const setCurrentAnnotationIds = useCallback(
    (time: number) => {
      if (!playerRef.current) {
        return;
      }

      const playingIds = annotations
        .filter((item) => {
          if (item.type === 'frame') {
            // 播放时播放器的时间不一定跟标注的时间一致，取一位小数再比较
            return parseTime(item.time) === parseTime(time);
          }

          return item.start <= time && item.end >= time;
        })
        .map((item) => item.id);

      setPlayingAnnotationIds((pre) => {
        if (pre.join(',') === playingIds.join(',')) {
          return pre;
        }

        return playingIds;
      });
    },
    [annotations],
  );

  const handlePlaying = useCallback(
    (time: number) => {
      if (looping && selectedAnnotation?.type === 'segment' && playerRef.current) {
        if (time >= selectedAnnotation.end || time < selectedAnnotation.start - 0.05) {
          playerRef.current.currentTime(selectedAnnotation.start);
          annotatorRef.current?.playing(selectedAnnotation.start);
          setCurrentAnnotationIds(selectedAnnotation.start);
          return;
        }
      }

      annotatorRef.current?.playing(time);
      setCurrentAnnotationIds(time);
    },
    [looping, selectedAnnotation, setCurrentAnnotationIds],
  );

  const handleAnnotationSelect = useCallback(
    (_annotation: VideoAnnotationInUI, e: React.MouseEvent) => {
      const targetTime = _annotation.type === 'segment' ? _annotation.start : _annotation.time;
      setSelectedAnnotation(_annotation);
      setCurrentAnnotationIds(targetTime);
      onAnnotationSelect?.(_annotation, e);

      if (playerRef.current) {
        playerRef.current.currentTime(targetTime);
      }

      scrollTimelineToTime(targetTime);

      if (annotatorRef.current) {
        annotatorRef.current?.scrollToAnnotation(_annotation);
        annotatorRef.current?.updateTime(targetTime);
      }
    },
    [onAnnotationSelect, scrollTimelineToTime, setCurrentAnnotationIds],
  );

  const handleAnnotationChange = useCallback(
    (_annotation: VideoAnnotationInUI) => {
      onChange?.(_annotation);
      annotatorRef.current?.scrollToAnnotation(_annotation);
    },
    [onChange],
  );

  const updateCurrentTime = useCallback(
    (time: number) => {
      const clamped = duration > 0 ? Math.max(0, Math.min(duration, time)) : Math.max(0, time);
      playerRef.current?.currentTime(clamped);
      annotatorRef.current?.updateTime(clamped);
      setCurrentAnnotationIds(clamped);
    },
    [duration, setCurrentAnnotationIds],
  );

  const seekBy = useCallback(
    (deltaSeconds: number, pauseFirst = false) => {
      const player = playerRef.current;
      if (!player) {
        return;
      }

      if (pauseFirst && typeof player.pause === 'function') {
        player.pause();
      }

      const maxDuration = duration || (typeof player.duration === 'function' ? player.duration() : 0) || 0;
      const current = typeof player.currentTime === 'function' ? player.currentTime() || 0 : 0;
      const nextTime = Math.max(0, Math.min(maxDuration, current + deltaSeconds));
      player.currentTime(nextTime);
      annotatorRef.current?.updateTime(nextTime);
      setCurrentAnnotationIds(nextTime);
      scrollTimelineToTime(nextTime);
    },
    [duration, scrollTimelineToTime, setCurrentAnnotationIds],
  );

  const stepFrame = useCallback(
    (deltaFrames: 1 | -1) => {
      seekBy(deltaFrames / safeFps, true);
    },
    [safeFps, seekBy],
  );

  // ================== 快捷键 ==================
  // 快进10s
  useHotkeys(
    'ArrowRight',
    (e) => {
      if (e.shiftKey) {
        return;
      }
      seekBy(10);
    },
    {
      enabled: !disabled,
      preventDefault: true,
    },
    [seekBy],
  );

  // 后退10s
  useHotkeys(
    'ArrowLeft',
    (e) => {
      if (e.shiftKey) {
        return;
      }
      seekBy(-10);
    },
    {
      enabled: !disabled,
      preventDefault: true,
    },
    [seekBy],
  );

  // 逐帧前进 (. / Shift+Right)
  useHotkeys(
    'period, shift+ArrowRight',
    () => {
      stepFrame(1);
    },
    {
      enabled: !disabled,
      preventDefault: true,
    },
    [stepFrame],
  );

  // 逐帧后退 (, / Shift+Left)
  useHotkeys(
    'comma, shift+ArrowLeft',
    () => {
      stepFrame(-1);
    },
    {
      enabled: !disabled,
      preventDefault: true,
    },
    [stepFrame],
  );

  const handleToggleLoop = useCallback(() => {
    if (!selectedAnnotation || selectedAnnotation.type !== 'segment') {
      return;
    }

    setLooping((prev) => {
      const next = !prev;
      if (next && playerRef.current) {
        const now = playerRef.current.currentTime?.() || 0;
        if (now < selectedAnnotation.start || now >= selectedAnnotation.end) {
          playerRef.current.currentTime(selectedAnnotation.start);
        }
      }
      return next;
    });
  }, [selectedAnnotation]);

  // 循环播放选中片段
  useHotkeys(
    'l',
    handleToggleLoop,
    {
      enabled: !disabled && selectedAnnotation?.type === 'segment',
      preventDefault: true,
    },
    [handleToggleLoop, disabled, selectedAnnotation],
  );

  const handleSplitSegment = useCallback(() => {
    if (!onSplitSegment || !selectedAnnotation || selectedAnnotation.type !== 'segment') {
      return;
    }

    const splitTime = playerRef.current?.currentTime?.() || 0;
    if (splitTime > selectedAnnotation.start + 0.02 && splitTime < selectedAnnotation.end - 0.02) {
      onSplitSegment(selectedAnnotation, splitTime);
    }
  }, [onSplitSegment, selectedAnnotation]);

  const attributeConfigMapping = useMemo(() => {
    const mapping: Record<VideoSegmentName | VideoFrameName, Record<string, Attribute>> = {
      segment: {},
      frame: {},
    };

    if (!toolConfig) {
      return mapping;
    }

    Object.keys(toolConfig).forEach((key) => {
      const _key = key as VideoSegmentName | VideoFrameName;
      const _attributes: Attribute[] = toolConfig?.[_key] ?? [];
      const _mapping: Record<
        string,
        Attribute & {
          attributesMapping?: Record<string, Attribute>;
        }
      > = {};

      _attributes.forEach((_item) => {
        _mapping[_item.value] = { ..._item };

        const _innerMapping: Record<string, any> = {};

        _item.attributes?.forEach((item) => {
          const newItem = {
            ...item,
            optionMapping: {},
          };

          const attributeWithOptions = item as EnumerableAttribute;

          if (item.type !== 'string') {
            newItem.optionMapping =
              attributeWithOptions.options?.reduce((acc1, cur2) => {
                acc1[cur2.value] = cur2;
                return acc1;
              }, {} as Record<string, any>) ?? {};
          }

          _innerMapping[item.value] = newItem;
        });
        // @ts-ignore
        _mapping[_item.value].attributesMapping = _innerMapping;
      });

      mapping[_key] = _mapping;
    });

    return mapping;
  }, [toolConfig]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useImperativeHandle(propsAnnotatorRef, () => annotatorRef.current!, [annotatorRef, duration]);

  // 选中时间点后，更新在时间区间内的标注
  useEffect(() => {
    if (!playerRef.current) {
      return;
    }

    const onTimeUpdate = () => {
      setCurrentAnnotationIds(playerRef.current?.currentTime());
    };

    playerRef.current.off('timeupdate', onTimeUpdate);
    playerRef.current.on('timeupdate', onTimeUpdate);

    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      playerRef.current?.off('timeupdate', onTimeUpdate);
    };
  }, [duration, setCurrentAnnotationIds]);

  const contextValue = useMemo(() => {
    return {
      duration,
      playerRef,
      onChange,
      annotations,
      selectedAnnotation,
      selectAnnotation: handleAnnotationSelect,
      onAnnotationChange: handleAnnotationChange,
      attributeConfigMapping,
      requestEdit,
      disabled,
      playingAnnotationIds,
      showOrder,
      setCurrentTime: updateCurrentTime,
      getCurrentTime: () => playerRef.current?.currentTime?.() || 0,
    };
  }, [
    duration,
    handleAnnotationChange,
    handleAnnotationSelect,
    onChange,
    showOrder,
    requestEdit,
    disabled,
    annotations,
    selectedAnnotation,
    attributeConfigMapping,
    playingAnnotationIds,
    updateCurrentTime,
  ]);

  return (
    <MediaAnnotationContext.Provider value={contextValue}>
      <VideoPlayer
        src={src}
        className={className}
        ref={playerRef}
        wrapperRef={ref}
        disabled={disabled}
        waveformZoom={{ level: zoom, onChange: setZoom }}
        loop={{
          active: looping,
          disabled: selectedAnnotation?.type !== 'segment',
          onToggle: handleToggleLoop,
        }}
        onSplit={
          onSplitSegment
            ? {
                disabled: selectedAnnotation?.type !== 'segment',
                onClick: handleSplitSegment,
              }
            : undefined
        }
        frameStep={{
          fps: safeFps,
          onPrevFrame: () => stepFrame(-1),
          onNextFrame: () => stepFrame(1),
        }}
        onStatusChange={handlePlayStatusChange}
        onMetaDataLoad={(videoElement) => setDuration(videoElement.duration)}
        onPlaying={handlePlaying}
      >
        <AttributeOverlay />
        <Timeline
          ref={timelineRef}
          onScroll={(e: React.UIEvent<HTMLDivElement>) => updateTimelineCenter(e.currentTarget)}
        >
          <div style={{ width: `${zoom * 100}%` }}>
            <MediaAnnotator
              disabled={disabled}
              annotations={annotations}
              duration={duration}
              zoom={zoom}
              type={editingType}
              label={editingLabel}
              getCurrentTime={() => playerRef.current?.currentTime?.() || 0}
              updateCurrentTime={updateCurrentTime}
              onEnd={finishAnnotation}
              ref={annotatorRef}
            />
          </div>
        </Timeline>
      </VideoPlayer>
    </MediaAnnotationContext.Provider>
  );
});

export default VideoAnnotator;
