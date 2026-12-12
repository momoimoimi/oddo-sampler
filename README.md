# ODDO SAMPLER

> Collect fragments. Rebuild reality. Play your world.

An experimental audiovisual sampler that runs in the browser. Video and audio are **separate materials**: each has its own library, and a pad points at one video and one audio independently (either may be empty). Press a pad and both start together.

Version 0.3: Phase 0 (foundation), Phase 1 (interface, mock samples, assignment) and Phase 2 (saving), in the marble console look.

**Play it:** https://momoimoimi.github.io/oddo-sampler/

## Use it anywhere

- The site is published on GitHub Pages. Every push to `main` builds it and deploys it (`.github/workflows/deploy.yml`).
- **Works offline.** After the first visit a service worker keeps the whole app (and its fonts) on the device, so it opens with no signal. A new deploy is picked up on the next visit with a connection and is used from the reload after that.
- **Home screen.** iPhone: Safari → Share → Add to Home Screen. Android / Chrome: menu → Install app. It then opens full screen like an app.
- Projects, imported media and takes stay in each browser on each device; nothing is uploaded.
- The build uses relative paths (`base: './'`), so `dist/` works at any address.

## Look

A 90s CD-ROM style console carved from light marble: raised and sunken bevels, a thick stone bezel around the screen with an engraved name plate underneath (like a museum label), an instrument column (position dial, counter card, stone fader) and stone keys for pads. The frame does the styling, so whatever goes on screen (game footage, anime, photos, live action) reads as a framed piece. Colours and textures live in `src/styles/tokens.css`; the marble is inline SVG noise, no image files.

## Run it

