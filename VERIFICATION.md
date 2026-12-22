# MASALIQ Scroll Video — Verification Report

## 1. Root-Cause Diagnosis (Blurry / Cropped Desktop Video)

1. **Unnecessary Upscaling & Cropping (`object-fit: cover`)**: Previously, `.masaliq-scroll-video` used `object-fit: cover` inside a `100% × 100svh` container. On desktop (`1440×900`, `1920×1080`, etc.), the `1280×720` (16:9) video was enlarged beyond its native `1280×720` pixel dimensions and cropped horizontally/vertically, causing softness/blurriness and risking cropping the MASALIQ logo, pouches, and spice bowls on non-16:9 viewports (and severely cropping on tablet/mobile).
2. **Fix Applied**:
   - Bounded `.masaliq-video-stage` to `width: min(1280px, 94vw, calc(88svh * 16 / 9))` with `aspect-ratio: 16 / 9`, `max-width: 1280px`, and `max-height: 720px` so the video renders at its exact native `1280×720` CSS dimensions on desktop (zero upscaling) and scales proportionally on smaller viewports.
   - Switched `.masaliq-scroll-video` and `.masaliq-video-poster` back to `object-fit: contain` with `object-position: center` and no CSS transforms.
   - Replaced the dark neutral backdrop with a dark-green studio background (`#0d1510` / `#141f18` sampled from `masaliq-poster.jpg` `RGB(20, 31, 24)`) in [ScrollVideo.css](src/ScrollVideo.css) and [App.css](src/App.css).

## 2. Asset & Frame Inspection

- **Present in workspace**:
  - `public/videos/masaliq-web-720p-60.mp4`: `1280 × 720`, H.264 High (`avc1.64002a`, `yuv420p`), `60 fps`, `600` frames, `10.0s`, no audio, `4,963,783` bytes (~4.73 MiB).
  - `public/images/masaliq-poster.jpg`: `1280 × 720`, `93,555` bytes (~91.4 KiB).
- **Not present in workspace**: The original 24 fps source and the separate 4K upscaled master referenced in `START_HERE.md` are not included in this package, so a direct frame-by-frame comparison against those two files could not be performed. As `START_HERE.md` notes, the 4K file is upscaled from 720p rather than native 4K; `masaliq-web-720p-60.mp4` remains the recommended web delivery asset (4.73 MiB, 0.25s keyframe interval, crisp at native `1280×720`).

## 3. Production Build (`npm run build`)

- **Command**: `npm run build` (`vite build`, Vite 6.4.6)
- **Result**: Passed in `2.12s` with 0 errors and 0 warnings.
- **Bundle sizes**:
  - `dist/index.html`: `0.69 kB` (`gzip: 0.41 kB`)
  - `dist/assets/index-B-HPgfGk.css`: `1.58 kB` (`gzip: 0.75 kB`)
  - `dist/assets/index-PA_wQnM1.js`: `344.33 kB` (`gzip: 117.14 kB`)

## 4. Automated Browser & Network Verification (Playwright Chromium + `vite preview`)

Executed against the production preview server (`http://127.0.0.1:4175`) after the final CSS/layout edit:

- **HTTP Range Check**: `GET /videos/masaliq-web-720p-60.mp4` (`Range: bytes=0-1023`) -> `206 Partial Content`, `Content-Type: video/mp4`, `Accept-Ranges: bytes`, `Content-Range: bytes 0-1023/4963783`.
- **Initial Load (Desktop `1440×900`)**:
  - Poster loaded: `159.1 ms` (`1` request)
  - Video metadata loaded: `1907.0 ms` (`1` request, no duplicates)
  - First usable frame (`readyState: 4`): `1941.8 ms`
  - Rendered video dimensions: `1280 × 720` (`aspectRatio: 1.778`, `objectFit: contain`)
  - `cls: null` (0 layout shifts), `paused: true`, `muted: true`, `overflowX: false`
- **Normal Scrolling (`0% -> 100%` across `2160px` pin)**:
  - `0.0 -> 0s`, `0.2 -> 1.997s`, `0.4 -> 3.993s`, `0.6 -> 5.99s`, `0.8 -> 7.987s`, `1.0 -> 10s`
- **Fast Scrolling (`0% -> 50% -> 100%`)**:
  - `50% -> 4.992s`, `100% -> 10s`, `seeking_after_settle: false`
- **Reverse Scrolling (`100% -> 25% -> 0%`)**:
  - `25% -> 2.496s`, `0% -> 0s`
- **Repeated Scroll Flicks (10 alternating flicks, settle at `60%`)**:
  - Converged to `5.99s`, `seeking_after_settle: false`
- **Responsive Viewports**:
  - **Tablet (`768×1024`)**: `722 × 406` (`aspectRatio: 1.778`, `objectFit: contain`, `overflowX: false`, `4.992s` at 50% scroll)
  - **Mobile (`390×844`, touch)**: `367 × 206` (`aspectRatio: 1.778`, `objectFit: contain`, `overflowX: false`, `4.992s` at 50% scroll)
- **Visual Inspection**: Verified rendered screenshots at desktop start (`0s`), desktop end (`10s`), tablet (`5s`), and mobile (`5s`) — full 16:9 composition, MASALIQ logo, all five spice pouches, and spice bowls are completely visible and uncropped against the dark-green studio background.
- **Reduced Motion & Error Fallback**: `prefers-reduced-motion: reduce` omitted GSAP pinning (`hasPinSpacer: false`, `posterVisible: true`); aborted `.mp4` request displayed the fallback message with the poster still visible.
- **Console / Page Errors**: `0` console errors, `0` page errors.

## 5. Remaining Limitations

- **Real-device testing**: Automated verification ran in headless Chromium; physical iOS Safari / Android Chrome devices were not tested in this environment.
- **4K / Original source comparison**: Only `masaliq-web-720p-60.mp4` and `masaliq-poster.jpg` are present in the workspace; the 4K upscaled master and 24 fps source were not available for side-by-side frame extraction.
