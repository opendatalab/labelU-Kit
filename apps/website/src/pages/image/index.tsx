import { CodeOutlined, SettingOutlined } from '@ant-design/icons';
import type { AnnotatorRef, ImageAnnotatorProps, InteractivePromptHandler } from '@labelu/image-annotator-react';
import { Annotator as ImageAnnotator } from '@labelu/image-annotator-react';
import type { Annotator, ToolName } from '@labelu/image';
import { TOOL_NAMES } from '@labelu/image';
import type { TabsProps } from 'antd';
import { Button, Drawer, Form, Tabs } from 'antd';
import message from 'antd/es/message';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@labelu/i18n';

import getLineTemplate from '@/constant/templates/line.template';
import getRectTemplate from '@/constant/templates/rect.template';
import getPolygonTemplate from '@/constant/templates/polygon.template';
import getPointTemplate from '@/constant/templates/point.template';
import getCuboidTemplate from '@/constant/templates/cuboid.template';
import getRelationTemplate from '@/constant/templates/relation.template';
import getTagTemplate from '@/constant/templates/tag.template';
import getTextTemplate from '@/constant/templates/text.template';
import { getImageExamplePreAnnotation, getImagePresets } from '@/constant/presets/image.presets';
import FancyForm from '@/components/FancyForm';
import { add } from '@/components/FancyInput';
import { FancyAttributeList } from '@/components/CustomFancy/ListAttribute.fancy';
import { FancyCategoryAttribute } from '@/components/CustomFancy/CategoryAttribute.fancy';
import PlaygroundBar from '@/components/PlaygroundBar';
import ResultModal from '@/components/ResultModal';

add('list-attribute', FancyAttributeList);
add('category-attribute', FancyCategoryAttribute);

const templateFactories: Record<ToolName, (t: (key: string) => string) => any> = {
  line: getLineTemplate,
  rect: getRectTemplate,
  polygon: getPolygonTemplate,
  point: getPointTemplate,
  cuboid: getCuboidTemplate,
  relation: getRelationTemplate,
};

function sdkConfigToFormValues(sdkConfig: Record<string, any>) {
  const tools: Record<string, any> = {};

  if (sdkConfig.point) {
    tools.point = {
      tool: 'pointTool',
      config: {
        attributeConfigurable: true,
        upperLimit: sdkConfig.point?.maxPointAmount ?? 100,
        attributes: sdkConfig.point?.labels ?? [],
      },
    };
  }
  if (sdkConfig.line) {
    tools.line = {
      tool: 'lineTool',
      config: {
        attributeConfigurable: true,
        lineType: sdkConfig.line?.lineType === 'spline' ? 1 : 0,
        lowerLimitPointNum: sdkConfig.line?.minPointAmount ?? 2,
        upperLimitPointNum: sdkConfig.line?.maxPointAmount ?? 100,
        edgeAdsorption: Boolean(sdkConfig.line?.edgeAdsorptive),
        attributes: sdkConfig.line?.labels ?? [],
      },
    };
  }
  if (sdkConfig.rect) {
    tools.rect = {
      tool: 'rectTool',
      config: {
        attributeConfigurable: true,
        minWidth: sdkConfig.rect?.minWidth ?? 1,
        minHeight: sdkConfig.rect?.minHeight ?? 1,
        attributes: sdkConfig.rect?.labels ?? [],
      },
    };
  }
  if (sdkConfig.polygon) {
    tools.polygon = {
      tool: 'polygonTool',
      config: {
        attributeConfigurable: true,
        lineType: sdkConfig.polygon?.lineType === 'spline' ? 1 : 0,
        lowerLimitPointNum: sdkConfig.polygon?.minPointAmount ?? 3,
        upperLimitPointNum: sdkConfig.polygon?.maxPointAmount ?? 100,
        edgeAdsorption: Boolean(sdkConfig.polygon?.edgeAdsorptive),
        attributes: sdkConfig.polygon?.labels ?? [],
      },
    };
  }
  if (sdkConfig.cuboid) {
    tools.cuboid = {
      tool: 'cuboidTool',
      config: {
        attributes: sdkConfig.cuboid?.labels ?? [],
      },
    };
  }
  if (sdkConfig.relation) {
    tools.relation = {
      tool: 'relationTool',
      config: {
        attributes: sdkConfig.relation?.labels ?? [],
      },
    };
  }

  tools.tag = {
    tool: 'tagTool',
    config: {
      textConfigurable: false,
      attributes: sdkConfig.tag ?? [],
    },
  };
  tools.text = {
    tool: 'textTool',
    config: {
      textConfigurable: false,
      attributes: sdkConfig.text ?? [],
    },
  };

  return { tools };
}

