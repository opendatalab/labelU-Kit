import { CopyOutlined, DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { json } from '@codemirror/lang-json';
import CodeMirror from '@uiw/react-codemirror';
import type { TabsProps } from 'antd';
import { Button, Modal, Tabs, message } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@labelu/i18n';

export interface ResultModalProps {
  open: boolean;
  onClose: () => void;
  result: Record<string, any>;
  sampleName?: string;
  examplePreAnnotation: Record<string, any>;
  hasPreAnnotations?: boolean;
  onApplyPreAnnotation: (data: Record<string, any>) => void;
  onClearPreAnnotation?: () => void;
}

export default function ResultModal({
  open,
  onClose,
  result,
  sampleName = 'annotations',
  examplePreAnnotation,
  hasPreAnnotations,
  onApplyPreAnnotation,
  onClearPreAnnotation,
}: ResultModalProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'result' | 'import'>('result');
  const [importText, setImportText] = useState('');
  const jsonFileInputRef = useRef<HTMLInputElement>(null);

  const formattedResult = useMemo(() => JSON.stringify(result ?? {}, null, 2), [result]);
  const formattedExample = useMemo(() => JSON.stringify(examplePreAnnotation ?? {}, null, 2), [examplePreAnnotation]);

  useEffect(() => {
    if (open) {
      setActiveTab('result');
      setImportText((prev) => prev || formattedExample);
    }
  }, [open, formattedExample]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(formattedResult);
      message.success(t('copied'));
      onClose();
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = formattedResult;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      message.success(t('copied'));
      onClose();
    }
  }, [formattedResult, onClose, t]);

  const handleDownload = useCallback(() => {
    const safeName = (sampleName || 'annotations').replace(/[^a-zA-Z0-9._-]/g, '_');
    const filename = safeName.endsWith('.json') ? safeName : `${safeName}.json`;
    const blob = new Blob([formattedResult], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    message.success(t('playground.downloaded', { name: filename }));
  }, [formattedResult, sampleName, t]);

  const handleLoadExample = useCallback(() => {
    setImportText(formattedExample);
  }, [formattedExample]);

  const handleJsonFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) {
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImportText(reader.result);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [],
  );

  const handleApplyImport = useCallback(() => {
    try {
      const parsed = JSON.parse(importText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        message.error(t('playground.importInvalidJson'));
        return;
      }

      onApplyPreAnnotation(parsed);
      message.success(t('playground.importApplied'));
      onClose();
    } catch {
      message.error(t('playground.importInvalidJson'));
    }
  }, [importText, onApplyPreAnnotation, onClose, t]);

  const tabItems: TabsProps['items'] = useMemo(
    () => [
      {
        key: 'result',
        label: t('playground.resultTab'),
        children: (
          <CodeMirror
            value={formattedResult}
            extensions={[json()]}
            readOnly
            editable={false}
            maxHeight="420px"
          />
        ),
      },
      {
        key: 'import',
        label: t('playground.importTab'),
        children: (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>{t('playground.importDesc')}</span>
              <div className="flex items-center gap-2">
                <input
                  ref={jsonFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleJsonFileChange}
                />
                <Button size="small" onClick={handleLoadExample}>
                  {t('playground.loadExampleJson')}
                </Button>
                <Button
                  size="small"
                  icon={<UploadOutlined rev={undefined} />}
                  onClick={() => jsonFileInputRef.current?.click()}
                >
                  {t('playground.uploadJsonFile')}
                </Button>
                {hasPreAnnotations && onClearPreAnnotation && (
                  <Button
                    size="small"
                    danger
                    onClick={() => {
                      onClearPreAnnotation();
                      onClose();
                    }}
                  >
                    {t('playground.clearPreAnnotation')}
                  </Button>
                )}
              </div>
            </div>
            <CodeMirror
              value={importText}
              extensions={[json()]}
              onChange={(val) => setImportText(val)}
              maxHeight="360px"
            />
          </div>
        ),
      },
    ],
    [
      formattedResult,
      handleJsonFileChange,
      handleLoadExample,
      hasPreAnnotations,
      importText,
      onClearPreAnnotation,
      onClose,
      t,
    ],
  );

  const footer = useMemo(() => {
    if (activeTab === 'result') {
      return (
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button icon={<DownloadOutlined rev={undefined} />} onClick={handleDownload}>
            {t('playground.downloadJson')}
          </Button>
          <Button type="primary" icon={<CopyOutlined rev={undefined} />} onClick={handleCopy}>
            {t('copy')}
          </Button>
        </div>
      );
    }

    return (
      <div className="flex items-center justify-end gap-2">
        <Button onClick={onClose}>{t('cancel')}</Button>
        <Button type="primary" onClick={handleApplyImport}>
          {t('playground.applyPreAnnotation')}
        </Button>
      </div>
    );
  }, [activeTab, handleApplyImport, handleCopy, handleDownload, onClose, t]);

  return (
    <Modal
      title={t('annotationResult')}
      open={open}
      width={820}
      onCancel={onClose}
      footer={footer}
      destroyOnClose={false}
    >
      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as 'result' | 'import')}
        items={tabItems}
      />
    </Modal>
  );
}
