# MASALIQ — Cinematic Scroll-Driven Product Reveal

A production-ready React + Vite implementation of the MASALIQ single-origin Indian spices product reveal, driven by GSAP ScrollTrigger and a latest-wins HTML5 `<video>` seeking controller.

## Project Structure

- [index.html](index.html) — Document shell with `<link rel="preload" as="image" fetchpriority="high">` for the poster image.
- [src/ScrollVideo.jsx](src/ScrollVideo.jsx) — Reusable scroll-controlled video reveal component.
- [src/ScrollVideo.css](src/ScrollVideo.css) — Responsive 16:9 `object-fit: contain` stage, poster crossfade, error fallback, and `prefers-reduced-motion` support.
- [src/App.jsx](src/App.jsx) & [src/App.css](src/App.css) — MASALIQ hero, pinned scroll-video section, craft pillars, and footer.
- [public/videos/masaliq-web-720p-60.mp4](public/videos/masaliq-web-720p-60.mp4) — Supplied 1280×720, 60 fps, 10 s H.264 MP4 (4,963,783 bytes).
- [public/images/masaliq-poster.jpg](public/images/masaliq-poster.jpg) — Supplied poster image (93,555 bytes).

## Installation & Local Development

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

## Production Build & Preview

```bash
npm run build
npm run preview
```

## Deployment Notes

1. **HTTP Byte-Range Support**: Ensure your CDN/web server responds with `Accept-Ranges: bytes` and `206 Partial Content` for `.mp4` range requests so scrubbing and seeking work without downloading the entire file upfront.
2. **MIME Type**: Serve `.mp4` files with `Content-Type: video/mp4`.
3. **Caching**: For versioned video filenames, configure `Cache-Control: public, max-age=31536000, immutable`.
4. **Poster Preload**: Keep `public/images/masaliq-poster.jpg` fast and unblocked so the section renders immediately with zero layout shift (CLS = 0).