function formValuesToSdkConfig(values: any, prevConfig: Record<string, any>) {
  const tools = values?.tools ?? {};
  const next: Record<string, any> = {};

  if (prevConfig.point || tools.point) {
    next.point = {
      maxPointAmount: tools.point?.config?.upperLimit ?? prevConfig.point?.maxPointAmount ?? 100,
      labels: tools.point?.config?.attributes ?? prevConfig.point?.labels ?? [],
    };
  }
  if (prevConfig.line || tools.line) {
    next.line = {
      lineType: tools.line?.config?.lineType === 1 ? ('spline' as const) : ('line' as const),
      minPointAmount: tools.line?.config?.lowerLimitPointNum ?? prevConfig.line?.minPointAmount ?? 2,
      maxPointAmount: tools.line?.config?.upperLimitPointNum ?? prevConfig.line?.maxPointAmount ?? 100,
      edgeAdsorptive: Boolean(tools.line?.config?.edgeAdsorption),
      labels: tools.line?.config?.attributes ?? prevConfig.line?.labels ?? [],
    };
  }
  if (prevConfig.rect || tools.rect) {
    next.rect = {
      minWidth: tools.rect?.config?.minWidth ?? prevConfig.rect?.minWidth ?? 1,
      minHeight: tools.rect?.config?.minHeight ?? prevConfig.rect?.minHeight ?? 1,
      labels: tools.rect?.config?.attributes ?? prevConfig.rect?.labels ?? [],
    };
  }
  if (prevConfig.polygon || tools.polygon) {
    next.polygon = {
      lineType: tools.polygon?.config?.lineType === 1 ? ('spline' as const) : ('line' as const),
      minPointAmount: tools.polygon?.config?.lowerLimitPointNum ?? prevConfig.polygon?.minPointAmount ?? 3,
      maxPointAmount: tools.polygon?.config?.upperLimitPointNum ?? prevConfig.polygon?.maxPointAmount ?? 100,
      edgeAdsorptive: Boolean(tools.polygon?.config?.edgeAdsorption),
      labels: tools.polygon?.config?.attributes ?? prevConfig.polygon?.labels ?? [],
    };
  }
  if (prevConfig.cuboid || tools.cuboid) {
    next.cuboid = {
      labels: tools.cuboid?.config?.attributes ?? prevConfig.cuboid?.labels ?? [],
    };
  }
  if (prevConfig.relation || tools.relation) {
    next.relation = {
      labels: tools.relation?.config?.attributes ?? prevConfig.relation?.labels ?? [],
    };
  }

  const tagAttributes = tools.tag?.config?.attributes ?? prevConfig.tag;
  if (Array.isArray(tagAttributes) && tagAttributes.length > 0) {
    next.tag = tagAttributes;
  }

  const textAttributes = tools.text?.config?.attributes ?? prevConfig.text;
  if (Array.isArray(textAttributes) && textAttributes.length > 0) {
    next.text = textAttributes;
  }

  return next;
}

function configToPreAnnotationLabels(cfg: Record<string, any>): ImageAnnotatorProps['preAnnotationLabels'] {
  const labels: Record<string, any> = {};
  TOOL_NAMES.forEach((tool) => {
    if (cfg?.[tool]?.labels?.length) {
      labels[tool] = cfg[tool].labels;
    }
  });
  if (cfg?.tag?.length) {
    labels.tag = cfg.tag;
  }
  if (cfg?.text?.length) {
    labels.text = cfg.text;
  }
  return labels;
}

function orderImageAnnotationsForLoad(raw: Record<string, any>) {
  // Ensure geometric tools load before `relation` so sourceId/targetId resolve
  const ordered: Record<string, any> = {};
  const priority = ['rect', 'polygon', 'line', 'point', 'cuboid', 'relation', 'tag', 'text'];
  priority.forEach((key) => {
    if (key in raw) {
      ordered[key] = raw[key];
    }
  });
  Object.keys(raw).forEach((key) => {
    if (!(key in ordered)) {
      ordered[key] = raw[key];
    }
  });
  return ordered;
}

