# @labelu/video-react

## 1.8.0

### Minor Changes

- f44e810: Choose a seek interval from 0.1 to 30 seconds in audio and video annotation. The left and right arrow keys follow the selected interval, with 10 seconds as the default.

### Patch Changes

- Updated dependencies [f44e810]
  - @labelu/components-react@1.11.0
  - @labelu/i18n@1.3.1

## 1.7.0

### Minor Changes

- 93c45c0: Add interactive Smart-Select AI prompt hook, incremental `addAnnotations` API, image drawing/viewport ergonomics (live zoom controls, vertex-level undo, copy/paste), and audio/video precision annotation tools (0.5s fine scrub, frame-accurate stepping, video 1x–8x timeline zoom, loop selected segment, split segment at playhead, and zoom-scaled drag threshold).

### Patch Changes

- edfcfc6: Fix P0 interactive annotation bugs across Image, Audio, and Video SDKs:
  - Allow segment boundary drag-resizing when `requestEdit` is omitted, fix right-edge resize coordinates, commit exact dragged timestamps, and localize attribute label (`@labelu/components-react`)
  - Fix per-item spline `controlPoints` conversion for mixed straight/spline polygons and fix Space-pan / editable-input keyup guards in `Monitor` (`@labelu/image`)
  - Guard `ArrowUp`/`ArrowDown` on empty image canvas, fix `redo` hotkey deps/guards, guard `R` rotate hotkey when disabled, and make hotkeys panel reactive with missing shortcuts (`@labelu/image-annotator-react`)
  - Fix `generateDefaultValues` clobbering string defaults, guard `Delete`/`Backspace` and `ArrowUp`/`ArrowDown` hotkeys, support both WaveSurfer and Video.js player APIs, and hide Audio waveform zoom hotkeys in Video annotator (`@labelu/audio-annotator-react`, `@labelu/video-annotator-react`)
  - Unify video playback rate storage key (`labelu:video-rate`), infer video MIME type from URL extension, fix stale play state toggle, remove debug logs, and localize unsupported video error message (`@labelu/video-react`, `@labelu/i18n`)
  - Clean up WaveSurfer event listeners properly on audio reload and unmount (`@labelu/audio-react`)
- Updated dependencies [93c45c0]
- Updated dependencies [edfcfc6]
  - @labelu/i18n@1.3.0
  - @labelu/components-react@1.10.0
