import React from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Annotator as ImageAnnotatorClass } from '@labelu/image';

import { AttributePanel } from '../../AttributePanel';
import { bindEngineToStore } from '../bindEngineToStore';
import { AnnotatorStoreProvider, useAnnotatorStore } from '../context';
import { createAnnotatorStore } from '../createAnnotatorStore';
import {
  getGlobalAnnotations,
  getSortedImageAnnotations,
  selectCurrentLabels,
  selectSelectedAnnotation,
} from '../selectors';
import type { ImageSample } from '../../context/sample.context';

class SimpleEmitter {
  private map = new Map<string, Set<(...args: any[]) => void>>();

  on(event: string, fn: (...args: any[]) => void) {
    let set = this.map.get(event);
    if (!set) {
      set = new Set();
      this.map.set(event, set);
    }
    set.add(fn);
  }

  off(event: string, fn: (...args: any[]) => void) {
    this.map.get(event)?.delete(fn);
  }

  emit(event: string, ...args: any[]) {
    this.map.get(event)?.forEach((fn) => fn(...args));
  }

  listenerCount(event: string) {
    return this.map.get(event)?.size ?? 0;
  }
}

function createMockEngine() {
  const emitter = new SimpleEmitter();
  let activeToolName: any = 'rect';
  let dataByTool: Record<string, any[]> = { rect: [] };
  let selectedAnnotation: any = undefined;

  const engine = {
    get activeToolName() {
      return activeToolName;
    },
    set activeToolName(v: any) {
      activeToolName = v;
    },
    keyboard: { Shift: false },
    showOrder: true,
    on: vi.fn((event: string, fn: (...args: any[]) => void) => emitter.on(event, fn)),
    off: vi.fn((event: string, fn: (...args: any[]) => void) => emitter.off(event, fn)),
    emit: (event: string, ...args: any[]) => emitter.emit(event, ...args),
    listenerCount: (event: string) => emitter.listenerCount(event),
    getDataByTool: vi.fn(() => dataByTool),
    setMockDataByTool: (next: Record<string, any[]>) => {
      dataByTool = next;
    },
    clearData: vi.fn(),
    loadData: vi.fn(),
    setLabel: vi.fn(),
    setAttributes: vi.fn(),
    toggleAnnotationsVisibility: vi.fn(),
    getSelectedAnnotation: vi.fn(() => selectedAnnotation),
    setMockSelectedAnnotation: (ann: any) => {
      selectedAnnotation = ann;
    },
  };

  return engine;
}

const sampleA: ImageSample = {
  id: 'sample-a',
  url: 'https://example.com/a.jpg',
  data: {
    rect: [{ id: 'r1', order: 1, x: 10, y: 20, width: 100, height: 50, label: 'car' } as any],
    tag: [{ id: 't1', type: 'tag', value: { weather: ['sunny'] } } as any],
  },
};

const sampleB: ImageSample = {
  id: 'sample-b',
  url: 'https://example.com/b.jpg',
  data: {
    rect: [{ id: 'r2', order: 1, x: 0, y: 0, width: 30, height: 30, label: 'person' } as any],
  },
};

const baseConfig = {
  rect: {
    labels: [
      { key: '汽车', value: 'car', color: '#ff0000' },
      { key: '行人', value: 'person', color: '#00ff00', attributes: [{ key: '备注', value: 'note', type: 'string' }] },
    ],
  },
  polygon: {
    labels: [{ key: '道路', value: 'road', color: '#0000ff' }],
  },
} as any;