/**
 * Lightweight client-side mock SAM / interactive prompt handler for the static Playground preview.
 * Generates an organic polygon (or rect when polygon tool is disabled) from positive/negative clicks or box drags.
 */
function buildMockInteractiveCandidates(
  req: Parameters<InteractivePromptHandler>[0],
  preferRect: boolean,
): ReturnType<InteractivePromptHandler> {
  return new Promise((resolve) => {
    setTimeout(() => {
      const { points, box, imageMeta, activeLabel } = req;
      const imgW = imageMeta.width || 1280;
      const imgH = imageMeta.height || 800;
      const clampX = (x: number) => Math.max(2, Math.min(imgW - 2, x));
      const clampY = (y: number) => Math.max(2, Math.min(imgH - 2, y));

      const positives = points.filter((p) => p.label === 1);
      const negatives = points.filter((p) => p.label === 0);

      let cx = imgW / 2;
      let cy = imgH / 2;
      let rx = Math.max(40, imgW * 0.06);
      let ry = Math.max(40, imgH * 0.06);

      if (box) {
        cx = (box.x1 + box.x2) / 2;
        cy = (box.y1 + box.y2) / 2;
        rx = Math.max(16, Math.abs(box.x2 - box.x1) * 0.46);
        ry = Math.max(16, Math.abs(box.y2 - box.y1) * 0.46);
      } else if (positives.length > 0) {
        cx = positives.reduce((acc, p) => acc + p.x, 0) / positives.length;
        cy = positives.reduce((acc, p) => acc + p.y, 0) / positives.length;
        if (positives.length > 1) {
          const maxDx = Math.max(...positives.map((p) => Math.abs(p.x - cx)));
          const maxDy = Math.max(...positives.map((p) => Math.abs(p.y - cy)));
          rx = Math.max(rx, maxDx + 32);
          ry = Math.max(ry, maxDy + 32);
        }
      }

      if (preferRect) {
        const x1 = clampX(cx - rx);
        const y1 = clampY(cy - ry);
        const x2 = clampX(cx + rx);
        const y2 = clampY(cy + ry);
        resolve([
          {
            tool: 'rect',
            label: activeLabel?.value,
            score: box ? 0.95 : Math.min(0.97, 0.88 + positives.length * 0.02),
            x: x1,
            y: y1,
            width: Math.max(8, x2 - x1),
            height: Math.max(8, y2 - y1),
          },
        ]);
        return;
      }

      const vertexCount = 16;
      const contour: { x: number; y: number }[] = [];
      for (let i = 0; i < vertexCount; i++) {
        const angle = (i / vertexCount) * Math.PI * 2;
        const wobble = 1 + 0.06 * Math.sin(angle * 3 + 0.7);
        let vx = cx + Math.cos(angle) * rx * wobble;
        let vy = cy + Math.sin(angle) * ry * wobble;

        // Pull contour cleanly away from any negative points
        for (const neg of negatives) {
          const dist = Math.hypot(vx - neg.x, vy - neg.y);
          const minClear = 26;
          if (dist < minClear) {
            const pull = (minClear - dist) / minClear;
            vx = vx + (cx - vx) * pull * 0.55;
            vy = vy + (cy - vy) * pull * 0.55;
          }
        }

        contour.push({
          x: Math.round(clampX(vx) * 10) / 10,
          y: Math.round(clampY(vy) * 10) / 10,
        });
      }

      resolve([
        {
          tool: 'polygon',
          label: activeLabel?.value,
          score: box ? 0.95 : Math.min(0.97, 0.89 + positives.length * 0.02),
          points: contour,
        },
      ]);
    }, 160);
  });
}

