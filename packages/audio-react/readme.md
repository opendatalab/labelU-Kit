# @labelu/audio-react

[![npm](https://img.shields.io/npm/v/%40labelu/audio-react.svg)](https://www.npmjs.com/package/@labelu/audio-react)

## 安装

```bash
npm install @labelu/audio-react
```

## 使用

> [example](./src/example)

```tsx
import React from 'react';
import Audio from '@labelu/audio-react';

function App() {
  const [annotations, setAnnotations] = useState([]);
  return (
    <AudioAnnotator
      editingLabel="abc"
      src="https://exmaple/audio.mp3"
      editingType="segment"
      annotations={annotations}
      toolConfig={{
        segment: [
          {
            type: 'segment',
            attributes: [
              {
                color: '#ff0000',
                type: 'string',
                key: 'label',
                value: 'abc',
              },
            ],
          },
        ],
      }}
      onChange={setAnnotations}
    />
  );
}
```

## 波形缩放

点击播放栏的 `+` 或 `−`、按键盘 `+` / `-` / `0`，或在波形区域按住 `Ctrl / ⌘ + 滚轮`（触控板双指缩放）可在 1×、2×、4×、8× 之间调整时间轴，点击中间倍率按钮或按 `0` 可回到全览。缩放以播放位置为中心，横向滚动时标注轨道与波形一起移动，切换音频时恢复全览。

可用一段 20 秒的音频验证标注精度：

1. 在第 10 秒暂停，放大到 4×，确认播放指针仍与标注轨道对齐。
2. 在可见区域中央到右侧四分之三处拖出片段，起止时间应为 10 秒和 11.25 秒。
3. 横向滚动后点击波形，确认指针与轨道同步。恢复全览，确认片段的起止时间没有变化。

## API

[Documentation](https://opendatalab.github.io/labelU-Kit/)
