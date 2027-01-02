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
import { useTool } from '@/context/tool.context';
import { useAnnotationCtx } from '@/context/annotation.context';
import { useHistoryCtx } from '@/context/history.context';
import { dragModalRef } from '@/LabelSection';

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
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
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
  const { engine, currentTool, tools, memorizeToolLabel, smartSelectEnabled, smartSelectActive, onToggleSmartSelect } =
    useTool();
  const { onOrderVisibleChange, orderVisible, disabled } = useAnnotationCtx();
  const { redo, undo, futureRef, pastRef } = useHistoryCtx();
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
    if (disabled || dragModalRef.current?.getVisibility()) {
      return;
    }

    if (engine?.undoSketchVertex()) {
      return;
    }

    undo();
  }, [disabled, engine, undo]);

  const handleRedo = useCallback(() => {
    if (disabled || dragModalRef.current?.getVisibility()) {
      return;
    }

    redo();
  }, [disabled, redo]);

  const handleToolChange = (tool: ToolName) => () => {
    if (smartSelectActive) {
      onToggleSmartSelect?.();
    }
    engine.switch(tool, memorizeToolLabel.current?.[tool]?.value);
  };

  useHotkeys('ctrl+z, meta+z', handleUndo, { enabled: !disabled, preventDefault: true }, [handleUndo, disabled]);
  useHotkeys('ctrl+shift+z, meta+shift+z', handleRedo, { enabled: !disabled, preventDefault: true }, [
    handleRedo,
    disabled,
  ]);

  return (
    <ToolbarWrapper
      disableRedo={!futureRef.current?.length}
      disableUndo={!!pastRef.current && pastRef.current.length <= 1}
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