export default function ImagePage() {
  const annotatorRef = useRef<AnnotatorRef>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const { t } = useTranslation();
  const [form] = Form.useForm();

  const presets = useMemo(() => getImagePresets(t), [t]);
  const [activePresetId, setActivePresetId] = useState<string>('multi-tool');
  const [customConfig, setCustomConfig] = useState<Record<string, any> | null>(null);
  const [localSamples, setLocalSamples] = useState<NonNullable<ImageAnnotatorProps['samples']>>([]);
  const [editingSample, setEditingSample] = useState<ImageAnnotatorProps['editingSample']>(undefined);
  const [customPreAnnotations, setCustomPreAnnotations] = useState<
    ImageAnnotatorProps['preAnnotations'] | null | undefined
  >(undefined);
  const [annotatorRevision, setAnnotatorRevision] = useState(0);

  const [configOpen, setConfigOpen] = useState(false);
  const [resultOpen, setResultOpen] = useState(false);
  const [result, setResult] = useState<Record<string, any>>({});

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const activePreset = useMemo(
    () => presets.find((item) => item.id === activePresetId) ?? presets[0],
    [presets, activePresetId],
  );

  const effectiveConfig = useMemo(
    () => customConfig ?? activePreset.config,
    [customConfig, activePreset.config],
  );

  const allSamples = useMemo(
    () => [...localSamples, ...activePreset.samples],
    [localSamples, activePreset.samples],
  );

  const currentEditingSample = useMemo(
    () => editingSample ?? activePreset.samples[0],
    [editingSample, activePreset.samples],
  );

  const activePreAnnotations = useMemo(() => {
    if (customPreAnnotations === null) {
      return undefined;
    }
    if (customPreAnnotations !== undefined) {
      return customPreAnnotations;
    }
    return activePreset.preAnnotations;
  }, [customPreAnnotations, activePreset.preAnnotations]);

  const activePreAnnotationLabels = useMemo(() => {
    if (!activePreAnnotations) {
      return undefined;
    }
    return activePreset.preAnnotationLabels ?? configToPreAnnotationLabels(effectiveConfig);
  }, [activePreAnnotations, activePreset.preAnnotationLabels, effectiveConfig]);

  const handlePresetChange = useCallback((presetId: string) => {
    setActivePresetId(presetId);
    setCustomConfig(null);
    setEditingSample(undefined);
    setCustomPreAnnotations(undefined);
    setAnnotatorRevision((rev) => rev + 1);
  }, []);

  const handleLocalFile = useCallback((file: File) => {
    const objectUrl = URL.createObjectURL(file);
    objectUrlsRef.current.push(objectUrl);

    const img = new Image();
    const finalizeSample = (width?: number, height?: number) => {
      const sample = {
        id: `local-image-${Date.now()}`,
        name: file.name,
        url: objectUrl,
        meta: {
          width: width || undefined,
          height: height || undefined,
          rotate: 0,
        },
        data: {},
      };
      setLocalSamples((prev) => [sample, ...prev]);
      setEditingSample(sample);
      setCustomPreAnnotations(null);
    };

    img.onload = () => finalizeSample(img.naturalWidth, img.naturalHeight);
    img.onerror = () => finalizeSample();
    img.src = objectUrl;
  }, []);

  const handleApplyPreAnnotation = useCallback((parsed: Record<string, any>) => {
    const current = annotatorRef.current?.getSample();
    if (current) {
      setEditingSample({ ...current, data: {} });
    }
    setCustomPreAnnotations(orderImageAnnotationsForLoad(parsed) as ImageAnnotatorProps['preAnnotations']);
    setAnnotatorRevision((rev) => rev + 1);
  }, []);

  const handleClearPreAnnotations = useCallback(() => {
    setCustomPreAnnotations(null);
    setAnnotatorRevision((rev) => rev + 1);
    message.info(t('playground.preAnnotationCleared'));
  }, [t]);

  const showDrawer = useCallback(() => {
    form.setFieldsValue(sdkConfigToFormValues(effectiveConfig));
    setConfigOpen(true);
  }, [effectiveConfig, form]);

  const onClose = () => {
    form.validateFields().then(() => {
      setConfigOpen(false);
      form.submit();
    });
  };

  const onFinish = (values: any) => {
    setCustomConfig(formValuesToSdkConfig(values, effectiveConfig));
  };

  const toolNameMapping = useMemo<Record<ToolName, string>>(
    () => ({
      line: t('line'),
      rect: t('rect'),
      polygon: t('polygon'),
      point: t('point'),
      cuboid: t('cuboid'),
      relation: t('relation'),
    }),
    [t],
  );

  const activeToolNames = useMemo(
    () => TOOL_NAMES.filter((tool) => Boolean(effectiveConfig?.[tool])),
    [effectiveConfig],
  );

  const drawerItems: TabsProps['items'] = useMemo(
    () => [
      ...activeToolNames.map((item) => ({
        key: item,
        label: toolNameMapping[item],
        forceRender: true,
        children: <FancyForm template={templateFactories[item](t)} name={['tools', item]} />,
      })),
      {
        key: 'tag',
        label: t('tag'),
        forceRender: true,
        children: <FancyForm template={getTagTemplate(t)} name={['tools', 'tag']} />,
      },
      {
        key: 'text',
        label: t('textDescription'),
        forceRender: true,
        children: <FancyForm template={getTextTemplate(t)} name={['tools', 'text']} />,
      },
    ],
    [activeToolNames, t, toolNameMapping],
  );

  const onError = useCallback((err: any) => {
    message.error(err.message);
  }, []);

  const onLoad = useCallback((engine: Annotator) => {
    const updateSampleData = () => {
      setResult(() => ({
        ...annotatorRef.current?.getAnnotations(),
      }));
    };
    engine.on('add', updateSampleData);
    engine.on('change', updateSampleData);
    engine.on('labelChange', updateSampleData);
  }, []);

  const handleInteractivePrompt = useCallback<InteractivePromptHandler>(
    (req) => {
      const preferRect = !effectiveConfig?.polygon && Boolean(effectiveConfig?.rect);
      return buildMockInteractiveCandidates(req, preferRect);
    },
    [effectiveConfig?.polygon, effectiveConfig?.rect],
  );

  const showResult = useCallback(() => {
    const imageAnnotations = annotatorRef.current?.getAnnotations();
    setResult(() => ({
      ...imageAnnotations,
    }));
    setResultOpen(true);
  }, []);

  const toolbarRight = useMemo(() => {
    return (
      <div className="flex items-center gap-2">
        <Button type="primary" icon={<CodeOutlined rev={undefined} />} onClick={showResult}>
          {t('annotationResult')}
        </Button>
        <Button icon={<SettingOutlined rev={undefined} />} onClick={showDrawer} />
      </div>
    );
  }, [t, showDrawer, showResult]);

  const initialValues = useMemo(() => sdkConfigToFormValues(effectiveConfig), [effectiveConfig]);
  const examplePreAnnotation = useMemo(() => getImageExamplePreAnnotation(), []);
  const presetOptions = useMemo(
    () => presets.map(({ id, label, description }) => ({ id, label, description })),
    [presets],
  );

  return (
    <>
      <PlaygroundBar
        presets={presetOptions}
        activePresetId={activePreset.id}
        onPresetChange={handlePresetChange}
        accept="image/*"
        mediaKind="image"
        onLocalFile={handleLocalFile}
        shortcutHint={t('playground.hint.image')}
        hasPreAnnotations={Boolean(activePreAnnotations && Object.keys(activePreAnnotations).length > 0)}
        onClearPreAnnotations={handleClearPreAnnotations}
      />
      <ImageAnnotator
        key={`${activePreset.id}-${annotatorRevision}`}
        toolbarRight={toolbarRight}
        primaryColor={'#0d53de'}
        samples={allSamples}
        ref={annotatorRef}
        offsetTop={188}
        editingSample={currentEditingSample}
        config={effectiveConfig}
        preAnnotations={activePreAnnotations}
        preAnnotationLabels={activePreAnnotationLabels}
        onInteractivePrompt={handleInteractivePrompt}
        onLoad={onLoad}
        onError={onError}
      />
      <Drawer width={500} title={t('annotationConfig')} onClose={onClose} open={configOpen}>
        <Form
          key={activePreset.id}
          form={form}
          layout="vertical"
          onFinish={onFinish}
          initialValues={initialValues}
        >
          <Tabs items={drawerItems} />
        </Form>
      </Drawer>
      <ResultModal
        open={resultOpen}
        onClose={() => setResultOpen(false)}
        result={result}
        sampleName={annotatorRef.current?.getSample()?.name || currentEditingSample?.name}
        examplePreAnnotation={examplePreAnnotation}
        hasPreAnnotations={Boolean(activePreAnnotations && Object.keys(activePreAnnotations).length > 0)}
        onApplyPreAnnotation={handleApplyPreAnnotation}
        onClearPreAnnotation={handleClearPreAnnotations}
      />
    </>
  );
}
