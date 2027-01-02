import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled, { css } from 'styled-components';
import { AttributeTree, AttributeTreeWrapper, EllipsisText, uid, Tooltip, FlexLayout } from '@labelu/components-react';
import { useTranslation } from '@labelu/i18n';
import type {
  EnumerableAttribute,
  GlobalAnnotationType,
  TagAnnotationEntity,
  TextAnnotationEntity,
  TextAttribute,
} from '@labelu/interface';
import { DEFAULT_LABEL_COLOR, DEFAULT_LABEL_TEXT } from '@labelu/image';

import { ReactComponent as DeleteIcon } from '@/assets/icons/delete.svg';
import type { AnnotationDataInUI, AnnotationWithTool, GlobalAnnotation } from '@/context/annotation.context';
import { getGlobalAnnotations, getSortedImageAnnotations, useAnnotatorStoreShallow } from '@/store';
import { tooltipStyle } from '@/Toolbar';

import AsideAttributeItem, { AttributeAction, Header } from './AsideAttributeItem';

const Wrapper = styled.div<{ collapsed: boolean }>`
  flex-shrink: 0;
  height: calc(100vh - var(--offset-top));
  overflow: auto;
  display: flex;
  flex-direction: column;
  border-left: 1px solid rgba(235, 236, 240, 1);

  ${({ collapsed }) => (collapsed ? 'width: 0;' : 'width: 280px;')}
`;

const AttributeHeaderItem = styled.div<{ active: boolean }>`
  height: 100%;
  display: flex;
  padding: 0 0.5rem;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border-bottom: 2px solid transparent;

  ${({ active }) =>
    active &&
    css`
      color: var(--color-primary);
      border-bottom: 2px solid var(--color-primary);
    `}

  &:hover {
    color: var(--color-primary);
  }

  .attribute__status {
    font-size: 12px;
    color: #999;
  }
`;

const TabHeader = styled.div`
  display: flex;
  flex-shrink: 0;
  width: 100%;
  align-items: center;
  justify-content: space-around;
  height: 68px;
  border-bottom: #e5e5e5 1px solid;
`;

const VIRTUAL_ROW_HEIGHT = 38;
const VIRTUAL_OVERSCAN = 8;

const VirtualListViewport = styled.div`
  position: relative;
  width: 100%;
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
`;

const VirtualListSpacer = styled.div`
  position: relative;
  width: 100%;
`;

const VirtualRowSlot = styled.div`
  position: absolute;
  left: 0;
  right: 0;
  height: ${VIRTUAL_ROW_HEIGHT}px;
`;

const GroupRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-sizing: border-box;
  height: ${VIRTUAL_ROW_HEIGHT}px;
  padding: 0 1rem;
  cursor: pointer;
  user-select: none;
  font-size: 14px;
  border-bottom: 1px solid #f0f0f0;
  background-color: #fafafa;

  &:hover {
    background-color: #f5f5f5;
  }

  &:hover svg {
    opacity: 1;
  }
`;

const GroupTitle = styled.div`
  display: flex;
  align-items: center;
  gap: 0.375rem;
  min-width: 0;
  flex: 1;
`;

const GroupArrow = styled.span<{ collapsed: boolean }>`
  display: inline-block;
  font-size: 10px;
  color: #8c8c8c;
  transition: transform 0.15s ease;
  transform: rotate(${({ collapsed }) => (collapsed ? '0deg' : '90deg')});
`;

const GroupCount = styled.span`
  font-size: 12px;
  color: #999;
  flex-shrink: 0;
`;

const Content = styled.div<{ activeKey: HeaderType }>`
  padding: ${({ activeKey }) => (activeKey === 'label' ? '0' : '1rem 0')};
  flex: 1 auto;
  min-height: 0;
  overflow: ${({ activeKey }) => (activeKey === 'label' ? 'hidden' : 'auto')};
  display: flex;
  flex-direction: column;

  & > ${AttributeTreeWrapper} {
    display: ${({ activeKey }) => (activeKey === 'global' ? 'block' : 'none')};
  }

  & > ${VirtualListViewport} {
    display: ${({ activeKey }) => (activeKey === 'label' ? 'block' : 'none')};
  }