Needs [Node.js](https://nodejs.org) 20 or newer.

```powershell
npm install
npm run dev
```

Open http://localhost:5173.

To try it on a phone on the same Wi-Fi, run `npm run dev:lan` and open the `Network:` address it prints. Playback and import work over plain http; **camera and microphone (next phase) need https or localhost**.

| Command | What it does |
|---|---|
| `npm run dev` | dev server with hot reload |
| `npm run dev:lan` | same, reachable from other devices on the network |
| `npm run typecheck` | TypeScript check, no output files |
| `npm run build` | type check + production build into `dist/` |
| `npm run preview` | serve the built `dist/` |

## How to play

- **Pads**: tap or click to play. Keyboard: `1 2 3 4 / Q W E R / A S D F / Z X C V` (same shape as the grid). `Space` or `Esc` stops.
- **Framing (zoom)**: while a pad's video is on screen, drag on the screen to move, wheel or pinch to zoom (up to ×8), double-click / double-tap for the whole picture. Zoom crops to the 4:3 screen, so a tall phone video (or a very wide one) loses its black bars once zoomed far enough: **FILL** (on the screen and in the editor) jumps straight there. The pad editor has the same as ZOOM / X / Y knobs and a small window with the crop box (drag the box). Framing belongs to the pad, so one clip can be wide on one pad and a close-up on another.
- **PLAY / EDIT** switch (transport): in EDIT, pads only get selected (no sound); on a phone this opens the pad editor.
- **Assign**: in a library, `→NN` puts that sample on the selected pad (`✓NN` takes it off again). On desktop you can also drag a library item onto any pad. In the pad editor, `SELECT VIDEO` / `SELECT AUDIO` open a picker.
- **Import**: `+ IMPORT` in each library reads local files. Nothing is uploaded.
- The demo kit is generated in code (canvas clips and synthesized sounds), so it works offline with no media files. `PROJECT ▾ → RELOAD DEMO KIT` brings it back.

### Where settings live

| Setting | Belongs to | Effect |
|---|---|---|
| Trim IN / OUT | sample | shared by every pad using that sample |
| Video speed, audio volume, audio pitch | sample **and** pad | multiplied together |
| Loop | pad | copied from the sample's default when assigned |
| Framing (zoom, X, Y) | pad | the same clip can be framed differently on each pad |
| Video on / audio on | pad | mute one side of a pad without unassigning it |

## Structure

```
src/
  app/          App shell, layout, project store (useReducer + context)
  components/   Header, VideoPreview, Transport, PadGrid, Pad, VideoLibrary,
                AudioLibrary, PadEditor, SampleWaveform, common/
  engine/       AudioEngine (Web Audio), VideoEngine (canvas), PlaybackEngine (pads)
  services/     MediaImport (file -> sample), waveform peaks
  mock/         generated demo clips, sounds and the demo project
  hooks/        playback subscription, per-frame updates, pad keyboard
  types/        VideoSample, AudioSample, Pad, Project
  styles/       tokens.css (colours, type, spacing), global.css
```

- UI never touches Web Audio or `<video>` directly; it calls the engines in `src/engine/index.ts`.
- **AudioEngine**: buffers (sample data) and voices (playback) are kept apart. A new `AudioBufferSourceNode` per trigger. Path: source → voice gain → master → analyser → out; effects go between voice gain and master later.
- **VideoEngine**: every frame goes through one canvas, so effects can later be a canvas/WebGL pass. File videos play in hidden, muted `<video>` elements. A video sample never makes sound.
- **PlaybackEngine**: one trigger starts both sides in the same tick; then each loops and ends on its own. One pad at a time for now (`CHOKE_ALL`); voices are already keyed by pad id for polyphony later.
- Samples are stored once and referenced by id, so reusing a clip on many pads never copies it.

## Browser notes

| Topic | Note |
|---|---|
| Audio start | Browsers keep audio silent until a tap/click/key. The first pad press unlocks it (needed on iOS Safari). |
| iOS silent switch | On iPhone, Web Audio is muted when the ring/silent switch is on silent. |
| Pitch | Pitch is playback rate for now, so it also changes speed (tape style). Separate pitch/time needs a later DSP step. |
| Video formats | What imports depends on the browser: MP4 (H.264) works everywhere; WebM not on older iOS; HEVC/MOV often only in Safari. Unreadable files show an error in the library. |
| Recorded WebM | MediaRecorder WebM files often have no length in the header. Import seeks to the end to find it. |
| Thumbnails | Imported clips get a thumbnail by waiting for a real decoded frame (black frames are skipped). If a format gives no frame at import, the first frame drawn during playback becomes the thumbnail. |
| Frame rate | Browsers don't expose a file's frame rate, so imported videos store `frameRate: null`. |
| Fonts | Loaded from Google Fonts; falls back to system fonts offline. |

## Saving

- **Automatic.** Every change is saved in this browser (IndexedDB) half a second later, and right away when the tab is hidden. The next visit opens where you left off. The header LED says `SAVED` / `SAVING…` / `NOT SAVED` (hover for the reason).
- Media (videos, sounds, thumbnails) is stored once per sample; only the small project data is rewritten on each change. Media of deleted samples is removed.
- **Per browser.** Chrome on the PC and Safari on the phone each keep their own project. Clearing site data deletes it.
- **Project file.** `PROJECT ▾ → SAVE TO FILE` downloads one `.oddo` file with everything inside (settings, framing, imported media). `OPEN FILE` loads one and replaces the current project. Use it for backups and to move a project to another device.
- `RELOAD DEMO KIT` asks first, since it replaces the saved project.

## Recording a performance (REC)

- The **REC** key under PLAY / STOP records the screen and the sound straight from the app into one video file, for posting on SNS. Use it instead of the phone's screen recording, which competes with the app for the audio and makes it glitch.
- **Shape.** The `REC 4:3` / `REC 9:16` switch at the bottom-left of the screen picks the shape (remembered). 4:3 records 1280×960; 9:16 records 1080×1920 for Reels / TikTok / Shorts, and shows a small live view of the vertical picture on the right of the screen.
- In 9:16 the picture always fills the frame (no bars). Zoom a pad has beyond FILL is kept, so close-ups stay close; the editor X / Y knobs also move the vertical crop (e.g. a landscape clip whose subject is off-centre).
- 30 fps. While a pad plays sound without a picture, the recording shows the orange oscilloscope (like the screen, without its grid and caption); when nothing plays it is black. Sound: the master output, 192 kbps.
- Format: MP4 where the browser can make it (Safari, recent Chrome / Edge), otherwise WebM.
- Stopping REC also stops the performance. A TAKE panel shows the video with **SHARE / SAVE TO PHOTOS** (phones: the system share sheet, needs https) and **SAVE** (download). Close it with ✕, CLOSE / DONE, Esc or a click outside; it only asks when the take has not been saved yet. Pad keys are ignored while it is open. Takes are not stored in the project.

## Not built yet

- Camera and microphone recording into the libraries
- Settings panel
- Effects, sequencer, several pads at once, MIDI, FIT (bars) option for vertical recording

## Next steps

1. **Phase 3: capture.** Camera video and microphone audio with `getUserMedia` + `MediaRecorder`, preview, save to the library; permission and format detection per browser.
2. Then: several pads at once, video/audio FX, the 16-step sequencer.
