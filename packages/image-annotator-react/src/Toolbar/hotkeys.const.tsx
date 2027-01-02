import { Kbd, getOS } from '@labelu/components-react';
import { i18n } from '@labelu/i18n';

import { ReactComponent as MouseRightClick } from './assets/mouse-right.svg';
import { ReactComponent as MouseLeftClick } from './assets/mouse-left.svg';

const os = getOS();

export function getImageHotkeys(t: (key: string) => string = (key) => i18n.t(key)) {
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
          name: t('prevImage'),
          content: <Kbd>A</Kbd>,
        },
        {
          name: t('nextImage'),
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
          name: t('rotate'),
          content: <Kbd>R</Kbd>,
        },
        {
          name: t('moveCanvas'),
          content: (
            <>
              {t('longPress')} <MouseRightClick /> {t('or')} <Kbd>Space</Kbd> + <MouseLeftClick />
            </>
          ),
        },
        {
          name: t('zoomCanvas'),
          content: <Kbd>{t('mouseWheel')}</Kbd>,
        },
        {
          name: t('selectLabel'),
          content: <MouseRightClick />,
        },
        {
          name: t('deleteLabel'),
          content: (
            <>
              {t('selectLabelAndPress')} <Kbd>Del</Kbd> {t('or')} <Kbd>Backspace</Kbd>
            </>
          ),
        },
        {
          name: t('copyAnnotation'),
          content:
            os === 'MacOS' ? (
              <>
                <Kbd>⌘</Kbd> + <Kbd>C</Kbd>
              </>
            ) : (
              <>
                <Kbd>Ctrl</Kbd> + <Kbd>C</Kbd>
              </>
            ),
        },
        {
          name: t('pasteAnnotation'),
          content:
            os === 'MacOS' ? (
              <>
                <Kbd>⌘</Kbd> + <Kbd>V</Kbd>
              </>
            ) : (
              <>
                <Kbd>Ctrl</Kbd> + <Kbd>V</Kbd>
              </>
            ),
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
          name: t('prevLabel'),
          content: <Kbd>↑</Kbd>,
        },
        {
          name: t('nextLabel'),
          content: <Kbd>↓</Kbd>,
        },
        {
          name: t('cancel'),
          content: <Kbd>Esc</Kbd>,
        },
      ],
    },
    {
      label: t('tools'),
      key: 'tools',
      children: [
        {
          label: t('plainPoint'),
          key: 'point',
          hotkeys: [
            {
              name: t('point'),
              content: <MouseLeftClick />,
            },
            {
              name: t('movePoint'),
              content: (
                <>
                  {t('selectPointAndLongPress')} <MouseLeftClick /> {t('dragPoint')}
                </>
              ),
            },
          ],
        },
        {
          label: t('plainLine'),
          key: 'line',
          hotkeys: [
            {
              name: t('line'),
              content: <MouseLeftClick />,
            },
            {
              name: t('shiftLine'),
              content: (
                <>
                  <Kbd>Shift</Kbd> + <MouseLeftClick />
                </>
              ),
            },
            {
              name: t('movePoint'),
              content: (
                <>
                  {t('selectPointAndLongPress')} <MouseLeftClick /> {t('dragPoint')}
                </>
              ),
            },
            {
              name: t('insertPoint'),
              content: (
                <>
                  {t('edgePress')} <Kbd>Alt</Kbd>, {t('thenClick')} <MouseLeftClick />
                </>
              ),
            },
            {
              name: t('deletePoint'),
              content: (
                <>
                  {t('pointPress')} <Kbd>Alt</Kbd>, {t('thenClick')} <MouseLeftClick />
                </>
              ),
            },
          ],
        },
        {
          label: t('plainRect'),
          key: 'rect',
          hotkeys: [
            {
              name: t('rect'),
              content: <MouseLeftClick />,
            },
            {
              name: t('moveEdge'),
              content: (
                <>
                  {t('selectEdgeAndLongPress')} <MouseLeftClick /> {t('dragEdge')}
                </>
              ),
            },
            {
              name: t('movePoint'),
              content: (
                <>
                  {t('selectPointAndLongPress')} <MouseLeftClick /> {t('dragPoint')}
                </>
              ),
            },
            {
              name: t('cancel'),
              content: <Kbd>Esc</Kbd>,
            },
          ],
        },
        {
          label: t('plainPolygon'),
          key: 'polygon',
          hotkeys: [
            {
              name: t('polygon'),
              content: <MouseLeftClick />,
            },
            {
              name: t('moveEdge'),
              content: (
                <>
                  {t('selectEdgeAndLongPress')} <MouseLeftClick /> {t('dragEdge')}
                </>
              ),
            },
            {
              name: t('movePoint'),
              content: (
                <>
                  {t('selectPointAndLongPress')} <MouseLeftClick /> {t('dragPoint')}
                </>
              ),
            },
            {
              name: t('insertPoint'),
              content: (
                <>
                  {t('edgePress')} <Kbd>Alt</Kbd>, {t('thenClick')} <MouseLeftClick />
                </>
              ),
            },
            {
              name: t('deletePoint'),
              content: (
                <>
                  {t('pointPress')} <Kbd>Alt</Kbd>, {t('thenClick')} <MouseLeftClick />
                </>
              ),
            },
            {
              name: t('undoVertex'),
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
              name: t('cropOverlap'),
              content: (
                <>
                  <Kbd>Alt</Kbd> + <Kbd>X</Kbd>
                </>
              ),
            },
            {
              name: t('cancel'),
              content: <Kbd>Esc</Kbd>,
            },
          ],
        },
        {
          label: t('cuboid'),
          key: 'cuboid',
          hotkeys: [
            {
              name: t('makeCuboid'),
              content: <MouseLeftClick />,
            },
            {
              name: t('moveEdge'),
              content: (
                <>
                  {t('selectEdgeAndLongPress')} <MouseLeftClick /> {t('dragEdge')}
                </>
              ),
            },
            {
              name: t('movePoint'),
              content: (
                <>
                  {t('selectPointAndLongPress')} <MouseLeftClick /> {t('dragPoint')}
                </>
              ),
            },
            {
              name: t('cancel'),
              content: <Kbd>Esc</Kbd>,
            },
          ],
        },
        {
          label: t('relation'),
          key: 'relation',
          hotkeys: [
            {
              name: t('makeRelation'),
              content: <MouseLeftClick />,
            },
            {
              name: t('cancel'),
              content: <Kbd>Esc</Kbd>,
            },
          ],
        },
      ],
    },
  ];
}

export default getImageHotkeys();