describe('createAnnotatorStore', () => {
  it('isolates state across multiple Annotator instances', () => {
    const storeA = createAnnotatorStore({
      samples: [sampleA],
      config: baseConfig,
      selectedTool: 'rect',
    });
    const storeB = createAnnotatorStore({
      samples: [sampleB],
      config: baseConfig,
      selectedTool: 'polygon',
    });

    storeA.getState().toggleAttributePanelCollapsed();
    storeA.getState().setOrderVisible(false);

    expect(storeA.getState().attributePanelCollapsed).toBe(true);
    expect(storeB.getState().attributePanelCollapsed).toBe(false);
    expect(storeA.getState().orderVisible).toBe(false);
    expect(storeB.getState().orderVisible).toBe(true);
    expect(storeA.getState().currentSample?.id).toBe('sample-a');
    expect(storeB.getState().currentSample?.id).toBe('sample-b');
    expect(selectCurrentLabels(storeA.getState()).map((l) => l.value)).toEqual(['car', 'person']);
    expect(selectCurrentLabels(storeB.getState()).map((l) => l.value)).toEqual(['road']);
  });

  it('tracks undo/redo across mixed image & global annotations and syncs engine', () => {
    const mockEngine = createMockEngine();
    const store = createAnnotatorStore({
      samples: [sampleA],
      config: baseConfig,
      selectedTool: 'rect',
    });
    store.getState().setEngine(mockEngine as unknown as ImageAnnotatorClass);

    expect(store.getState().canUndo).toBe(false);
    expect(store.getState().canRedo).toBe(false);
    expect(getSortedImageAnnotations(store.getState().annotationsWithGlobal)).toHaveLength(1);
    expect(getGlobalAnnotations(store.getState().annotationsWithGlobal)).toHaveLength(1);

    // 重复写入相同快照不应污染历史栈
    store.getState().upsertAnnotation({ ...sampleA.data.rect![0], tool: 'rect' } as any);
    expect(store.getState().canUndo).toBe(false);

    // 新增标注
    store.getState().upsertAnnotation({
      id: 'r-new',
      order: 2,
      x: 50,
      y: 60,
      width: 40,
      height: 40,
      label: 'person',
      tool: 'rect',
    } as any);

    expect(store.getState().canUndo).toBe(true);
    expect(getSortedImageAnnotations(store.getState().annotationsWithGlobal).map((a) => a.id)).toEqual(['r1', 'r-new']);

    // Undo 回退并写回引擎
    store.getState().undo();
    expect(store.getState().canUndo).toBe(false);
    expect(store.getState().canRedo).toBe(true);
    expect(getSortedImageAnnotations(store.getState().annotationsWithGlobal).map((a) => a.id)).toEqual(['r1']);
    expect(getGlobalAnnotations(store.getState().annotationsWithGlobal)).toHaveLength(1);
    expect(mockEngine.clearData).toHaveBeenCalledTimes(1);
    expect(mockEngine.loadData).toHaveBeenCalledWith('rect', [expect.objectContaining({ id: 'r1' })]);

    // Redo 前进并写回引擎
    store.getState().redo();
    expect(store.getState().canUndo).toBe(true);
    expect(store.getState().canRedo).toBe(false);
    expect(getSortedImageAnnotations(store.getState().annotationsWithGlobal).map((a) => a.id)).toEqual(['r1', 'r-new']);
  });

  it('syncs controlled props and resets history on sample change', () => {
    const store = createAnnotatorStore({
      samples: [sampleA, sampleB],
      editingSample: sampleA,
      config: baseConfig,
      selectedTool: 'rect',
    });

    store.getState().upsertAnnotation({ id: 'tmp', order: 2, tool: 'rect', x: 1, y: 2, width: 3, height: 4 } as any);
    expect(store.getState().canUndo).toBe(true);

    store.getState().syncFromProps({
      samples: [sampleA, sampleB],
      editingSample: sampleB,
      config: baseConfig,
      maxHistoryCount: 20,
      selectedTool: 'polygon',
      disabled: true,
    });

    expect(store.getState().currentSample?.id).toBe('sample-b');
    expect(store.getState().currentTool).toBe('polygon');
    expect(store.getState().disabled).toBe(true);
    expect(store.getState().canUndo).toBe(false);
    expect(getSortedImageAnnotations(store.getState().annotationsWithGlobal).map((a) => a.id)).toEqual(['r2']);
  });
});

