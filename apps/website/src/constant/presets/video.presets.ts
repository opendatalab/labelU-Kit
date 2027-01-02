import type { AnnotatorProps } from '@labelu/audio-annotator-react';

export interface VideoPreset {
  id: string;
  label: string;
  description: string;
  config: NonNullable<AnnotatorProps['config']>;
  samples: AnnotatorProps['samples'];
  preAnnotations?: AnnotatorProps['preAnnotations'];
  preAnnotationLabels?: AnnotatorProps['preAnnotationLabels'];
}

const BASE = import.meta.env.BASE_URL;

export function getVideoExamplePreAnnotation() {
  return {
    segment: [
      {
        id: 'pre-vid-seg-1',
        type: 'segment',
        start: 4.0,
        end: 16.5,
        order: 1,
        label: 'vehicle_moving',
        attributes: {
          lane: ['center'],
          description: 'Vehicle cruising steadily along the main lane.',
        },
      },
      {
        id: 'pre-vid-seg-2',
        type: 'segment',
        start: 22.0,
        end: 35.8,
        order: 2,
        label: 'vehicle_moving',
        attributes: {
          lane: ['right'],
          description: 'Second vehicle entering and passing through frame.',
        },
      },
    ],
    frame: [
      {
        id: 'pre-vid-frm-1',
        type: 'frame',
        time: 12.0,
        order: 3,
        label: 'object_entry',
        attributes: { target: 'Car enters foreground' },
      },
      {
        id: 'pre-vid-frm-2',
        type: 'frame',
        time: 28.4,
        order: 4,
        label: 'scene_highlight',
        attributes: { description: 'Peak traffic crossing moment' },
      },
    ],
    tag: [
      { id: 'pre-vid-tag-1', type: 'tag', value: { time_of_day: ['daytime'] } },
      { id: 'pre-vid-tag-2', type: 'tag', value: { camera_motion: ['static'] } },
    ],
    text: [
      {
        id: 'pre-vid-txt-1',
        type: 'text',
        value: { video_caption: 'Pre-annotated traffic clip with action segments and keyframe timestamps.' },
      },
    ],
  };
}

