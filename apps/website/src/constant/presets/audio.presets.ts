import type { AnnotatorProps } from '@labelu/audio-annotator-react';

export interface AudioPreset {
  id: string;
  label: string;
  description: string;
  config: NonNullable<AnnotatorProps['config']>;
  samples: AnnotatorProps['samples'];
  preAnnotations?: AnnotatorProps['preAnnotations'];
  preAnnotationLabels?: AnnotatorProps['preAnnotationLabels'];
}

const BASE = import.meta.env.BASE_URL;

export function getAudioExamplePreAnnotation() {
  return {
    segment: [
      {
        id: 'pre-aud-seg-1',
        type: 'segment',
        start: 2.0,
        end: 6.5,
        order: 1,
        label: 'speaker_a',
        attributes: {
          emotion: ['neutral'],
          transcript: 'Welcome to the multi-speaker audio pre-annotation preview.',
        },
      },
      {
        id: 'pre-aud-seg-2',
        type: 'segment',
        start: 5.8,
        end: 13.4,
        order: 2,
        label: 'speaker_b',
        attributes: {
          emotion: ['happy'],
          transcript: 'Overlapping tracks are rendered cleanly on separate waveform lanes.',
        },
      },
    ],
    frame: [
      {
        id: 'pre-aud-frm-1',
        type: 'frame',
        time: 5.8,
        order: 3,
        label: 'turn_switch',
        attributes: {
          note: 'Speaker B begins responding',
        },
      },
    ],
    tag: [
      { id: 'pre-aud-tag-1', type: 'tag', value: { language: ['zh'] } },
      { id: 'pre-aud-tag-2', type: 'tag', value: { audio_quality: ['clean'] } },
    ],
    text: [
      {
        id: 'pre-aud-txt-1',
        type: 'text',
        value: { summary: 'Pre-annotated dialogue segment with overlapping speaker turns.' },
      },
    ],
  };
}

