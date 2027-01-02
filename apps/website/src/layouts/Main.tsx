import { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { ExportOutlined } from '@ant-design/icons';
import { useTranslation } from '@labelu/i18n';

import { ReactComponent as Logo } from '@/assets/logo.svg';
import LanguageSwitcher from '@/components/LangSwitcher';
import { getMenu } from '@/constant';

export default ({ children }: React.PropsWithChildren) => {
  const isIframe = window.self !== window.top;
  const location = useLocation();
  const { t, i18n } = useTranslation();

  const menuItems = useMemo(() => getMenu(t), [t]);

  const extraLinks = useMemo(
    () => [
      {
        name: 'Github',
        path: 'https://github.com/opendatalab/labelU-Kit',
        icon: <ExportOutlined rev={undefined} />,
      },
      {
        name: 'LabelU',
        path: i18n.language.startsWith('en')
          ? 'https://opendatalab.github.io/labelU/en/index'
          : 'https://opendatalab.github.io/labelU/',
        icon: <ExportOutlined rev={undefined} />,
      },
      {
        name: 'OpenDataLab',
        path: 'https://opendatalab.com/',
        icon: <ExportOutlined rev={undefined} />,
      },
    ],
    [i18n.language],
  );

  return (
    <div className="flex flex-col min-h-screen">
      <div className="flex justify-between px-4 leading-[48px] h-12 border-b-2">
        <div className="flex gap-6">
          {!isIframe && (
            <Link className="text-neutral-800 flex items-center text-2xl" to="/">
              <Logo className="" />
            </Link>
          )}
          <div className="flex gap-4">
            {menuItems.map((menu) => {
              return (
                <Link
                  key={menu.path}
                  to={menu.path}
                  className={clsx('text-neutral-800 flex items-center gap-1', {
                    'text-primary': location.pathname === menu.path,
                  })}
                >
                  {menu.icon}
                  {menu.name}
                </Link>
              );
            })}
          </div>
        </div>
        <div className="flex gap-6 items-center">
          <LanguageSwitcher />
          {!isIframe && (
            <>
              {extraLinks.map((link) => {
                return (
                  <div key={link.name}>
                    <a
                      className="text-neutral-800 flex items-center gap-1"
                      href={link.path}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {link.name}
                      {link.icon}
                    </a>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
      <div className="flex-1 bg-slate-100 flex flex-col">{children}</div>
    </div>
  );
};
