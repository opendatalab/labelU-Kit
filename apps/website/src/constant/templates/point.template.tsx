import { i18n } from '@labelu/i18n';

import type { FancyItemIdentifier } from '@/components/FancyInput/types';

export default function getPointTemplate(t: (key: string) => string = (k) => i18n.t(k)): FancyItemIdentifier[] {
  return [
    {
      field: 'tool',
      key: 'tool',
      type: 'string',
      hidden: true,
      initialValue: 'pointTool',
    },
    {
      key: 'config',
      field: 'config',
      type: 'group',
      children: [
        {
          field: 'attributeConfigurable',
          key: 'attributeConfigurable',
          type: 'boolean',
          hidden: true,
          initialValue: true,
        },
        {
          type: 'number',
          key: 'upperLimit',
          field: 'upperLimit',
          label: t('maxPointNumber'),
          initialValue: 100,
          rules: [
            {
              required: true,
              message: t('maxPointNumberRequired'),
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
