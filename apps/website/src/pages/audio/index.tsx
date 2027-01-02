import { Annotator } from '@labelu/audio-annotator-react';
import type { AudioAndVideoAnnotatorRef } from '@labelu/audio-annotator-react';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import type { TabsProps } from 'antd';
import { Button, Drawer, Form, Modal, Tabs } from 'antd';
import { useCallback, useMemo, useRef, useState } from 'react';
import { CodeOutlined, SettingOutlined } from '@ant-design/icons';
import message from 'antd/es/message';
import { useTranslation } from '@labelu/i18n';

import FancyForm from '@/components/FancyForm';
import getAudioSegmentTemplate from '@/constant/templates/audioSegment.template';
import getAudioFrameTemplate from '@/constant/templates/audioFrame.template';

const defaultConfig = {
  segment: [
    {
      color: '#e600ff',
      key: '老人说话',
      value: 'the_old_man_is_talking',
    },
  ],
  frame: [
    {
      color: '#40ff00',
      key: '妈妈开始生气',
      value: 'mom_is_getting_upset',
    },
  ],
};

const defaultSamples = [
  {
    id: 'audio-segment',
    url: import.meta.env.BASE_URL + 'audio-segment.mp3',
    name: 'audio-segment',
    data: {
      segment: [
        { id: '1', start: 5.496299, end: 8.477484, label: 'the_old_man_is_talking', type: 'segment', order: 1 },
        {
          id: '4rsakqmt9zt',
          type: 'segment',
          start: 9.952124,
          end: 19.653833,
          order: 2,
          label: 'the_old_man_is_talking',
        },
        {
          id: 'go8t24wjfbe',
          type: 'segment',
          start: 27.304808,
          end: 36.858098,
          order: 3,
          label: 'the_old_man_is_talking',
        },
      ],
    },
  },
  {
    id: 'audio-frame',
    url: import.meta.env.BASE_URL + 'audio-frame.m4a',
    name: 'audio-frame',
    data: {
      frame: [{ id: 'wo2tiebj64e', type: 'frame', time: 5.2, label: 'mom_is_getting_upset', order: 3 }],
    },
  },
];

function audioConfigToFormValues(cfg: typeof defaultConfig) {
  return {
    tools: {
      segment: {
        tool: 'audioSegmentTool',
        config: {
          attributes: cfg.segment ?? [],
        },
      },
      frame: {
        tool: 'audioFrameTool',
        config: {
          attributes: cfg.frame ?? [],
        },
      },
    },
  };
}

function formValuesToAudioConfig(values: any, prev: typeof defaultConfig) {
  return {
    segment: values?.tools?.segment?.config?.attributes ?? prev.segment ?? [],
    frame: values?.tools?.frame?.config?.attributes ?? prev.frame ?? [],
  };
}

export default function AudioPage() {
  const annotatorRef = useRef<AudioAndVideoAnnotatorRef>(null);
  const [editingType] = useState<any>('segment');
  const { t } = useTranslation();

  const [configOpen, setConfigOpen] = useState(false);
  const [resultOpen, setResultOpen] = useState(false);
  const [config, setConfig] = useState(defaultConfig);
  const [form] = Form.useForm();
  const [result, setResult] = useState<any>({});

  const showDrawer = useCallback(() => {
    form.setFieldsValue(audioConfigToFormValues(config));
    setConfigOpen(true);
  }, [config, form]);

  const items: TabsProps['items'] = useMemo(
    () => [
      {
        key: 'segment',
        label: t('segment'),
        forceRender: true,
        children: <FancyForm template={getAudioSegmentTemplate(t)} name={['tools', 'segment']} />,
      },
      {
        key: 'frame',
        label: t('timestamp'),
        forceRender: true,
        children: <FancyForm template={getAudioFrameTemplate(t)} name={['tools', 'frame']} />,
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
    setConfig((prev) => formValuesToAudioConfig(values, prev));
  };

  const onOk = () => {
    setResultOpen(false);
    // 复制到剪切板
    navigator.clipboard.writeText(JSON.stringify(result, null, 2));
    message.success(t('copied'));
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

  const initialValues = useMemo(() => audioConfigToFormValues(defaultConfig), []);

  return (
    <>
      <Annotator
        toolbarRight={toolbarRight}
        primaryColor={'#1890ff'}
        samples={defaultSamples}
        offsetTop={156}
        ref={annotatorRef}
        type={editingType}
        config={config}
      />
      <Drawer width={480} title={t('annotationConfig')} onClose={onClose} open={configOpen}>
        <Form form={form} layout="vertical" onFinish={onFinish} initialValues={initialValues}>
          <Tabs items={items} />
        </Form>
      </Drawer>
      <Modal
        title={t('annotationResult')}
        open={resultOpen}
        onOk={onOk}
        width={800}
        okText={t('copy')}
        onCancel={() => setResultOpen(false)}
      >
        <CodeMirror value={JSON.stringify(result, null, 2)} extensions={[json()]} readOnly editable={false} />
      </Modal>
    </>
  );
}
