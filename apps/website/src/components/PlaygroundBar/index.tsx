import { UploadOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { Button, Tag, Tooltip, message } from 'antd';
import clsx from 'clsx';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from '@labelu/i18n';

export interface PlaygroundPresetOption {
  id: string;
  label: string;
  description: string;
}

export interface PlaygroundBarProps {
  presets: PlaygroundPresetOption[];
  activePresetId: string;
  onPresetChange: (presetId: string) => void;
  accept: string;
  mediaKind: 'image' | 'audio' | 'video';
  onLocalFile: (file: File) => void;
  shortcutHint: string;
  hasPreAnnotations?: boolean;
  onClearPreAnnotations?: () => void;
}

function isFileMatchingKind(file: File, kind: 'image' | 'audio' | 'video') {
  if (file.type) {
    return file.type.startsWith(`${kind}/`);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (kind === 'image') {
    return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(ext);
  }
  if (kind === 'audio') {
    return ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'webm'].includes(ext);
  }
  return ['mp4', 'webm', 'ogg', 'ogv', 'mov', 'm4v'].includes(ext);
}

export default function PlaygroundBar({
  presets,
  activePresetId,
  onPresetChange,
  accept,
  mediaKind,
  onLocalFile,
  shortcutHint,
  hasPreAnnotations,
  onClearPreAnnotations,
}: PlaygroundBarProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = useCallback(
    (file?: File) => {
      if (!file) {
        return;
      }

      if (!isFileMatchingKind(file, mediaKind)) {
        message.warning(t('playground.unsupportedFileType', { type: t(mediaKind) }));
        return;
      }

      onLocalFile(file);
      message.success(t('playground.localFileLoaded', { name: file.name }));
    },
    [mediaKind, onLocalFile, t],
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      handleFile(file);
      // Reset so the same file can be selected again
      e.target.value = '';
    },
    [handleFile],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragging(false);
      const file = e.dataTransfer.files?.[0];
      handleFile(file);
    },
    [handleFile],
  );

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  }, []);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 min-h-[40px] bg-white border-b border-slate-200 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-slate-500 font-medium whitespace-nowrap">{t('playground.scenario')}:</span>
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label={t('playground.scenario')}>
          {presets.map((preset) => {
            const active = preset.id === activePresetId;
            return (
              <Tooltip key={preset.id} title={preset.description} placement="bottom">
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onPresetChange(preset.id)}
                  className={clsx(
                    'px-2.5 py-1 rounded border text-xs transition-colors cursor-pointer whitespace-nowrap',
                    active
                      ? 'bg-blue-50 border-blue-500 text-blue-600 font-medium'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-600',
                  )}
                >
                  {preset.label}
                </button>
              </Tooltip>
            );
          })}
        </div>

        <span className="h-4 w-px bg-slate-200 hidden sm:inline-block" />

        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={clsx('inline-flex items-center rounded transition-colors', dragging && 'ring-2 ring-blue-400')}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={accept}
            className="hidden"
            onChange={handleInputChange}
            aria-label={t('playground.tryOwnFile')}
          />
          <Tooltip title={t('playground.tryOwnFileTooltip')} placement="bottom">
            <Button
              size="small"
              type={dragging ? 'primary' : 'dashed'}
              icon={<UploadOutlined rev={undefined} />}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('playground.tryOwnFile')}
            </Button>
          </Tooltip>
        </div>

        {hasPreAnnotations && (
          <Tag
            color="processing"
            icon={<ThunderboltOutlined rev={undefined} />}
            closable={Boolean(onClearPreAnnotations)}
            onClose={(e) => {
              e.preventDefault();
              onClearPreAnnotations?.();
            }}
            className="m-0 flex items-center"
          >
            {t('playground.preAnnotationActive')}
          </Tag>
        )}
      </div>

      <div className="hidden xl:flex items-center text-slate-400 text-xs select-none whitespace-nowrap">
        {shortcutHint}
      </div>
    </div>
  );
}
