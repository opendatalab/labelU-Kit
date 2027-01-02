import { i18n } from '@labelu/i18n';

import type { FancyItemIdentifier } from '@/components/FancyInput/types';

export default function getRectTemplate(t: (key: string) => string = (k) => i18n.t(k)): FancyItemIdentifier[] {
  return [
    {
      field: 'tool',
      key: 'tool',
      type: 'string',
      hidden: true,
      initialValue: 'rectTool',
    },
    {
      key: 'config',
      field: 'config',
      type: 'group',
      children: [
        {
          type: 'group',
          key: 'minSize',
          layout: 'horizontal',
          label: t('minSize'),
          children: [
            {
              field: 'attributeConfigurable',
              key: 'attributeConfigurable',
              type: 'boolean',
              hidden: true,
              initialValue: true,
            },
            {
              field: 'minWidth',
              key: 'minWidth',
              type: 'number',
              label: undefined,
              initialValue: 1,
              antProps: {
                addonAfter: 'W',
                min: 0,
                placeholder: t('minWidth'),
              },
              rules: [
                {
                  required: true,
                  message: t('minWidthRequired'),
                },
              ],
            },
            {
              field: 'minHeight',
              key: 'minHeight',
              type: 'number',
              label: undefined,
              antProps: {
                addonAfter: 'H',
                min: 0,
                placeholder: t('minHeight'),
              },
              initialValue: 1,
              rules: [
                {
                  required: true,
                  message: t('minHeightRequired'),
                },
              ],
            },
          ],
        },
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
