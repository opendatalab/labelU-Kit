import { ReactComponent as VideoIcon } from '@/assets/video.svg';
import { ReactComponent as AudioIcon } from '@/assets/audio.svg';
import { ReactComponent as ImageIcon } from '@/assets/image.svg';

export function getMenu(t: (key: string) => string) {
  return [
    {
      name: t('image'),
      path: '/image',
      icon: <ImageIcon className="text-lg" />,
    },
    {
      name: t('audio'),
      path: '/audio',
      icon: <AudioIcon className="text-lg" />,
    },
    {
      name: t('video'),
      path: '/video',
      icon: <VideoIcon className="text-lg" />,
    },
  ];
}
