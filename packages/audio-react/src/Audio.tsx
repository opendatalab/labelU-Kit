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
import type WaveSurfer from 'wavesurfer.js';
import styled from 'styled-components';
import { useHotkeys } from 'react-hotkeys-hook';
import type { MediaAnnotatorProps, MediaAnnotatorRef, PlayerControllerRef } from '@labelu/components-react';
import type {
  Attribute,
  AudioAnnotationType,
  AudioFrameName,
  AudioSegmentName,
  EnumerableAttribute,
  AudioAnnotationInUI,
} from '@labelu/interface';
import {
  AttributeOverlay,
  MediaAnnotationContext,
  MediaAnnotator,
  PlayerController,
  parseTime,
} from '@labelu/components-react';

import { AudioPlayer } from './AudioPlayer';

const AudioAnnotatorWrapper = styled.div`
  min-width: 0;
  background-color: #f8f8f8;
  position: relative;
`;

const Timeline = styled.div`
  overflow-x: auto;
`;

function updateTimelineCenter(timeline: HTMLDivElement) {
  timeline.style.setProperty('--timeline-center', `${timeline.scrollLeft + timeline.clientWidth / 2}px`);
}

const cachedRate = localStorage.getItem('labelu:audio-rate') ?? '1';

export interface AudioAnnotatorProps {
  className?: string;
  /** 音频文件url */
  src: string;
  /** 播放器高度 */
  playerHeight?: number;
  /** 选中的标注 */
  selectedAnnotation?: AudioAnnotationInUI;
  /** 播放器ref */
  playerRef: React.RefObject<WaveSurfer>;
  /** 标注器ref */
  annotatorRef?: React.RefObject<MediaAnnotatorRef>;
  /** 标注类型 */
  editingType?: AudioAnnotationType;
  /** 是否显示标注顺序 */
  showOrder?: boolean;
  /** 当前选中的标签属性 */
  editingLabel?: string;
  /** 标注列表 */
  annotations: AudioAnnotationInUI[];
  /** 是否禁用 */
  disabled?: boolean;
  /** 标注工具配置 */
  toolConfig?: {
    segment?: Attribute[];
    frame?: Attribute[];
  };
  /** 文件加载完的回调 */
  onLoad?: () => void;
  /**
   * 标注选中的回调
   *
   * @param annotation 选中的标注
   */
  onAnnotationSelect?: (annotation: AudioAnnotationInUI, e: React.MouseEvent) => void;
  /**
   * 当标注改变时调用的回调
   *
   * @param annotations 标注列表，包含标注的可见性
   */
  onChange?: (annotations: AudioAnnotationInUI) => void;
  /**
   * 当新增标注时的回调
   *
   * @param annotations 标注列表，包含标注的可见性
   */
  onAdd?: (annotations: AudioAnnotationInUI) => void;
  /**
   * 标注结束时的回调
   *
   * @param annotation 标注
   * @param e 事件，需要根据鼠标事件中的位置来控制标签属性表单弹框的显示位置；当通过快捷键结束标注时，e为undefined，此时弹框显示在默认位置。
   */
  onAnnotateEnd?: (annotation: AudioAnnotationInUI, e?: MouseEvent) => void;

  onSplitSegment?: (annotation: AudioAnnotationInUI, splitTime: number) => void;

  requestEdit?: MediaAnnotatorProps['requestEdit'];
}

/**
 * 音频标注器
 *
 * @see [使用示例](https://github.com/opendatalab/labelU-Kit/tree/main/packages/audio-react/example)
 */