describe('bindEngineToStore', () => {
  it('binds once, handles engine events without stale state, and unbinds cleanly', () => {
    const mockEngine = createMockEngine();
    const store = createAnnotatorStore({
      samples: [sampleA],
      config: baseConfig,
      selectedTool: 'rect',
    });
    store.getState().setEngine(mockEngine as unknown as ImageAnnotatorClass);

    const modalRef = {
      toggleVisibility: vi.fn(),
      setPosition: vi.fn(),
      getVisibility: vi.fn(() => false),
    };
    store.getState().setAttributeModalRef(modalRef as any);

    const onToolChange = vi.fn();
    const onLabelChange = vi.fn();
    const onError = vi.fn();
    const onLoad = vi.fn();

    const unbind = bindEngineToStore(mockEngine as unknown as ImageAnnotatorClass, store, () => ({
      onToolChange,
      onLabelChange,
      onError,
      onLoad,
    }));

    // 1. toolChange
    mockEngine.emit('toolChange', 'polygon');
    expect(store.getState().currentTool).toBe('polygon');
    expect(onToolChange).toHaveBeenCalledWith('polygon');

    // 2. labelChange (切换到有属性的标签)
    mockEngine.activeToolName = 'rect';
    mockEngine.setMockDataByTool({ rect: [...(sampleA.data.rect ?? [])] });
    mockEngine.emit('labelChange', 'person');
    expect(store.getState().selectedLabel?.value).toBe('person');
    expect(onLabelChange).toHaveBeenCalledWith('rect', expect.objectContaining({ value: 'person' }));
    // 数据未变，不应产生幽灵 undo 记录
    expect(store.getState().canUndo).toBe(false);

    // 3. add -> 同步数据 + 选中 + 自动打开属性框
    const added = { id: 'r-added', order: 2, x: 5, y: 5, width: 20, height: 20, label: 'person' };
    mockEngine.setMockDataByTool({ rect: [...(sampleA.data.rect ?? []), added] });
    mockEngine.setMockSelectedAnnotation(added);
    mockEngine.emit('add', [added], { pageX: 100, pageY: 200 } as MouseEvent);

    expect(store.getState().canUndo).toBe(true);
    expect(selectSelectedAnnotation(store.getState())?.id).toBe('r-added');
    expect(modalRef.toggleVisibility).toHaveBeenCalledWith(true);
    expect(modalRef.setPosition).toHaveBeenCalledWith({ x: 440, y: 210 });
    // 全局 tag 标注应保持完整
    expect(getGlobalAnnotations(store.getState().annotationsWithGlobal)).toHaveLength(1);

    // 4. delete -> 删除并清空选中态
    mockEngine.emit('delete', added);
    expect(selectSelectedAnnotation(store.getState())).toBeUndefined();
    expect(store.getState().annotationsWithGlobal['r-added']).toBeUndefined();

    // 5. error & load 透传
    mockEngine.emit('error', { type: 'rotate', message: 'cannot rotate' });
    mockEngine.emit('backgroundImageLoaded');
    expect(onError).toHaveBeenCalledWith({ type: 'rotate', message: 'cannot rotate' });
    expect(onLoad).toHaveBeenCalledWith(mockEngine);

    // 6. unbind 后所有监听器数量归零
    unbind();
    for (const event of [
      'toolChange',
      'labelChange',
      'add',
      'change',
      'delete',
      'relatedRelationDelete',
      'attributesChange',
      'select',
      'unselect',
      'rightClick',
      'error',
      'backgroundImageLoaded',
    ]) {
      expect(mockEngine.listenerCount(event)).toBe(0);
    }
  });
});

