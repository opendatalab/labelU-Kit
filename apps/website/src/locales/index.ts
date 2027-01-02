import { i18n } from '@labelu/i18n';

import playgroundEnUS from './en-US';
import playgroundZhCN from './zh-CN';

i18n.addResourceBundle('en-US', 'translation', playgroundEnUS, true, true);
i18n.addResourceBundle('zh-CN', 'translation', playgroundZhCN, true, true);
