import { CodeOutlined, SettingOutlined } from '@ant-design/icons';
import { Annotator } from '@labelu/video-annotator-react';
import type { VideoAnnotationType } from '@labelu/video-react';
import type { AnnotatorProps, AudioAndVideoAnnotatorRef } from '@labelu/audio-annotator-react';
import type { TabsProps } from 'antd';
import { Button, Drawer, Form, Tabs } from 'antd';
import message from 'antd/es/message';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@labelu/i18n';

import FancyForm from '@/components/FancyForm';
import PlaygroundBar from '@/components/PlaygroundBar';
import ResultModal from '@/components/ResultModal';
import getVideoSegmentTemplate from '@/constant/templates/videoSegment.template';
import getVideoFrameTemplate from '@/constant/templates/videoFrame.template';
import getTagTemplate from '@/constant/templates/tag.template';
import getTextTemplate from '@/constant/templates/text.template';
import { getVideoExamplePreAnnotation, getVideoPresets } from '@/constant/presets/video.presets';

function videoConfigToFormValues(cfg: NonNullable<AnnotatorProps['config']>) {
  return {
    tools: {
      segment: {
        tool: 'videoSegmentTool',
        config: {
          attributes: cfg.segment ?? [],
        },
      },
      frame: {
        tool: 'videoFrameTool',
        config: {
          attributes: cfg.frame ?? [],
        },
      },
      tag: {
        tool: 'tagTool',
        config: {
          textConfigurable: false,
          attributes: cfg.tag ?? [],
        },
      },
      text: {
        tool: 'textTool',
        config: {
          textConfigurable: false,
          attributes: cfg.text ?? [],
        },
      },
    },
  };
}

function formValuesToVideoConfig(
  values: any,
  prev: NonNullable<AnnotatorProps['config']>,
): NonNullable<AnnotatorProps['config']> {
  const tagAttributes = values?.tools?.tag?.config?.attributes ?? prev.tag;
  const textAttributes = values?.tools?.text?.config?.attributes ?? prev.text;

  return {
    segment: values?.tools?.segment?.config?.attributes ?? prev.segment ?? [],
    frame: values?.tools?.frame?.config?.attributes ?? prev.frame ?? [],
    tag: Array.isArray(tagAttributes) && tagAttributes.length > 0 ? tagAttributes : undefined,
    text: Array.isArray(textAttributes) && textAttributes.length > 0 ? textAttributes : undefined,
  };
}

export default function VideoPage() {
  const annotatorRef = useRef<AudioAndVideoAnnotatorRef>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const [editingType] = useState<VideoAnnotationType>('segment');
  const { t } = useTranslation();
  const [form] = Form.useForm();

  const presets = useMemo(() => getVideoPresets(t), [t]);
  const [activePresetId, setActivePresetId] = useState<string>('action-keyframes');
  const [customConfig, setCustomConfig] = useState<NonNullable<AnnotatorProps['config']> | null>(null);
  const [localSamples, setLocalSamples] = useState<AnnotatorProps['samples']>([]);
  const [editingSample, setEditingSample] = useState<AnnotatorProps['editingSample']>(undefined);
  const [customPreAnnotations, setCustomPreAnnotations] = useState<
    AnnotatorProps['preAnnotations'] | null | undefined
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
    return activePreset.preAnnotationLabels ?? effectiveConfig;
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
    const sample = {
      id: `local-video-${Date.now()}`,
      name: file.name,
      url: objectUrl,
      data: {},
    };
    setLocalSamples((prev) => [sample, ...prev]);
    setEditingSample(sample);
    setCustomPreAnnotations(null);
  }, []);

  const handleApplyPreAnnotation = useCallback((parsed: Record<string, any>) => {
    const current = annotatorRef.current?.getSample();
    if (current) {
      setEditingSample({ ...current, data: {} });
    }
    setCustomPreAnnotations(parsed as AnnotatorProps['preAnnotations']);
    setAnnotatorRevision((rev) => rev + 1);
  }, []);

  const handleClearPreAnnotations = useCallback(() => {
    setCustomPreAnnotations(null);
    setAnnotatorRevision((rev) => rev + 1);
    message.info(t('playground.preAnnotationCleared'));
  }, [t]);

  const showDrawer = useCallback(() => {
    form.setFieldsValue(videoConfigToFormValues(effectiveConfig));
    setConfigOpen(true);
  }, [effectiveConfig, form]);

  const items: TabsProps['items'] = useMemo(
    () => [
      {
        key: 'segment',
        label: t('segment'),
        forceRender: true,
        children: <FancyForm template={getVideoSegmentTemplate(t)} name={['tools', 'segment']} />,
      },
      {
        key: 'frame',
        label: t('timestamp'),
        forceRender: true,
        children: <FancyForm template={getVideoFrameTemplate(t)} name={['tools', 'frame']} />,
      },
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
    [t],
  );

  const showResult = useCallback(() => {
    const annotations = annotatorRef.current?.getAnnotations();
    setResult(() => ({
      ...annotations,
    }));
    setResultOpen(true);
  }, []);

  const onClose = () => {
    form.validateFields().then(() => {
      setConfigOpen(false);
      form.submit();
    });
  };

  const onFinish = (values: any) => {
    setCustomConfig(formValuesToVideoConfig(values, effectiveConfig));
  };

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

  const initialValues = useMemo(() => videoConfigToFormValues(effectiveConfig), [effectiveConfig]);
  const examplePreAnnotation = useMemo(() => getVideoExamplePreAnnotation(), []);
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
        accept="video/*"
        mediaKind="video"
        onLocalFile={handleLocalFile}
        shortcutHint={t('playground.hint.video')}
        hasPreAnnotations={Boolean(activePreAnnotations && Object.keys(activePreAnnotations).length > 0)}
        onClearPreAnnotations={handleClearPreAnnotations}
      />
      <Annotator
        key={`${activePreset.id}-${annotatorRevision}`}
        toolbarRight={toolbarRight}
        primaryColor={'#1890ff'}
        samples={allSamples}
        editingSample={currentEditingSample}
        offsetTop={196}
        ref={annotatorRef}
        type={editingType}
        config={effectiveConfig}
        preAnnotations={activePreAnnotations}
        preAnnotationLabels={activePreAnnotationLabels}
      />
      <Drawer width={500} title={t('annotationConfig')} onClose={onClose} open={configOpen}>
        <Form
          key={activePreset.id}
          form={form}
          layout="vertical"
          onFinish={onFinish}
          initialValues={initialValues}
        >
          <Tabs items={items} />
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