describe('AnnotatorStoreProvider fine-grained subscriptions', () => {
  it('prevents unrelated consumers (e.g. Footer reading only engine) from re-rendering on annotation/UI updates', () => {
    const store = createAnnotatorStore({
      samples: [sampleA],
      config: baseConfig,
      selectedTool: 'rect',
    });

    let footerRenderCount = 0;
    let collapsedRenderCount = 0;

    function FooterLike() {
      footerRenderCount += 1;
      const engine = useAnnotatorStore((s) => s.engine);
      return React.createElement('div', null, engine ? 'ready' : 'empty');
    }

    function PanelLike() {
      collapsedRenderCount += 1;
      const collapsed = useAnnotatorStore((s) => s.attributePanelCollapsed);
      return React.createElement('div', null, collapsed ? 'collapsed' : 'open');
    }

    render(
      React.createElement(
        AnnotatorStoreProvider,
        { store },
        React.createElement(FooterLike),
        React.createElement(PanelLike),
      ),
    );

    expect(footerRenderCount).toBe(1);
    expect(collapsedRenderCount).toBe(1);

    act(() => {
      store.getState().upsertAnnotation({
        id: 'r-extra',
        order: 2,
        x: 1,
        y: 2,
        width: 10,
        height: 10,
        label: 'car',
        tool: 'rect',
      } as any);
      store.getState().setCurrentTool('polygon');
      store.getState().setAttributeModalOpen(true);
      store.getState().toggleAttributePanelCollapsed();
    });

    // Footer 只订阅 engine，应保持 1 次渲染（零无关重渲染）
    expect(footerRenderCount).toBe(1);
    // Panel 订阅 attributePanelCollapsed，仅更新 1 次
    expect(collapsedRenderCount).toBe(2);
  });

  it('compares annotation mappings structurally without calling JSON.stringify', () => {
    const store = createAnnotatorStore({
      samples: [sampleA],
      config: baseConfig,
      selectedTool: 'rect',
    });

    const stringifySpy = vi.spyOn(JSON, 'stringify');

    // 写入数值完全等价的新对象引用，应命中结构相等而不产生幽灵历史记录，且不调用 JSON.stringify
    store.getState().upsertAnnotation({
      ...(sampleA.data.rect![0] as any),
      tool: 'rect',
    });
    expect(store.getState().canUndo).toBe(false);
    expect(stringifySpy).not.toHaveBeenCalled();

    // 修改坐标字段，应立即检测到差异并写入历史栈
    store.getState().upsertAnnotation({
      ...(sampleA.data.rect![0] as any),
      x: 999,
      tool: 'rect',
    });
    expect(store.getState().canUndo).toBe(true);
    expect(stringifySpy).not.toHaveBeenCalled();

    stringifySpy.mockRestore();
  });

  it('virtualizes AttributePanel DOM rows for 2,000 annotations and supports group collapse', () => {
    const manyRects = Array.from({ length: 2000 }, (_, i) => ({
      id: `bulk-${i}`,
      order: i + 1,
      x: (i % 50) * 20,
      y: Math.floor(i / 50) * 20,
      width: 15,
      height: 15,
      label: i % 2 === 0 ? 'car' : 'person',
    }));

    const bigSample: ImageSample = {
      id: 'sample-bulk',
      url: 'https://example.com/bulk.jpg',
      data: {
        rect: manyRects as any,
      },
    };

    const store = createAnnotatorStore({
      samples: [bigSample],
      editingSample: bigSample,
      config: baseConfig,
      selectedTool: 'rect',
    });

    const { queryAllByTestId } = render(
      React.createElement(AnnotatorStoreProvider, { store }, React.createElement(AttributePanel)),
    );

    const mountedItems = queryAllByTestId('aside-attribute-item');
    // 2,000 条标注通过虚拟列表裁剪后仅挂载可见窗口 + overscan（远少于 60 条）
    expect(mountedItems.length).toBeGreaterThan(0);
    expect(mountedItems.length).toBeLessThan(60);

    // 点击第一个分组头可折叠该分组
    const groupRows = queryAllByTestId('attribute-group-row');
    expect(groupRows.length).toBeGreaterThan(0);
    const beforeFirstText = mountedItems[0].textContent;
    fireEvent.click(groupRows[0]);
    const afterItems = queryAllByTestId('aside-attribute-item');
    expect(afterItems[0]?.textContent).not.toBe(beforeFirstText);
  });
});