export const AudioAnnotator = forwardRef<HTMLDivElement, AudioAnnotatorProps>(function ForwardAudioAnnotator(
  {
    src,
    className,
    playerHeight = 322,
    editingType,
    onChange,
    playerRef: propsPlayerRef,
    annotatorRef: propsAnnotatorRef,
    onLoad,
    showOrder,
    editingLabel,
    onAdd,
    onAnnotateEnd,
    onSplitSegment,
    disabled,
    onAnnotationSelect,
    toolConfig,
    annotations,
    selectedAnnotation: propsSelectedAnnotation,
    requestEdit,
  },
  ref,
) {
  const playerRef = useRef<WaveSurfer>(null);
  const playerListenersCleanupRef = useRef<(() => void) | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const editTypeRef = useRef<AudioAnnotationType | undefined>(editingType);
  const annotatorRef = useRef<MediaAnnotatorRef>(null);
  const [duration, setDuration] = useState(0);
  const controllerRef = useRef<PlayerControllerRef>(null);
  const [playingAnnotationIds, setPlayingAnnotationIds] = useState<string[]>([]);
  const [selectedAnnotation, setSelectedAnnotation] = useState<AudioAnnotationInUI | undefined>();
  const [looping, setLooping] = useState(false);
  const [rate, setRate] = useState(Number(cachedRate));
  const attributeConfigMapping = useMemo(() => {
    const mapping: Record<AudioSegmentName | AudioFrameName, Record<string, Attribute>> = {
      segment: {},
      frame: {},
    };

    if (!toolConfig) {
      return mapping;
    }

    Object.keys(toolConfig).forEach((key) => {
      const _key = key as AudioSegmentName | AudioFrameName;
      const _attributes: Attribute[] = toolConfig?.[_key] ?? [];
      const _mapping: Record<string, Attribute> = {};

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

  const handleRateChange = useCallback((value: number) => {
    localStorage.setItem('labelu:audio-rate', value.toString());
    setRate(value);
    playerRef.current?.setPlaybackRate(value, true);
  }, []);

  const handleOnPlaying = useCallback(
    (time: number) => {
      if (looping && selectedAnnotation?.type === 'segment' && playerRef.current) {
        if (time >= selectedAnnotation.end || time < selectedAnnotation.start - 0.05) {
          playerRef.current.setTime(selectedAnnotation.start);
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

  useLayoutEffect(() => {
    setZoom(1);
    setDuration(0);
    setLooping(false);
  }, [src]);

  useEffect(() => {
    if (!selectedAnnotation || selectedAnnotation.type !== 'segment') {
      setLooping(false);
    }
  }, [selectedAnnotation]);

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

    let prevCursor = (player.getCurrentTime() / duration) * timeline.clientWidth * zoom;
    let lastScrollLeft = timeline.scrollLeft;

    const center = () => {
      const time = player.getCurrentTime();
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

    const unsubscribe = player.on('timeupdate', (time) => {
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

      if (zoom > 1 && player.isPlaying() && wasVisible && !isVisible) {
        timeline.scrollLeft = cursor - timeline.clientWidth / 2;
        lastScrollLeft = timeline.scrollLeft;
        updateTimelineCenter(timeline);
      }
    });

    return () => {
      observer.disconnect();
      unsubscribe();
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

  const handleOnLoad = useCallback(() => {
    const player = playerRef.current;
    if (!player) {
      return;
    }

    playerListenersCleanupRef.current?.();

    const onPlay = () => {
      controllerRef.current?.play();
    };

    const onPause = () => {
      controllerRef.current?.pause();
    };

    const onTimeUpdate = (time: number) => {
      controllerRef.current?.updateTime(time);
      annotatorRef.current?.updateTime(time);
    };

    setDuration(player.getDuration());

    const unPlay = player.on('play', onPlay);
    const unPause = player.on('pause', onPause);
    const unTimeUpdate = player.on('timeupdate', onTimeUpdate);

    playerListenersCleanupRef.current = () => {
      unPlay();
      unPause();
      unTimeUpdate();
    };
  }, []);

  useEffect(() => {
    return () => {
      playerListenersCleanupRef.current?.();
      playerListenersCleanupRef.current = null;
    };
  }, []);

  const onPlayClick = useCallback(() => {
    if (!playerRef.current) {
      return;
    }

    playerRef.current?.setPlaybackRate(rate, true);

    if (playerRef.current.isPlaying()) {
      playerRef.current.pause();
    } else {
      playerRef.current.play();
    }
  }, [rate]);

  const getCurrentTime = useCallback(() => {
    return playerRef.current?.getCurrentTime() ?? 0;
  }, []);

  const setCurrentTime = useCallback((time: number) => {
    playerRef.current?.setTime(time);
  }, []);

  const handleAnnotationSelect = useCallback(
    (_annotation: AudioAnnotationInUI, e: React.MouseEvent) => {
      const targetTime = _annotation.type === 'frame' ? _annotation.time : _annotation.start;
      setSelectedAnnotation(_annotation);
      setCurrentAnnotationIds(targetTime);
      onAnnotationSelect?.(_annotation, e);

      if (playerRef.current) {
        playerRef.current.setTime(targetTime);
      }

      scrollTimelineToTime(targetTime);

      if (annotatorRef) {
        annotatorRef.current?.scrollToAnnotation(_annotation);
        annotatorRef.current?.updateTime(targetTime);
      }
    },
    [onAnnotationSelect, scrollTimelineToTime, setCurrentAnnotationIds],
  );

  const handleAnnotationChange = useCallback(
    (_annotation: AudioAnnotationInUI) => {
      onChange?.(_annotation);
      annotatorRef.current?.scrollToAnnotation(_annotation);
    },
    [onChange],
  );

  const finishAnnotation = useCallback(
    (_annotation: AudioAnnotationInUI, e?: MouseEvent) => {
      onAdd?.(_annotation);
      onAnnotateEnd?.(_annotation, e);
      setSelectedAnnotation(_annotation);
      annotatorRef.current?.scrollToAnnotation(_annotation);
    },
    [onAdd, onAnnotateEnd],
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useImperativeHandle(propsPlayerRef, () => playerRef.current!, [playerRef, duration]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useImperativeHandle(propsAnnotatorRef, () => annotatorRef.current!, [annotatorRef, duration]);

  useEffect(() => {
    if (editTypeRef.current !== editingType) {
      editTypeRef.current = editingType;
      setSelectedAnnotation(undefined);
    }
  }, [editingType]);

  useEffect(() => {
    setSelectedAnnotation(propsSelectedAnnotation);
  }, [propsSelectedAnnotation]);

  // 选中时间点后，更新在时间区间内的标注
  useEffect(() => {
    const player = playerRef.current;
    if (!player) {
      return;
    }

    const onTimeUpdate = (time: number) => {
      setCurrentAnnotationIds(time);
    };

    const unsubscribe = player.on('timeupdate', onTimeUpdate);

    return () => {
      unsubscribe();
    };
  }, [duration, setCurrentAnnotationIds]);

  // ================== 快捷键 ==================
  const seekBy = useCallback(
    (deltaSeconds: number) => {
      if (!playerRef.current) {
        return;
      }

      const maxDuration = duration || playerRef.current.getDuration() || 0;
      const nextTime = Math.max(0, Math.min(maxDuration, playerRef.current.getCurrentTime() + deltaSeconds));
      playerRef.current.setTime(nextTime);
      controllerRef.current?.updateTime(nextTime);
      annotatorRef.current?.updateTime(nextTime);
      scrollTimelineToTime(nextTime);
    },
    [duration, scrollTimelineToTime],
  );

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

  // 微调前进 0.5s
  useHotkeys(
    'shift+ArrowRight',
    () => {
      seekBy(0.5);
    },
    {
      enabled: !disabled,
      preventDefault: true,
    },
    [seekBy],
  );

  // 微调后退 0.5s
  useHotkeys(
    'shift+ArrowLeft',
    () => {
      seekBy(-0.5);
    },
    {
      enabled: !disabled,
      preventDefault: true,
    },
    [seekBy],
  );

  const handleToggleLoop = useCallback(() => {
    if (!selectedAnnotation || selectedAnnotation.type !== 'segment') {
      return;
    }

    setLooping((prev) => {
      const next = !prev;
      if (next && playerRef.current) {
        const now = playerRef.current.getCurrentTime();
        if (now < selectedAnnotation.start || now >= selectedAnnotation.end) {
          playerRef.current.setTime(selectedAnnotation.start);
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

    const splitTime = getCurrentTime();
    if (splitTime > selectedAnnotation.start + 0.02 && splitTime < selectedAnnotation.end - 0.02) {
      onSplitSegment(selectedAnnotation, splitTime);
    }
  }, [getCurrentTime, onSplitSegment, selectedAnnotation]);

  const contextValue = useMemo(() => {
    return {
      duration,
      setCurrentTime,
      getCurrentTime,
      onChange,
      annotations,
      selectedAnnotation,
      selectAnnotation: handleAnnotationSelect,
      onAnnotationChange: handleAnnotationChange,
      attributeConfigMapping,
      playingAnnotationIds,
      requestEdit,
      disabled,
      showOrder: Boolean(showOrder),
    };
  }, [
    duration,
    setCurrentTime,
    getCurrentTime,
    onChange,
    annotations,
    requestEdit,
    selectedAnnotation,
    handleAnnotationSelect,
    handleAnnotationChange,
    attributeConfigMapping,
    playingAnnotationIds,
    showOrder,
    disabled,
  ]);

  const onMediaLoad = useCallback(() => {
    handleOnLoad();
    onLoad?.();
  }, [onLoad, handleOnLoad]);

  return (
    <MediaAnnotationContext.Provider value={contextValue}>
      <AudioAnnotatorWrapper ref={ref} className={className}>
        <Timeline
          ref={timelineRef}
          onScroll={(e: React.UIEvent<HTMLDivElement>) => updateTimelineCenter(e.currentTarget)}
        >
          <div style={{ width: `${zoom * 100}%` }}>
            <AudioPlayer ref={playerRef} src={src} height={playerHeight} onload={onMediaLoad} />
            <MediaAnnotator
              duration={duration}
              zoom={zoom}
              getCurrentTime={getCurrentTime}
              updateCurrentTime={setCurrentTime}
              annotations={annotations}
              ref={annotatorRef}
              onEnd={finishAnnotation}
              label={editingLabel}
              type={editingType}
            />
          </div>
        </Timeline>
        <AttributeOverlay />
        <PlayerController
          ref={controllerRef}
          duration={duration}
          type="audio"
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
          rate={rate}
          onChange={onPlayClick}
          onPlaying={handleOnPlaying}
          getCurrentTime={getCurrentTime}
          onRateChange={handleRateChange}
        />
      </AudioAnnotatorWrapper>
    </MediaAnnotationContext.Provider>
  );
});

AudioAnnotator.displayName = 'AudioAnnotator';
