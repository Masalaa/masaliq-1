import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "./ScrollVideo.css";

gsap.registerPlugin(ScrollTrigger);

const FRAME_DURATION = 1 / 60;
const SOURCE_FPS = 24; // Original pre-interpolation frame rate; snapping here avoids blurred in-between frames on pause
const SEEK_EPSILON = 0.008;

// Normalized region covering the bottom-right sparkle watermark in 1280x720 source space.
// Stays entirely on the unobstructed dark marble countertop in every frame.
const WATERMARK_BOX = { x: 0.866, y: 0.776, w: 0.084, h: 0.124 };

/**
 * Computes object-fit: contain destination rect so the entire video frame
 * (including the top MASALIQ logo and all five pouches) stays visible without
 * cropping or distortion at any viewport aspect ratio.
 */
function getContainRect(srcW, srcH, dstW, dstH) {
  const scale = Math.min(dstW / srcW, dstH / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  return {
    dx: (dstW - dw) * 0.5,
    dy: (dstH - dh) * 0.5,
    dw,
    dh,
  };
}

/**
 * Removes the static bottom-right sparkle watermark by blending row-matched
 * marble tones with mirrored grain from the clean dark marble strip immediately
 * to the right of the watermark. Runs on a tiny ~108x90 offscreen canvas.
 */
function buildCleanCornerPatch(patchCtx, source, srcW, srcH) {
  const sx = Math.floor(WATERMARK_BOX.x * srcW);
  const sy = Math.floor(WATERMARK_BOX.y * srcH);
  const pw = Math.ceil(WATERMARK_BOX.w * srcW);
  const ph = Math.ceil(WATERMARK_BOX.h * srcH);
  const donorX = sx + pw;
  const dw = Math.min(pw, Math.max(0, srcW - donorX));

  if (pw <= 4 || ph <= 4 || dw < 8) return null;

  const c = patchCtx.canvas;
  if (c.width !== pw || c.height !== ph) {
    c.width = pw;
    c.height = ph;
  }

  // Read clean marble grain strip to the right of the watermark
  patchCtx.drawImage(source, donorX, sy, dw, ph, 0, 0, dw, ph);
  const donor = patchCtx.getImageData(0, 0, dw, ph).data;

  // Read watermark region + border rows/cols
  patchCtx.drawImage(source, sx, sy, pw, ph, 0, 0, pw, ph);
  const orig = patchCtx.getImageData(0, 0, pw, ph);
  const out = orig.data;

  // Per-row donor mean RGB so only high-frequency marble grain is borrowed
  const donorRowMean = new Float32Array(ph * 3);
  for (let y = 0; y < ph; y++) {
    let rs = 0;
    let gs = 0;
    let bs = 0;
    const donorRowOff = y * dw * 4;
    for (let x = 0; x < dw; x++) {
      const i = donorRowOff + x * 4;
      rs += donor[i];
      gs += donor[i + 1];
      bs += donor[i + 2];
    }
    donorRowMean[y * 3] = rs / dw;
    donorRowMean[y * 3 + 1] = gs / dw;
    donorRowMean[y * 3 + 2] = bs / dw;
  }

  const featherX = Math.max(4, Math.floor(pw * 0.11));
  const featherY = Math.max(4, Math.floor(ph * 0.11));
  const mirrorPeriod = dw * 2;

  for (let y = 0; y < ph; y++) {
    const rowOff = y * pw * 4;
    const donorRowOff = y * dw * 4;
    const l0 = rowOff;
    const l1 = rowOff + 4;
    const r0 = rowOff + (pw - 1) * 4;
    const r1 = rowOff + (pw - 2) * 4;

    const lr = (out[l0] + out[l1]) * 0.5;
    const lg = (out[l0 + 1] + out[l1 + 1]) * 0.5;
    const lb = (out[l0 + 2] + out[l1 + 2]) * 0.5;
    const rr = (out[r0] + out[r1]) * 0.5;
    const rg = (out[r0 + 1] + out[r1 + 1]) * 0.5;
    const rb = (out[r0 + 2] + out[r1 + 2]) * 0.5;

    const dmR = donorRowMean[y * 3];
    const dmG = donorRowMean[y * 3 + 1];
    const dmB = donorRowMean[y * 3 + 2];

    let wy = 1;
    if (y < featherY) wy = y / featherY;
    else if (y > ph - 1 - featherY) wy = (ph - 1 - y) / featherY;
    const syWeight = wy * wy * (3 - 2 * wy);

    for (let x = 0; x < pw; x++) {
      const i = rowOff + x * 4;
      const t = x / (pw - 1);

      const baseR = lr + (rr - lr) * t;
      const baseG = lg + (rg - lg) * t;
      const baseB = lb + (rb - lb) * t;

      let mx = x % mirrorPeriod;
      if (mx >= dw) mx = mirrorPeriod - 1 - mx;
      const di = donorRowOff + mx * 4;
      const gr = (donor[di] - dmR) * 0.55;
      const gg = (donor[di + 1] - dmG) * 0.55;
      const gb = (donor[di + 2] - dmB) * 0.55;

      let wx = 1;
      if (x < featherX) wx = x / featherX;
      else if (x > pw - 1 - featherX) wx = (pw - 1 - x) / featherX;
      const alpha = wx * wx * (3 - 2 * wx) * syWeight;

      out[i] = Math.max(0, Math.min(255, Math.round(out[i] + (baseR + gr - out[i]) * alpha)));
      out[i + 1] = Math.max(0, Math.min(255, Math.round(out[i + 1] + (baseG + gg - out[i + 1]) * alpha)));
      out[i + 2] = Math.max(0, Math.min(255, Math.round(out[i + 2] + (baseB + gb - out[i + 2]) * alpha)));
      out[i + 3] = 255;
    }
  }

  patchCtx.putImageData(orig, 0, 0);
  return { sx, sy, pw, ph };
}

/**
 * Full-screen scroll-controlled video reveal using GSAP ScrollTrigger,
 * latest-wins requestAnimationFrame seeking, high-quality HiDPI canvas
 * rendering (no mid-seek flash), and seamless bottom-right watermark removal.
 */
export default function ScrollVideo({
  src = "/videos/masaliq-web-720p-60.mp4",
  poster = "/images/masaliq-poster.jpg",
  width = 1280,
  height = 720,
  scrollDistanceMultiplier = 2.4,
  rootMargin = "1200px 0px",
  removeWatermark = true,
  sectionLabel = "MASALIQ product reveal",
  videoLabel = "MASALIQ product animation controlled by scrolling",
  className = "",
}) {
  const sectionRef = useRef(null);
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e) => setReducedMotion(e.matches);
    setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!section || !canvas || !video) return undefined;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return undefined;

    const patchCanvas = document.createElement("canvas");
    const patchCtx = patchCanvas.getContext("2d", { willReadFrequently: true });
    const wingCanvas = document.createElement("canvas");
    const wingCtx = wingCanvas.getContext("2d");
    const blurSmallCanvas = document.createElement("canvas");
    const blurSmallCtx = blurSmallCanvas.getContext("2d");
    const blurLayerCanvas = document.createElement("canvas");
    const blurLayerCtx = blurLayerCanvas.getContext("2d");

    let disposed = false;
    let tween = null;
    let observer = null;
    let resizeObserver = null;
    let rafId = 0;
    let refreshRafId = 0;
    let loadStarted = false;
    let latestProgress = 0;
    let videoHasFrame = false;
    let posterImg = null;
    let watermarkSafe = removeWatermark;

    const syncCanvasSize = () => {
      const rect = section.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
    };

    const drawSideWing = (destX, destW, srcX, srcW, dy, dh, isRight) => {
      if (!wingCtx || !blurSmallCtx || !blurLayerCtx || destW <= 0 || srcW <= 0 || dh <= 0) return;
      const w = Math.max(1, Math.round(srcW));
      const h = Math.max(1, Math.round(dh));
      const dwOut = Math.max(1, Math.round(destW));

      if (wingCanvas.width !== w || wingCanvas.height !== h) {
        wingCanvas.width = w;
        wingCanvas.height = h;
      }
      wingCtx.imageSmoothingEnabled = true;
      wingCtx.imageSmoothingQuality = "high";
      wingCtx.drawImage(canvas, srcX, dy, w, h, 0, 0, w, h);

      // Base layer: crisp mirror right at the seam keeps wall tones and marble lip aligned.
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.translate(destX + dwOut, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(wingCanvas, 0, 0, w, h, 0, 0, dwOut, h);
      ctx.restore();

      // Soft depth-of-field blur fades in away from the seam to dissolve shadow symmetry.
      const sw = Math.max(8, Math.round(w / 10));
      const sh = Math.max(16, Math.round(h / 10));
      if (blurSmallCanvas.width !== sw || blurSmallCanvas.height !== sh) {
        blurSmallCanvas.width = sw;
        blurSmallCanvas.height = sh;
      }
      blurSmallCtx.imageSmoothingEnabled = true;
      blurSmallCtx.imageSmoothingQuality = "high";
      blurSmallCtx.drawImage(wingCanvas, 0, 0, w, h, 0, 0, sw, sh);

      if (blurLayerCanvas.width !== dwOut || blurLayerCanvas.height !== h) {
        blurLayerCanvas.width = dwOut;
        blurLayerCanvas.height = h;
      }
      blurLayerCtx.globalCompositeOperation = "source-over";
      blurLayerCtx.clearRect(0, 0, dwOut, h);
      blurLayerCtx.save();
      blurLayerCtx.imageSmoothingEnabled = true;
      blurLayerCtx.imageSmoothingQuality = "high";
      blurLayerCtx.translate(dwOut, 0);
      blurLayerCtx.scale(-1, 1);
      blurLayerCtx.drawImage(blurSmallCanvas, 0, 0, sw, sh, 0, 0, dwOut, h);
      blurLayerCtx.restore();

      // Fade blur in smoothly from seam (0) to outer wing (1).
      blurLayerCtx.globalCompositeOperation = "destination-in";
      const mask = isRight
        ? blurLayerCtx.createLinearGradient(0, 0, dwOut, 0)
        : blurLayerCtx.createLinearGradient(dwOut, 0, 0, 0);
      mask.addColorStop(0, "rgba(0,0,0,0)");
      mask.addColorStop(0.32, "rgba(0,0,0,0.88)");
      mask.addColorStop(1, "rgba(0,0,0,1)");
      blurLayerCtx.fillStyle = mask;
      blurLayerCtx.fillRect(0, 0, dwOut, h);
      blurLayerCtx.globalCompositeOperation = "source-over";

      ctx.drawImage(blurLayerCanvas, destX, dy);

      // Gentle vignette toward the outer bezel keeps focus on the center frame.
      const vig = isRight
        ? ctx.createLinearGradient(destX, 0, destX + dwOut, 0)
        : ctx.createLinearGradient(destX + dwOut, 0, destX, 0);
      vig.addColorStop(0, "rgba(13, 21, 16, 0)");
      vig.addColorStop(1, "rgba(13, 21, 16, 0.28)");
      ctx.fillStyle = vig;
      ctx.fillRect(destX, dy, dwOut, h);
    };

    const drawSource = (source, srcW, srcH) => {
      if (disposed || !srcW || !srcH) return;
      syncCanvasSize();
      const cw = canvas.width;
      const ch = canvas.height;
      const fit = getContainRect(srcW, srcH, cw, ch);
      const dx = Math.round(fit.dx);
      const dy = Math.round(fit.dy);
      const dw = Math.round(fit.dw);
      const dh = Math.round(fit.dh);

      ctx.fillStyle = "#0d1510";
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(source, dx, dy, dw, dh);

      if (watermarkSafe && patchCtx) {
        try {
          const patch = buildCleanCornerPatch(patchCtx, source, srcW, srcH);
          if (patch) {
            const scaleX = dw / srcW;
            const scaleY = dh / srcH;
            ctx.drawImage(
              patchCanvas,
              dx + patch.sx * scaleX,
              dy + patch.sy * scaleY,
              patch.pw * scaleX,
              patch.ph * scaleY
            );
          }
        } catch {
          // Cross-origin source without CORS headers; disable pixel read gracefully.
          watermarkSafe = false;
        }
      }

      // Seamlessly extend left & right margins on viewports wider than 16:9
      // by mirroring the clean patched edge strips (wall + leaf shadows + marble).
      const leftGap = dx;
      const rightStart = dx + dw;
      const rightGap = cw - rightStart;
      const maxSlice = Math.floor(dw * 0.115);
      if (leftGap > 0) {
        const sliceW = Math.min(leftGap, maxSlice);
        drawSideWing(0, leftGap, dx, sliceW, dy, dh, false);
      }
      if (rightGap > 0) {
        const sliceW = Math.min(rightGap, maxSlice);
        drawSideWing(rightStart, rightGap, rightStart - sliceW, sliceW, dy, dh, true);
      }

      setCanvasReady((prev) => (prev ? prev : true));
    };

    const redrawCurrent = () => {
      if (videoHasFrame && video.videoWidth > 0 && video.videoHeight > 0) {
        drawSource(video, video.videoWidth, video.videoHeight);
      } else if (posterImg && posterImg.complete && posterImg.naturalWidth > 0) {
        drawSource(posterImg, posterImg.naturalWidth, posterImg.naturalHeight);
      }
    };

    setFailed(false);

    // Load poster image onto canvas immediately so even frame 0 is full-screen & watermark-free.
    posterImg = new Image();
    posterImg.decoding = "async";
    posterImg.src = poster;
    posterImg.onload = () => {
      if (!disposed && !videoHasFrame) {
        drawSource(posterImg, posterImg.naturalWidth, posterImg.naturalHeight);
      }
    };

    if ("ResizeObserver" in window) {
      resizeObserver = new ResizeObserver(() => {
        if (disposed || refreshRafId) return;
        refreshRafId = window.requestAnimationFrame(() => {
          refreshRafId = 0;
          if (!disposed) {
            redrawCurrent();
            ScrollTrigger.refresh();
          }
        });
      });
      resizeObserver.observe(section);
    }

    // Respect prefers-reduced-motion: show clean static full-screen frame without pinning/scrubbing.
    if (reducedMotion) {
      return () => {
        disposed = true;
        resizeObserver?.disconnect();
        if (refreshRafId) window.cancelAnimationFrame(refreshRafId);
        if (posterImg) posterImg.onload = null;
      };
    }

    const startLoading = () => {
      if (loadStarted || disposed) return;
      loadStarted = true;
      video.preload = "auto";
      video.src = src;
      video.load();
    };

    const computeTargetTime = () => {
      const safeEnd = Math.max(0, video.duration - FRAME_DURATION);
      if (latestProgress <= 0) return 0;
      if (latestProgress >= 1) return safeEnd;
      // Snap to original 24 fps source timestamps to reduce landing on soft interpolated frames.
      const raw = latestProgress * safeEnd;
      const snapped = Math.round(raw * SOURCE_FPS) / SOURCE_FPS;
      return Math.min(safeEnd, Math.max(0, snapped));
    };

    const performSeek = () => {
      if (
        disposed ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        !Number.isFinite(video.duration) ||
        video.duration <= 0
      ) {
        return;
      }

      // Latest-wins: if a seek is in flight, wait for 'seeked' to re-check latestProgress.
      if (video.seeking) return;

      const safeEnd = Math.max(0, video.duration - FRAME_DURATION);
      const target = computeTargetTime();
      const delta = Math.abs(video.currentTime - target);
      const needsBoundarySnap =
        (target === 0 && video.currentTime !== 0) ||
        (target === safeEnd && video.currentTime !== safeEnd);

      if (delta > SEEK_EPSILON || needsBoundarySnap) {
        video.currentTime = target;
      }
    };

    const scheduleSeek = () => {
      if (disposed || rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        performSeek();
      });
    };

    // Create ScrollTrigger immediately so pinning & scroll height never jump when metadata arrives.
    const playhead = { progress: 0 };
    tween = gsap.to(playhead, {
      progress: 1,
      ease: "none",
      onUpdate: () => {
        latestProgress = playhead.progress;
        scheduleSeek();
      },
      scrollTrigger: {
        trigger: section,
        start: "top top",
        end: () => `+=${Math.round(window.innerHeight * scrollDistanceMultiplier)}`,
        pin: true,
        scrub: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
      },
    });

    const markReadyIfUsable = () => {
      if (disposed) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        videoHasFrame = true;
        if (!video.seeking) {
          drawSource(video, video.videoWidth || width, video.videoHeight || height);
        }
        scheduleSeek();
      }
    };

    const onLoadedMetadata = () => {
      if (disposed) return;
      ScrollTrigger.refresh();
      scheduleSeek();
    };

    const onLoadedData = () => markReadyIfUsable();
    const onCanPlay = () => markReadyIfUsable();
    const onSeeked = () => {
      if (disposed) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        videoHasFrame = true;
        drawSource(video, video.videoWidth || width, video.videoHeight || height);
      }
      scheduleSeek();
    };
    const onError = () => {
      if (!disposed) setFailed(true);
    };
    const onPlayGuard = () => {
      if (!video.paused) video.pause();
    };

    video.pause();
    video.addEventListener("loadedmetadata", onLoadedMetadata);
    video.addEventListener("loadeddata", onLoadedData);
    video.addEventListener("canplay", onCanPlay);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    video.addEventListener("play", onPlayGuard);

    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            startLoading();
            observer?.disconnect();
          }
        },
        { rootMargin }
      );
      observer.observe(section);
    } else {
      startLoading();
    }

    return () => {
      disposed = true;
      observer?.disconnect();
      resizeObserver?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      if (refreshRafId) window.cancelAnimationFrame(refreshRafId);
      if (posterImg) posterImg.onload = null;
      tween?.scrollTrigger?.kill();
      tween?.kill();
      video.pause();
      video.removeEventListener("loadedmetadata", onLoadedMetadata);
      video.removeEventListener("loadeddata", onLoadedData);
      video.removeEventListener("canplay", onCanPlay);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      video.removeEventListener("play", onPlayGuard);
      video.removeAttribute("src");
      video.load();
    };
  }, [src, poster, width, height, scrollDistanceMultiplier, rootMargin, removeWatermark, reducedMotion]);

  return (
    <section
      ref={sectionRef}
      className={`masaliq-scroll-section ${className}`.trim()}
      aria-label={sectionLabel}
    >
      <div className="masaliq-video-stage">
        <img
          src={poster}
          width={width}
          height={height}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          className={`masaliq-poster-fallback${canvasReady ? " is-hidden" : ""}`}
        />
        <canvas
          ref={canvasRef}
          className={`masaliq-scroll-canvas${canvasReady ? " is-ready" : ""}`}
          role="img"
          aria-label={videoLabel}
        />
        <video
          ref={videoRef}
          className="masaliq-scroll-video"
          width={width}
          height={height}
          poster={poster}
          muted
          playsInline
          preload="none"
          disablePictureInPicture
          aria-hidden="true"
        />
      </div>

      {failed && (
        <div className="masaliq-video-error" role="status" aria-live="polite">
          <p>
            The product reveal video could not be loaded. Please check your
            connection and refresh to try again.
          </p>
        </div>
      )}
    </section>
  );
}
