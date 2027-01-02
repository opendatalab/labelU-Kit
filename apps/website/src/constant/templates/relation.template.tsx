import { i18n } from '@labelu/i18n';

import type { FancyItemIdentifier } from '@/components/FancyInput/types';

export default function getRelationTemplate(t: (key: string) => string = (k) => i18n.t(k)): FancyItemIdentifier[] {
  return [
    {
      field: 'tool',
      key: 'tool',
      type: 'string',
      hidden: true,
      initialValue: 'relationTool',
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
              color: '#00b894',
              key: t('relation'),
              value: 'relation',
            },
          ],
        },
      ],
    },
  ];
}
