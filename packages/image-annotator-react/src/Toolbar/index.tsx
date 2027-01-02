import { Toolbar, Tooltip, HotkeyPanel } from '@labelu/components-react';
import { useHotkeys } from 'react-hotkeys-hook';
import styled from 'styled-components';
import { useTranslation } from '@labelu/i18n';
import type { ToolName } from '@labelu/image';
import { useCallback, useMemo } from 'react';

import { ReactComponent as PointIcon } from '@/assets/tools/point.svg';
import { ReactComponent as LineIcon } from '@/assets/tools/line.svg';
import { ReactComponent as RectIcon } from '@/assets/tools/rect.svg';
import { ReactComponent as PolygonIcon } from '@/assets/tools/polygon.svg';
import { ReactComponent as CuboidIcon } from '@/assets/tools/cuboid.svg';
import { ReactComponent as RelationIcon } from '@/assets/tools/relation.svg';
import { useAnnotatorStoreApi, useAnnotatorStoreShallow } from '@/store';

import ToolStyle from './ToolStyle';
import { getImageHotkeys } from './hotkeys.const';

const ToolbarWrapper = styled(Toolbar)`
  color: rgba(0, 0, 0, 0.6);
`;

const iconMapping = {
  point: <PointIcon />,
  line: <LineIcon />,
  rect: <RectIcon />,
  polygon: <PolygonIcon />,
  cuboid: <CuboidIcon />,
  relation: <RelationIcon />,
};

export interface IToolbarInEditorProps {
  extra?: React.ReactNode;
  right?: React.ReactNode;
}

export const tooltipStyle = {
  '--arrow-color': '#fff',
  '--tooltip-color': '#000',
  '--tooltip-bg': '#fff',
} as React.CSSProperties;

const ToolStyleWrapper = styled.div`
  margin: 0 0.5rem;
  cursor: pointer;
  color: #333;
`;

function SparkleIcon() {
  return (
    <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path
        d="M12 2L14.4 8.6L21 11L14.4 13.4L12 20L9.6 13.4L3 11L9.6 8.6L12 2Z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M19 3V6M17.5 4.5H20.5" strokeLinecap="round" />
    </svg>
  );
}

export function AnnotatorToolbar({ extra, right }: IToolbarInEditorProps) {
  const storeApi = useAnnotatorStoreApi();
  const {
    currentTool,
    tools,
    orderVisible,
    onOrderVisibleChange,
    canUndo,
    canRedo,
    redo,
    undo,
    disabled,
    smartSelectEnabled,
    smartSelectActive,
    onToggleSmartSelect,
  } = useAnnotatorStoreShallow((s) => ({
    currentTool: s.currentTool,
    tools: s.tools,
    orderVisible: s.orderVisible,
    onOrderVisibleChange: s.setOrderVisible,
    canUndo: s.canUndo,
    canRedo: s.canRedo,
    redo: s.redo,
    undo: s.undo,
    disabled: s.disabled,
    smartSelectEnabled: s.smartSelectEnabled,
    smartSelectActive: s.smartSelectActive,
    onToggleSmartSelect: s.toggleSmartSelect,
  }));
  // @ts-ignore
  const { t } = useTranslation();

  const hotkeysItems = useMemo(() => getImageHotkeys(t), [t]);

  const toolNameTextMapping = useMemo(
    () => ({
      point: t('point'),
      line: t('line'),
      rect: t('rect'),
      polygon: t('polygon'),
      cuboid: t('cuboid'),
      relation: t('relationWithTips'),
    }),
    [t],
  );

  const handleUndo = useCallback(() => {
    const state = storeApi.getState();
    if (state.disabled || state.attributeModalRef?.getVisibility()) {
      return;
    }

    if (state.engine?.undoSketchVertex()) {
      return;
    }

    undo();
  }, [storeApi, undo]);

  const handleRedo = useCallback(() => {
    const state = storeApi.getState();
    if (state.disabled || state.attributeModalRef?.getVisibility()) {
      return;
    }

    redo();
  }, [storeApi, redo]);

  const handleToolChange = useCallback(
    (tool: ToolName) => () => {
      const state = storeApi.getState();
      if (state.smartSelectActive) {
        state.toggleSmartSelect();
      }
      state.engine?.switch(tool, state.memorizeToolLabel[tool]?.value);
    },
    [storeApi],
  );

  useHotkeys('ctrl+z, meta+z', handleUndo, { enabled: !disabled, preventDefault: true }, [handleUndo, disabled]);
  useHotkeys('ctrl+shift+z, meta+shift+z', handleRedo, { enabled: !disabled, preventDefault: true }, [
    handleRedo,
    disabled,
  ]);

  return (
    <ToolbarWrapper
      disableRedo={!canRedo}
      disableUndo={!canUndo}
      onOrderSwitch={onOrderVisibleChange}
      showOrder={orderVisible}
      onRedo={handleRedo}
      onUndo={handleUndo}
      tools={
        <>
          {tools.map((tool) => {
            return (
              <Tooltip key={tool} overlay={<span>{toolNameTextMapping[tool]}</span>} placement="topLeft">
                <Toolbar.Item active={!smartSelectActive && currentTool === tool} onClick={handleToolChange(tool)}>
                  {iconMapping[tool]}
                </Toolbar.Item>
              </Tooltip>
            );
          })}
          {smartSelectEnabled && !disabled && (
            <Tooltip overlay={<span>{t('smartSelectTip')}</span>} placement="topLeft">
              <Toolbar.Item
                active={Boolean(smartSelectActive)}
                onClick={onToggleSmartSelect}
                aria-label={String(t('smartSelect'))}
              >
                <SparkleIcon />
              </Toolbar.Item>
            </Tooltip>
          )}
          <Tooltip overlayStyle={tooltipStyle} overlay={<ToolStyle />} placement="bottomLeft">
            <ToolStyleWrapper>{t('toolStyle')}</ToolStyleWrapper>
          </Tooltip>
        </>
      }
      extra={
        <>
          {extra}
          <Tooltip overlayStyle={tooltipStyle} overlay={<HotkeyPanel items={hotkeysItems} />} placement="bottomLeft">
            <Toolbar.Item>{t('hotkeys')}</Toolbar.Item>
          </Tooltip>
        </>
      }
      right={right}
    />
  );
}
