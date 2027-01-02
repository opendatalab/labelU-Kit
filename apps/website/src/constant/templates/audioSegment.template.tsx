import { i18n } from '@labelu/i18n';

import type { FancyItemIdentifier } from '@/components/FancyInput/types';

export default function getAudioSegmentTemplate(t: (key: string) => string = (k) => i18n.t(k)): FancyItemIdentifier[] {
  return [
    {
      field: 'tool',
      key: 'tool',
      type: 'string',
      hidden: true,
      initialValue: 'audioSegmentTool',
    },
    {
      key: 'config',
      field: 'config',
      type: 'group',
      children: [
        {
          field: 'attributes',
          key: 'attributes',
          type: 'list-attribute',
          label: t('labelConfig'),
          initialValue: [
            {
              color: '#ff6600',
              key: t('label1'),
              value: 'label-1',
            },
          ],
        },
      ],
    },
  ];
}
