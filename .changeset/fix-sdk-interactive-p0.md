---
"@labelu/i18n": patch
"@labelu/image": patch
"@labelu/components-react": patch
"@labelu/image-annotator-react": patch
"@labelu/audio-react": patch
"@labelu/audio-annotator-react": patch
"@labelu/video-react": patch
"@labelu/video-annotator-react": patch
---

Fix P0 interactive annotation bugs across Image, Audio, and Video SDKs:
- Allow segment boundary drag-resizing when `requestEdit` is omitted, fix right-edge resize coordinates, commit exact dragged timestamps, and localize attribute label (`@labelu/components-react`)
- Fix per-item spline `controlPoints` conversion for mixed straight/spline polygons and fix Space-pan / editable-input keyup guards in `Monitor` (`@labelu/image`)
- Guard `ArrowUp`/`ArrowDown` on empty image canvas, fix `redo` hotkey deps/guards, guard `R` rotate hotkey when disabled, and make hotkeys panel reactive with missing shortcuts (`@labelu/image-annotator-react`)
- Fix `generateDefaultValues` clobbering string defaults, guard `Delete`/`Backspace` and `ArrowUp`/`ArrowDown` hotkeys, support both WaveSurfer and Video.js player APIs, and hide Audio waveform zoom hotkeys in Video annotator (`@labelu/audio-annotator-react`, `@labelu/video-annotator-react`)
- Unify video playback rate storage key (`labelu:video-rate`), infer video MIME type from URL extension, fix stale play state toggle, remove debug logs, and localize unsupported video error message (`@labelu/video-react`, `@labelu/i18n`)
- Clean up WaveSurfer event listeners properly on audio reload and unmount (`@labelu/audio-react`)