`;

type FlatVirtualRow =
  | {
      kind: 'group';
      key: string;
      label: string;
      labelText: string;
      count: number;
      annotations: AnnotationDataInUI[];
      collapsed: boolean;
    }
  | {
      kind: 'item';
      key: string;
      annotation: AnnotationDataInUI;
      labelText: string;
      color: string;
    };

const Footer = styled.div`
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 14px;
  border-top: 1px solid rgba(235, 236, 240, 1);
  cursor: pointer;

  &:hover {
    color: red;
  }

  /* disabled */
  &[aria-disabled='true'] {
    color: #999;
    cursor: not-allowed;
  }
`;

type HeaderType = 'global' | 'label';

interface ConfirmProps {
  title: string;
  onConfirm: () => void;
  onCancel?: () => void;
}

const Button = styled.button<{ primary?: boolean }>`
  border: 0;

  padding: 0.25rem 0.5rem;
  border-radius: 3px;
  cursor: pointer;

  ${({ primary }) =>
    primary &&
    css`
      background-color: var(--color-primary);
      color: #fff;
    `}
`;

function Confirm({ title, onConfirm, onCancel }: ConfirmProps) {
  const { t } = useTranslation();
  return (
    <FlexLayout flex="column" gap="1rem" padding=".5rem">
      <FlexLayout.Item>{title}</FlexLayout.Item>
      <FlexLayout.Item flex items="center" justify="space-between" gap=".5rem">
        <Button onClick={onCancel}>{t('cancel')}</Button>
        <Button primary onClick={onConfirm}>
          {t('ok')}
        </Button>
      </FlexLayout.Item>
    </FlexLayout>
  );
}

interface ClearActionProps {
  onClear: () => void;
  disabled?: boolean;
}

function ClearAction({ onClear, disabled }: ClearActionProps) {
  const [open, setOpen] = useState(false);
  // @ts-ignore
  const { t } = useTranslation();

  const handleConfirm = () => {
    onClear?.();
    setOpen(false);
  };

  return (
    <Tooltip
      visible={open}
      trigger="click"
      overlayStyle={tooltipStyle}
      overlay={
        <Confirm
          title={t('clearConfirm')}
          onConfirm={handleConfirm}
          onCancel={() => {
            setOpen(false);
          }}
        />
      }
      placement="top"
    >
      <Footer
        aria-disabled={disabled}
        onClick={() => {
          if (disabled) {
            return;
          }
          setOpen((pre) => !pre);
        }}
      >
        <DeleteIcon />
        &nbsp; {t('clear')}
      </Footer>
    </Tooltip>
  );
}

export function AttributePanel() {
  const {
    engine,
    globalToolConfig,
    config,
    labelMapping,
    preLabelMapping,
    currentSample,
    annotationsWithGlobal,
    allAnnotationsMapping,
    selectedAnnotationId,
    preAnnotationsWithGlobal,
    onAnnotationsChange,
    onAnnotationClear,
    disabled,
    collapsed,
  } = useAnnotatorStoreShallow((s) => ({
    engine: s.engine,
    globalToolConfig: s.globalToolConfig,
    config: s.config,
    labelMapping: s.labelMapping,
    preLabelMapping: s.preLabelMapping,
    currentSample: s.currentSample,
    annotationsWithGlobal: s.annotationsWithGlobal,
    allAnnotationsMapping: s.allAnnotationsMapping,
    selectedAnnotationId: s.selectedAnnotationId,
    preAnnotationsWithGlobal: s.preAnnotations,
    onAnnotationsChange: s.upsertAnnotations,
    onAnnotationClear: s.clearAnnotations,
    disabled: s.disabled,
    collapsed: s.attributePanelCollapsed,
  }));
  const [modified, setModified] = useState<boolean>(false);
  const sortedImageAnnotations = useMemo(
    () => getSortedImageAnnotations(annotationsWithGlobal),
    [annotationsWithGlobal],
  );
  const globalAnnotations = useMemo(() => getGlobalAnnotations(annotationsWithGlobal), [annotationsWithGlobal]);

  // @ts-ignore
  const { t } = useTranslation();

  const { imageAnnotationsGroup } = useMemo(() => {
    const imageAnnotationsGroupByLabel = new Map<string, AnnotationDataInUI[]>();

    for (const item of sortedImageAnnotations) {
      const label = item.label ?? 'noneAttribute';

      if (!imageAnnotationsGroupByLabel.has(label)) {
        imageAnnotationsGroupByLabel.set(label, []);
      }

      imageAnnotationsGroupByLabel?.get(label)?.push(item);
    }

    return {
      imageAnnotationsGroup: imageAnnotationsGroupByLabel,
    };
  }, [sortedImageAnnotations]);

  const globals = useMemo(() => {
    const _globals: (TextAttribute | EnumerableAttribute)[] = [];

    if (globalToolConfig.tag) {
      _globals.push(...globalToolConfig.tag);
    }

    if (globalToolConfig.text) {
      _globals.push(...globalToolConfig.text);
    }

    // 预标注的文本和分类需要跟用户配置合并且根据其value去重
    Object.values(preLabelMapping?.tag ?? {})?.forEach((item) => {
      if (!_globals.some((innerItem) => innerItem.value === item.value)) {
        _globals.push({ ...item, disabled: true } as EnumerableAttribute);
      }
    });

    Object.values(preLabelMapping?.text ?? {})?.forEach((item) => {
      if (!_globals.some((innerItem) => innerItem.value === item.value)) {
        _globals.push({ ...item, disabled: true } as TextAttribute);
      }
    });

    return _globals;
  }, [globalToolConfig.tag, globalToolConfig.text, preLabelMapping?.tag, preLabelMapping?.text]);

  const flatGlobalTagAnnotations = useMemo(() => {
    const result = [...globalAnnotations];

    if (globalAnnotations.length === 0 && !modified) {
      [preAnnotationsWithGlobal?.tag, preAnnotationsWithGlobal?.text].forEach((values) => {
        if (values) {
          result.push(...(values as GlobalAnnotation[]));
        }
      });
    }

    return result;
  }, [globalAnnotations, preAnnotationsWithGlobal?.tag, preAnnotationsWithGlobal?.text, modified]);

  const titles = useMemo(() => {
    const _titles = [];
    // 将文本描述和标签分类合并成全局配置
    if (
      globalToolConfig?.tag ||
      globalToolConfig?.text ||
      Object.keys(preLabelMapping.tag ?? {}).length ||
      Object.keys(preLabelMapping.text ?? {}).length
    ) {
      let isCompleted = false;

      const globalAnnotationMapping: Record<string, TextAnnotationEntity | TagAnnotationEntity> = {};

      globalAnnotations.forEach((item) => {
        const _key = Object.keys(item.value)[0];
        globalAnnotationMapping[_key] = item;
      });

      /** 如果所有的文本描述都是必填的，那么只要有一个不存在，那么就是未完成  */
      isCompleted = [...(globalToolConfig.text ?? []), ...(globalToolConfig.tag ?? [])]
        .filter((item) => item.required)
        .every((item) => globalAnnotationMapping[item.value]?.value?.[item.value]);

      _titles.push({
        title: t('global'),
        key: 'global' as const,
        subtitle: isCompleted ? t('done') : t('undone'),
      });
    }

    if (config?.line || config?.point || config?.polygon || config?.rect || config?.cuboid || config?.relation) {
      _titles.push({
        title: t('labels'),
        key: 'label' as const,
        subtitle: `${sortedImageAnnotations.length}${t('markCount')}`,
      });
    }

    return _titles;
  }, [
    t,
    globalToolConfig.tag,
    globalToolConfig.text,
    preLabelMapping.tag,
    preLabelMapping.text,
    config?.line,
    config?.point,
    config?.polygon,
    config?.rect,
    config?.cuboid,
    config?.relation,
    globalAnnotations,
    sortedImageAnnotations.length,
  ]);
  const [activeKey, setActiveKey] = useState<HeaderType>(globals.length === 0 ? 'label' : 'global');

  const handleOnChange = useCallback(
    (
      changedValues: Partial<Record<GlobalAnnotationType, Record<string, TextAnnotationEntity | TagAnnotationEntity>>>,
      values: Record<GlobalAnnotationType, Record<string, TextAnnotationEntity | TagAnnotationEntity>>,
    ) => {
      const newAnnotations: AnnotationWithTool[] = [];
      const existAnnotations: GlobalAnnotation[] = [];

      for (const type of Object.keys(changedValues)) {
        const annotationType = type as GlobalAnnotationType;
        const changedInnerValues = changedValues[type as GlobalAnnotationType] ?? {};
        const allInnerValues = values[annotationType] ?? [];
        for (const field of Object.keys(changedInnerValues)) {
          const item = allInnerValues[field];

          if (item.id && item.id in allAnnotationsMapping) {
            existAnnotations.push(item);
          } else {
            newAnnotations.push({
              id: item.id || uid(),
              type: annotationType,
              tool: annotationType,
              value: item.value,
            });
          }
        }
      }

      onAnnotationsChange([...existAnnotations, ...newAnnotations] as AnnotationWithTool[]);
    },
    [onAnnotationsChange, allAnnotationsMapping],
  );

  const handleClear = () => {
    if (!currentSample) {
      return;
    }

    setModified(true);

    onAnnotationClear();
    if (activeKey === 'label') {
      engine?.clearData();
    }
  };

  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);

  // 切换样本时重置折叠与滚动位置
  useEffect(() => {
    setCollapsedGroups(new Set());
    setScrollTop(0);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [currentSample?.id]);

  // 监听虚拟滚动视口高度
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) {
      return;
    }

    const updateHeight = () => {
      if (el.clientHeight > 0) {
        setViewportHeight(el.clientHeight);
      }
    };

    updateHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateHeight);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [activeKey, collapsed]);

  const toggleGroupCollapsed = useCallback((label: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) {
        next.delete(label);
      } else {
        next.add(label);
      }
      return next;
    });
  }, []);

  // 将分组头与展开的标注项扁平化，按固定行高进行虚拟化渲染（10,000+ 标注仅挂载 ~30 个 DOM 节点）
  const flatRows = useMemo<FlatVirtualRow[]>(() => {
    const rows: FlatVirtualRow[] = [];

    imageAnnotationsGroup.forEach((_annotations, label) => {
      const firstTool = _annotations[0].tool;
      const found = labelMapping[firstTool]?.[label] ?? preLabelMapping?.[firstTool]?.[label];
      const labelText = found ? found?.key ?? label : label;
      const isGroupCollapsed = collapsedGroups.has(label);

      rows.push({
        kind: 'group',
        key: `group:${label}`,
        label,
        labelText,
        count: _annotations.length,
        annotations: _annotations,
        collapsed: isGroupCollapsed,
      });

      if (!isGroupCollapsed) {
        for (let i = 0; i < _annotations.length; i++) {
          const item = _annotations[i];
          const labelOfAnnotation = labelMapping[item.tool]?.[label] ?? preLabelMapping?.[item.tool]?.[label];
          rows.push({
            kind: 'item',
            key: item.id,
            annotation: item,
            labelText: labelOfAnnotation?.key ?? item.label ?? DEFAULT_LABEL_TEXT,
            color: labelOfAnnotation?.color ?? DEFAULT_LABEL_COLOR,
          });
        }
      }
    });

    return rows;
  }, [imageAnnotationsGroup, labelMapping, preLabelMapping, collapsedGroups]);

  // 选中标注变化时自动滚动到可见区
  useEffect(() => {
    if (!selectedAnnotationId || activeKey !== 'label') {
      return;
    }

    const index = flatRows.findIndex((row) => row.kind === 'item' && row.annotation.id === selectedAnnotationId);
    if (index === -1 || !scrollRef.current) {
      return;
    }

    const el = scrollRef.current;
    const viewH = el.clientHeight > 0 ? el.clientHeight : viewportHeight;
    const rowTop = index * VIRTUAL_ROW_HEIGHT;
    const rowBottom = rowTop + VIRTUAL_ROW_HEIGHT;

    if (rowTop < el.scrollTop || rowBottom > el.scrollTop + viewH) {
      const nextTop = Math.max(0, rowTop - viewH / 2 + VIRTUAL_ROW_HEIGHT / 2);
      el.scrollTop = nextTop;
      setScrollTop(nextTop);
    }
  }, [selectedAnnotationId, flatRows, activeKey, viewportHeight]);

  const handleListScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const totalHeight = flatRows.length * VIRTUAL_ROW_HEIGHT;
  const effectiveViewportHeight = viewportHeight > 0 ? viewportHeight : 600;
  const startIndex = Math.max(0, Math.floor(scrollTop / VIRTUAL_ROW_HEIGHT) - VIRTUAL_OVERSCAN);
  const endIndex = Math.min(
    flatRows.length,
    Math.ceil((scrollTop + effectiveViewportHeight) / VIRTUAL_ROW_HEIGHT) + VIRTUAL_OVERSCAN,
  );
  const visibleRows = flatRows.slice(startIndex, endIndex);

  return (
    <Wrapper collapsed={collapsed}>
      <TabHeader className="attribute-header">
        {titles.map((item) => {
          return (
            <AttributeHeaderItem
              onClick={() => setActiveKey(item.key)}
              active={item.key === activeKey}
              key={item.key}
              className="attribute-header__item"
            >
              <div>{item.title}</div>
              <div className="attribute__status">{item.subtitle}</div>
            </AttributeHeaderItem>
          );
        })}
      </TabHeader>
      <Content activeKey={activeKey}>
        <AttributeTree disabled={disabled} data={flatGlobalTagAnnotations} config={globals} onChange={handleOnChange} />
        <VirtualListViewport ref={scrollRef} onScroll={handleListScroll} data-testid="attribute-virtual-list">
          <VirtualListSpacer style={{ height: `${totalHeight}px` }}>
            {visibleRows.map((row, idx) => {
              const rowIndex = startIndex + idx;
              const top = rowIndex * VIRTUAL_ROW_HEIGHT;

              if (row.kind === 'group') {
                return (
                  <VirtualRowSlot key={row.key} style={{ transform: `translateY(${top}px)` }}>
                    <GroupRow onClick={() => toggleGroupCollapsed(row.label)} data-testid="attribute-group-row">
                      <GroupTitle>
                        <GroupArrow collapsed={row.collapsed}>▸</GroupArrow>
                        <EllipsisText maxWidth={145} title={row.labelText}>
                          <div>{row.labelText}</div>
                        </EllipsisText>
                        <GroupCount>({row.count})</GroupCount>
                      </GroupTitle>
                      <Header onClick={(e) => e.stopPropagation()}>
                        <AttributeAction annotations={row.annotations} showEdit={false} />
                      </Header>
                    </GroupRow>
                  </VirtualRowSlot>
                );
              }

              return (
                <VirtualRowSlot key={row.key} style={{ transform: `translateY(${top}px)` }}>
                  <AsideAttributeItem
                    active={row.annotation.id === selectedAnnotationId}
                    order={row.annotation.order}
                    annotation={row.annotation}
                    labelText={row.labelText}
                    color={row.color}
                  />
                </VirtualRowSlot>
              );
            })}
          </VirtualListSpacer>
        </VirtualListViewport>
      </Content>
      <ClearAction onClear={handleClear} disabled={disabled} />
    </Wrapper>
  );
}