export function getVideoPresets(t: (key: string) => string): VideoPreset[] {
  const descriptionAttr = {
    key: t('demo.video.attr.description'),
    value: 'description',
    type: 'string' as const,
    stringType: 'text' as const,
    maxLength: 300,
    required: false,
    defaultValue: '',
  };

  const segmentConfig = [
    {
      color: '#8b5cf6',
      key: t('demo.video.sailboat'),
      value: 'sailboat_cruising',
      attributes: [
        {
          key: t('demo.video.attr.direction'),
          value: 'direction',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.video.attr.dirL2R'), value: 'left_to_right' },
            { key: t('demo.video.attr.dirR2L'), value: 'right_to_left' },
          ],
        },
        {
          key: t('demo.video.attr.visibility'),
          value: 'visibility',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.video.attr.visClear'), value: 'clear' },
            { key: t('demo.video.attr.visSilhouette'), value: 'silhouetted' },
          ],
        },
        descriptionAttr,
      ],
    },
    {
      color: '#06b6d4',
      key: t('demo.video.jetski'),
      value: 'jetski_passing',
      attributes: [
        {
          key: t('demo.video.attr.speed'),
          value: 'speed',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.video.attr.speedSlow'), value: 'slow' },
            { key: t('demo.video.attr.speedFast'), value: 'fast' },
          ],
        },
        descriptionAttr,
      ],
    },
    {
      color: '#f97316',
      key: t('demo.video.vehicle'),
      value: 'vehicle_moving',
      attributes: [
        {
          key: t('demo.video.attr.lane'),
          value: 'lane',
          type: 'enum' as const,
          required: false,
          options: [
            { key: t('demo.video.attr.laneLeft'), value: 'left' },
            { key: t('demo.video.attr.laneCenter'), value: 'center' },
            { key: t('demo.video.attr.laneRight'), value: 'right' },
          ],
        },
        descriptionAttr,
      ],
    },
  ];

  const frameConfig = [
    {
      color: '#10b981',
      key: t('demo.video.objectEntry'),
      value: 'object_entry',
      attributes: [
        {
          key: t('demo.video.attr.target'),
          value: 'target',
          type: 'string' as const,
          stringType: 'text' as const,
          maxLength: 200,
          required: false,
          defaultValue: '',
        },
      ],
    },
    {
      color: '#ef4444',
      key: t('demo.video.highlight'),
      value: 'scene_highlight',
      attributes: [descriptionAttr],
    },
  ];

  const globalTagConfig = [
    {
      key: t('demo.video.global.timeOfDay'),
      value: 'time_of_day',
      type: 'enum' as const,
      required: false,
      options: [
        { key: t('demo.video.global.timeSunset'), value: 'sunset' },
        { key: t('demo.video.global.timeDay'), value: 'daytime' },
        { key: t('demo.video.global.timeNight'), value: 'night' },
      ],
    },
    {
      key: t('demo.video.global.cameraMotion'),
      value: 'camera_motion',
      type: 'enum' as const,
      required: false,
      options: [
        { key: t('demo.video.global.camStatic'), value: 'static' },
        { key: t('demo.video.global.camTracking'), value: 'tracking' },
      ],
    },
  ];

  const globalTextConfig = [
    {
      key: t('demo.video.global.caption'),
      value: 'video_caption',
      type: 'string' as const,
      stringType: 'text' as const,
      maxLength: 500,
      required: false,
      defaultValue: '',
    },
  ];

  const fullConfig = {
    segment: segmentConfig,
    frame: frameConfig,
    tag: globalTagConfig,
    text: globalTextConfig,
  };

  const sunsetSample = {
    id: 'video-segment',
    name: 'sunset-harbor-events.mp4',
    url: BASE + 'video-segment.mp4',
    data: {
      segment: [
        {
          id: 'vid-seg-1',
          type: 'segment' as const,
          start: 1.5,
          end: 15.2,
          order: 1,
          label: 'sailboat_cruising',
          attributes: {
            direction: ['left_to_right'],
            visibility: ['silhouetted'],
            description: 'Sailboat gliding across the horizon beneath the setting sun.',
          },
        },
        {
          id: 'vid-seg-2',
          type: 'segment' as const,
          start: 6.5,
          end: 11.8,
          order: 2,
          label: 'jetski_passing',
          attributes: {
            speed: ['fast'],
            description: 'Jet ski enters from bottom-left and crosses foreground.',
          },
        },
      ],
      frame: [
        {
          id: 'vid-frm-1',
          type: 'frame' as const,
          time: 6.5,
          order: 3,
          label: 'object_entry',
          attributes: { target: 'Jet ski enters bottom-left' },
        },
        {
          id: 'vid-frm-2',
          type: 'frame' as const,
          time: 9.2,
          order: 4,
          label: 'scene_highlight',
          attributes: { description: 'Sailboat aligned directly beneath the sun' },
        },
      ],
      tag: [
        { id: 'vid-tag-1', type: 'tag' as const, value: { time_of_day: ['sunset'] } },
        { id: 'vid-tag-2', type: 'tag' as const, value: { camera_motion: ['static'] } },
      ],
      text: [
        {
          id: 'vid-txt-1',
          type: 'text' as const,
          value: {
            video_caption: 'Sunset ocean scene featuring overlapping sailboat and jet ski action tracks plus key moments.',
          },
        },
      ],
    },
  };

  const trafficSample = {
    id: 'video-frame',
    name: 'traffic-keyframes.mp4',
    url: BASE + 'video-frame.mp4',
    data: {
      segment: [
        {
          id: 'trf-seg-1',
          type: 'segment' as const,
          start: 4.2,
          end: 16.5,
          order: 1,
          label: 'vehicle_moving',
          attributes: {
            lane: ['center'],
            description: 'Primary vehicle moving smoothly along center lane.',
          },
        },
        {
          id: 'trf-seg-2',
          type: 'segment' as const,
          start: 22.0,
          end: 35.8,
          order: 2,
          label: 'vehicle_moving',
          attributes: {
            lane: ['right'],
            description: 'Following traffic stream passing camera view.',
          },
        },
      ],
      frame: [
        {
          id: 'trf-frm-1',
          type: 'frame' as const,
          time: 12.0,
          order: 3,
          label: 'object_entry',
          attributes: { target: 'Car appears clearly in foreground' },
        },
        {
          id: 'trf-frm-2',
          type: 'frame',
          time: 28.4,
          order: 4,
          label: 'scene_highlight',
          attributes: { description: 'Multi-vehicle passing frame' },
        },
      ],
      tag: [
        { id: 'trf-tag-1', type: 'tag' as const, value: { time_of_day: ['daytime'] } },
        { id: 'trf-tag-2', type: 'tag' as const, value: { camera_motion: ['static'] } },
      ],
      text: [
        {
          id: 'trf-txt-1',
          type: 'text' as const,
          value: { video_caption: 'Daytime roadway traffic clip annotated with vehicle segments and entry keyframes.' },
        },
      ],
    },
  };

  return [
    {
      id: 'action-keyframes',
      label: t('playground.preset.video.actionKeyframes'),
      description: t('playground.preset.video.actionKeyframesDesc'),
      config: fullConfig,
      samples: [sunsetSample, trafficSample],
    },
    {
      id: 'traffic-review',
      label: t('playground.preset.video.trafficReview'),
      description: t('playground.preset.video.trafficReviewDesc'),
      config: fullConfig,
      samples: [
        {
          id: 'video-pre-review',
          name: 'traffic-pre-annotated.mp4',
          url: BASE + 'video-frame.mp4',
          data: {},
        },
        sunsetSample,
      ],
      preAnnotations: getVideoExamplePreAnnotation() as AnnotatorProps['preAnnotations'],
      preAnnotationLabels: fullConfig,
    },
  ];
}
