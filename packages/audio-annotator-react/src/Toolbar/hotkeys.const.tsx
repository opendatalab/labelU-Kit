import { Kbd, getOS } from '@labelu/components-react';
import { i18n } from '@labelu/i18n';

import { ReactComponent as MouseRightClick } from './mouse-right.svg';

const os = getOS();

export function getMediaHotkeys(
  t: (key: string) => string = (key) => i18n.t(key),
  mediaType: 'audio' | 'video' = 'audio',
) {
  const isVideo = mediaType === 'video';
  const zoomHotkeys = [
    {
      name: isVideo ? t('zoomInTimeline') : t('zoomInWaveform'),
      content: (
        <>
          <Kbd>+</Kbd> {t('or')} {os === 'MacOS' ? <Kbd>⌘</Kbd> : <Kbd>Ctrl</Kbd>} + <Kbd>{t('mouseWheel')}</Kbd>
        </>
      ),
    },
    {
      name: isVideo ? t('zoomOutTimeline') : t('zoomOutWaveform'),
      content: (
        <>
          <Kbd>-</Kbd> {t('or')} {os === 'MacOS' ? <Kbd>⌘</Kbd> : <Kbd>Ctrl</Kbd>} + <Kbd>{t('mouseWheel')}</Kbd>
        </>
      ),
    },
    {
      name: t('fitContainer'),
      content: <Kbd>0</Kbd>,
    },
  ];

  const precisionStepHotkeys = isVideo
    ? [
        {
          name: t('nextFrame'),
          content: (
            <>
              <Kbd>.</Kbd> {t('or')} <Kbd>Shift</Kbd> + <Kbd>→</Kbd>
            </>
          ),
        },
        {
          name: t('prevFrame'),
          content: (
            <>
              <Kbd>,</Kbd> {t('or')} <Kbd>Shift</Kbd> + <Kbd>←</Kbd>
            </>
          ),
        },
      ]
    : [
        {
          name: t('fineForward'),
          content: (
            <>
              <Kbd>Shift</Kbd> + <Kbd>→</Kbd>
            </>
          ),
        },
        {
          name: t('fineBackward'),
          content: (
            <>
              <Kbd>Shift</Kbd> + <Kbd>←</Kbd>
            </>
          ),
        },
      ];

  return [
    {
      label: t('general'),
      key: 'common',
      hotkeys: [
        {
          name: t('save'),
          content:
            os === 'MacOS' ? (
              <>
                <Kbd>⌘</Kbd> + <Kbd>S</Kbd>
              </>
            ) : (
              <>
                <Kbd>Ctrl</Kbd> + <Kbd>S</Kbd>
              </>
            ),
        },
        {
          name: t('skip'),
          content:
            os === 'MacOS' ? (
              <>
                <Kbd>⌘</Kbd> + <Kbd>Space</Kbd>
              </>
            ) : (
              <>
                <Kbd>Ctrl</Kbd> + <Kbd>Space</Kbd>
              </>
            ),
        },
        {
          name: t('undo'),
          content:
            os === 'MacOS' ? (
              <>
                <Kbd>⌘</Kbd> + <Kbd>Z</Kbd>
              </>
            ) : (
              <>
                <Kbd>Ctrl</Kbd> + <Kbd>Z</Kbd>
              </>
            ),
        },
        {
          name: t('redo'),
          content:
            os === 'MacOS' ? (
              <>
                <Kbd>⌘</Kbd> + <Kbd>⇧</Kbd> + <Kbd>Z</Kbd>
              </>
            ) : (
              <>
                <Kbd>Ctrl</Kbd> + <Kbd>Shift</Kbd> + <Kbd>Z</Kbd>
              </>
            ),
        },
        {
          name: t('previous'),
          content: <Kbd>A</Kbd>,
        },
        {
          name: t('next'),
          content: <Kbd>D</Kbd>,
        },
        {
          name: t('select9'),
          content: (
            <>
              <Kbd>1</Kbd> ~ <Kbd>9</Kbd>
            </>
          ),
        },
      ],
    },
    {
      label: t('basicAction'),
      key: 'actions',
      hotkeys: [
        {
          name: `${t('play')} / ${t('pause')}`,
          content: <Kbd>Space</Kbd>,
        },
        {
          name: t('editAttribute'),
          content: (
            <>
              {os === 'MacOS' ? <Kbd>⇧</Kbd> : <Kbd>Shift</Kbd>} + <MouseRightClick />
            </>
          ),
        },
        {
          name: t('increaseRate'),
          content:
            os === 'MacOS' ? (
              <>
                <Kbd>⌘</Kbd> + <Kbd>→</Kbd>
              </>
            ) : (
              <>
                <Kbd>Ctrl</Kbd> + <Kbd>→</Kbd>
              </>
            ),
        },
        {
          name: t('decreaseRate'),
          content:
            os === 'MacOS' ? (
              <>
                <Kbd>⌘</Kbd> + <Kbd>←</Kbd>
              </>
            ) : (
              <>
                <Kbd>Ctrl</Kbd> + <Kbd>←</Kbd>
              </>
            ),
        },
        {
          name: t('forward'),
          content: <Kbd>→</Kbd>,
        },
        {
          name: t('backward'),
          content: <Kbd>←</Kbd>,
        },
        ...precisionStepHotkeys,
        {
          name: t('loopSegment'),
          content: <Kbd>L</Kbd>,
        },
        ...zoomHotkeys,
        {
          name: t('selectLabel'),
          content: <MouseRightClick />,
        },
        {
          name: t('deleteLabel'),
          content: (
            <>
              {t('selectThenPress')} <Kbd>Delete</Kbd> {t('or')} <Kbd>Backspace</Kbd>
            </>
          ),
        },
        {
          name: t('prevLabel'),
          content: <Kbd>↑</Kbd>,
        },
        {
          name: t('nextLabel'),
          content: <Kbd>↓</Kbd>,
        },
      ],
    },
    {
      label: t('tools'),
      key: 'tools',
      children: [
        {
          label: t('segment'),
          key: 'segment',
          hotkeys: [
            {
              name: t('doSegment'),
              content: (
                <span>
                  {t('pressAtStartAndEnd')} <Kbd>X</Kbd>
                </span>
              ),
            },
            {
              name: t('cancel'),
              content: <Kbd>Esc</Kbd>,
            },
          ],
        },
        {
          label: t('timestamp'),
          key: 'frame',
          hotkeys: [
            {
              name: t('doTimestamp'),
              content: <Kbd>E</Kbd>,
            },
          ],
        },
      ],
    },
  ];
}

export default getMediaHotkeys();