export function getAudioPresets(t: (key: string) => string): AudioPreset[] {
  const emotionAttr = {
    key: t('demo.audio.attr.emotion'),
    value: 'emotion',
    type: 'enum' as const,
    required: false,
    options: [
      { key: t('demo.audio.attr.emotionNeutral'), value: 'neutral' },
      { key: t('demo.audio.attr.emotionHappy'), value: 'happy' },
      { key: t('demo.audio.attr.emotionUpset'), value: 'upset' },
    ],
  };

  const transcriptAttr = {
    key: t('demo.audio.attr.transcript'),
    value: 'transcript',
    type: 'string' as const,
    stringType: 'text' as const,
    maxLength: 500,
    required: false,
    defaultValue: '',
  };

  const globalTagConfig = [
    {
      key: t('demo.audio.global.language'),
      value: 'language',
      type: 'enum' as const,
      required: false,
      options: [
        { key: t('demo.audio.global.langZh'), value: 'zh' },
        { key: t('demo.audio.global.langEn'), value: 'en' },
        { key: t('demo.audio.global.langMixed'), value: 'mixed' },
      ],
    },
    {
      key: t('demo.audio.global.quality'),
      value: 'audio_quality',
      type: 'enum' as const,
      required: false,
      options: [
        { key: t('demo.audio.global.qualClean'), value: 'clean' },
        { key: t('demo.audio.global.qualNoisy'), value: 'noisy' },
      ],
    },
  ];

  const globalTextConfig = [
    {
      key: t('demo.audio.global.summary'),
      value: 'summary',
      type: 'string' as const,
      stringType: 'text' as const,
      maxLength: 500,
      required: false,
      defaultValue: '',
    },
  ];

  return [
    {
      id: 'multi-speaker-asr',
      label: t('playground.preset.audio.multiSpeaker'),
      description: t('playground.preset.audio.multiSpeakerDesc'),
      config: {
        segment: [
          {
            color: '#2563eb',
            key: t('demo.audio.speakerA'),
            value: 'speaker_a',
            attributes: [emotionAttr, transcriptAttr],
          },
          {
            color: '#d946ef',
            key: t('demo.audio.speakerB'),
            value: 'speaker_b',
            attributes: [emotionAttr, transcriptAttr],
          },
          {
            color: '#f59e0b',
            key: t('demo.audio.crosstalk'),
            value: 'crosstalk',
            attributes: [
              {
                key: t('demo.audio.attr.noiseType'),
                value: 'noise_type',
                type: 'enum' as const,
                required: false,
                options: [
                  { key: t('demo.audio.attr.noiseOverlap'), value: 'overlap' },
                  { key: t('demo.audio.attr.noiseBg'), value: 'background' },
                ],
              },
            ],
          },
        ],
        frame: [
          {
            color: '#10b981',
            key: t('demo.audio.turnSwitch'),
            value: 'turn_switch',
            attributes: [
              {
                key: t('demo.audio.attr.note'),
                value: 'note',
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
            key: t('demo.audio.emotionPeak'),
            value: 'emotion_peak',
            attributes: [
              {
                key: t('demo.audio.attr.intensity'),
                value: 'intensity',
                type: 'enum' as const,
                required: false,
                options: [
                  { key: t('demo.audio.attr.intensityMed'), value: 'medium' },
                  { key: t('demo.audio.attr.intensityHigh'), value: 'high' },
                ],
              },
            ],
          },
        ],
        tag: globalTagConfig,
        text: globalTextConfig,
      },
      samples: [
        {
          id: 'audio-segment',
          url: BASE + 'audio-segment.mp3',
          name: 'multi-speaker-dialogue.mp3',
          data: {
            segment: [
              {
                id: 'asr-seg-1',
                type: 'segment',
                start: 1.8,
                end: 6.4,
                order: 1,
                label: 'speaker_a',
                attributes: { emotion: ['neutral'], transcript: 'Opening statement from Speaker A.' },
              },
              {
                id: 'asr-seg-2',
                type: 'segment',
                start: 5.5,
                end: 12.8,
                order: 2,
                label: 'speaker_b',
                attributes: { emotion: ['happy'], transcript: 'Speaker B jumps in with follow-up details.' },
              },
              {
                id: 'asr-seg-3',
                type: 'segment',
                start: 5.5,
                end: 6.4,
                order: 3,
                label: 'crosstalk',
                attributes: { noise_type: ['overlap'] },
              },
              {
                id: 'asr-seg-4',
                type: 'segment',
                start: 14.2,
                end: 22.6,
                order: 4,
                label: 'speaker_a',
                attributes: { emotion: ['neutral'], transcript: 'Clarifying next steps and milestones.' },
              },
              {
                id: 'asr-seg-5',
                type: 'segment',
                start: 27.3,
                end: 36.8,
                order: 5,
                label: 'speaker_b',
                attributes: { emotion: ['upset'], transcript: 'Raising concern about timeline constraints.' },
              },
            ],
            frame: [
              {
                id: 'asr-frm-1',
                type: 'frame',
                time: 5.5,
                order: 6,
                label: 'turn_switch',
                attributes: { note: 'Speaker A -> Speaker B overlap' },
              },
              {
                id: 'asr-frm-2',
                type: 'frame',
                time: 27.3,
                order: 7,
                label: 'emotion_peak',
                attributes: { intensity: ['high'] },
              },
            ],
            tag: [
              { id: 'asr-tag-1', type: 'tag', value: { language: ['zh'] } },
              { id: 'asr-tag-2', type: 'tag', value: { audio_quality: ['clean'] } },
            ],
            text: [
              {
                id: 'asr-txt-1',
                type: 'text',
                value: {
                  summary: 'Two-speaker dialogue with overlapping speech turn at 5.5s-6.4s and an emotional shift at 27.3s.',
                },
              },
            ],
          },
        },
        {
          id: 'audio-frame',
          url: BASE + 'audio-frame.m4a',
          name: 'short-clip-events.m4a',
          data: {
            segment: [
              {
                id: 'clip-seg-1',
                type: 'segment',
                start: 0.8,
                end: 4.6,
                order: 1,
                label: 'speaker_a',
                attributes: { emotion: ['neutral'], transcript: 'Short question before tone changes.' },
              },
              {
                id: 'clip-seg-2',
                type: 'segment',
                start: 4.2,
                end: 8.6,
                order: 2,
                label: 'speaker_b',
                attributes: { emotion: ['upset'], transcript: 'Immediate emphatic response.' },
              },
            ],
            frame: [
              {
                id: 'clip-frm-1',
                type: 'frame',
                time: 4.2,
                order: 3,
                label: 'turn_switch',
                attributes: { note: 'Rapid speaker handoff' },
              },
              {
                id: 'clip-frm-2',
                type: 'frame',
                time: 5.2,
                order: 4,
                label: 'emotion_peak',
                attributes: { intensity: ['high'] },
              },
            ],
            tag: [
              { id: 'clip-tag-1', type: 'tag', value: { language: ['zh'] } },
              { id: 'clip-tag-2', type: 'tag', value: { audio_quality: ['clean'] } },
            ],
            text: [
              {
                id: 'clip-txt-1',
                type: 'text',
                value: { summary: 'Short 9.5s clip highlighting speaker turn and emotional peak timestamp.' },
              },
            ],
          },
        },
      ],
    },
    {
      id: 'event-tagging',
      label: t('playground.preset.audio.eventTagging'),
      description: t('playground.preset.audio.eventTaggingDesc'),
      config: {
        segment: [
          { color: '#3b82f6', key: t('demo.audio.speech'), value: 'speech' },
          { color: '#8b5cf6', key: t('demo.audio.music'), value: 'music' },
          { color: '#10b981', key: t('demo.audio.ambient'), value: 'ambient' },
        ],
        frame: [
          {
            color: '#ef4444',
            key: t('demo.audio.suddenSound'),
            value: 'sudden_sound',
            attributes: [
              {
                key: t('demo.audio.attr.intensity'),
                value: 'intensity',
                type: 'enum' as const,
                required: false,
                options: [
                  { key: t('demo.audio.attr.intensityMed'), value: 'medium' },
                  { key: t('demo.audio.attr.intensityHigh'), value: 'high' },
                ],
              },
            ],
          },
        ],
        tag: globalTagConfig,
        text: globalTextConfig,
      },
      samples: [
        {
          id: 'event-clip-1',
          url: BASE + 'audio-frame.m4a',
          name: 'audio-events.m4a',
          data: {
            segment: [
              { id: 'ev-seg-1', type: 'segment', start: 0.4, end: 8.8, order: 1, label: 'speech' },
              { id: 'ev-seg-2', type: 'segment', start: 0.0, end: 3.0, order: 2, label: 'ambient' },
            ],
            frame: [
              {
                id: 'ev-frm-1',
                type: 'frame',
                time: 5.2,
                order: 3,
                label: 'sudden_sound',
                attributes: { intensity: ['high'] },
              },
            ],
            tag: [{ id: 'ev-tag-1', type: 'tag', value: { audio_quality: ['clean'] } }],
            text: [{ id: 'ev-txt-1', type: 'text', value: { summary: 'Acoustic event segmentation demo.' } }],
          },
        },
        {
          id: 'event-clip-2',
          url: BASE + 'audio-segment.mp3',
          name: 'long-recording.mp3',
          data: {
            segment: [
              { id: 'ev-seg-3', type: 'segment', start: 5.5, end: 19.6, order: 1, label: 'speech' },
              { id: 'ev-seg-4', type: 'segment', start: 27.3, end: 36.8, order: 2, label: 'speech' },
            ],
            frame: [
              {
                id: 'ev-frm-2',
                type: 'frame',
                time: 12.0,
                order: 3,
                label: 'sudden_sound',
                attributes: { intensity: ['medium'] },
              },
            ],
            tag: [{ id: 'ev-tag-2', type: 'tag', value: { audio_quality: ['clean'] } }],
            text: [],
          },
        },
      ],
    },
  ];
}
