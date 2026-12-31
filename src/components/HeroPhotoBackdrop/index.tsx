"use client";

import { useEffect, useRef, useState } from "react";
import hero1 from "@/assets/images/hero/hero-1.webp";
import hero2 from "@/assets/images/hero/hero-2.webp";
import hero3 from "@/assets/images/hero/hero-3.webp";
import hero4 from "@/assets/images/hero/hero-4.webp";
import hero5 from "@/assets/images/hero/hero-5.webp";
import hero6 from "@/assets/images/hero/hero-6.webp";

// Bundled (not remote) so they're small WebPs served with a content hash and
// long-lived caching — a refresh paints the first photo straight from cache.
const PHOTOS = [hero1, hero2, hero3, hero4, hero5, hero6];

const HOLD_MS = 6000;
// Start fetching the next photo a beat after the current one appears, so it
// never competes with the page's own initial load.
const PRELOAD_MS = 2000;

/** Slow crossfading, gently zooming stack of home/property/professional
 * photos behind the hero copy, painted under Hero's gradient overlay.
 *
 * The first photo is visible from the server-rendered HTML with no fade-in,
 * and the slideshow only advances once the next photo is fully decoded. The
 * incoming photo fades in on top of the outgoing one, which stays opaque
 * underneath, so the dark section background never flashes through. Stays on
 * the first photo under prefers-reduced-motion. */
export default function HeroPhotoBackdrop() {
  const [active, setActive] = useState(0);
  const [previous, setPrevious] = useState<number | null>(null);
  // How many photos (from the start) are in the DOM, i.e. allowed to load.
  const [mountedCount, setMountedCount] = useState(1);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;

    const preload = setTimeout(() => {
      setMountedCount((n) => Math.max(n, Math.min(active + 2, PHOTOS.length)));
    }, PRELOAD_MS);

    const advance = setTimeout(async () => {
      // A photo that fails to load is skipped; if none are ready the current
      // one simply stays up.
      for (let step = 1; step < PHOTOS.length; step++) {
        const next = (active + step) % PHOTOS.length;
        if (!imgRefs.current[next]) {
          setMountedCount((n) => Math.max(n, next + 1));
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        const img = imgRefs.current[next];
        // decode() can reject under memory pressure even though the photo
        // loaded fine, so judge by the loaded pixels, not by the rejection.
        await img?.decode().catch(() => {});
        if (cancelled) return;
        if (img?.complete && img.naturalWidth > 0) {
          setPrevious(active);
          setActive(next);
          return;
        }
      }
    }, HOLD_MS);

    return () => {
      cancelled = true;
      clearTimeout(preload);
      clearTimeout(advance);
    };
  }, [active]);

  return (
    <div
      className="hero-photo-backdrop"
      aria-hidden="true"
      style={{ backgroundImage: `url("${PHOTOS[0].blurDataURL}")` }}
    >
      {PHOTOS.slice(0, mountedCount).map((photo, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- already-optimized static asset; decode() needs the raw element
        <img
          key={photo.src}
          ref={(el) => {
            imgRefs.current[i] = el;
          }}
          src={photo.src}
          alt=""
          fetchPriority={i === 0 ? "high" : "low"}
          className={`hero-photo${i === active ? " is-active" : i === previous ? " is-previous" : ""}`}
        />
      ))}
    </div>
  );
}
