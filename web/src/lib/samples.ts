export interface SampleImageSpec {
  id: string;
  label: string;
  description: string;
}

export const SAMPLE_IMAGES: readonly SampleImageSpec[] = [
  {
    id: "fuji-sunrise",
    label: "Mt. Fuji Sunrise",
    description: "Warm gradient sky, sun disc & layered peaks",
  },
  {
    id: "neon-torii",
    label: "Tori",
    description: "High-contrast crimson gate on twilight lake",
  },
];

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Pure SVG artwork data URL (SSR-safe, deterministic, canvas-safe). */
export function createSampleImageDataUrl(sampleId: string): string {
  if (sampleId === "neon-torii") {
    return svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 480" width="720" height="480">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#090d1f"/>
      <stop offset="55%" stop-color="#1e1b4b"/>
      <stop offset="56%" stop-color="#09090b"/>
      <stop offset="100%" stop-color="#020617"/>
    </linearGradient>
    <radialGradient id="moon" cx="50%" cy="36%" r="32%">
      <stop offset="0%" stop-color="#fef3c7"/>
      <stop offset="40%" stop-color="#f43f5e" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#f43f5e" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="720" height="480" fill="url(#bg)"/>
  <circle cx="360" cy="175" r="160" fill="url(#moon)"/>
  <g fill="#ef4444">
    <rect x="215" y="104" width="290" height="18" rx="4"/>
    <rect x="230" y="120" width="260" height="22"/>
    <rect x="250" y="164" width="220" height="16"/>
    <rect x="268" y="120" width="24" height="175"/>
    <rect x="428" y="120" width="24" height="175"/>
  </g>
  <g opacity="0.55">
    <rect x="250" y="305" width="220" height="5" fill="#f43f5e"/>
    <rect x="262" y="320" width="196" height="5" fill="#38bdf8"/>
    <rect x="275" y="335" width="170" height="5" fill="#f43f5e"/>
    <rect x="288" y="350" width="144" height="5" fill="#38bdf8"/>
    <rect x="302" y="365" width="116" height="5" fill="#f43f5e"/>
    <rect x="316" y="380" width="88" height="5" fill="#38bdf8"/>
  </g>
</svg>`);
  }

  return svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 480" width="720" height="480">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="45%" stop-color="#be123c"/>
      <stop offset="85%" stop-color="#fb923c"/>
      <stop offset="100%" stop-color="#fde047"/>
    </linearGradient>
    <radialGradient id="sun" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="60%" stop-color="#fef08a"/>
      <stop offset="100%" stop-color="#fb923c" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#312e81"/>
      <stop offset="100%" stop-color="#09090b"/>
    </linearGradient>
  </defs>
  <rect width="720" height="405" fill="url(#sky)"/>
  <circle cx="510" cy="155" r="84" fill="url(#sun)"/>
  <polygon points="60,420 295,175 395,175 660,420" fill="#1e1b4b"/>
  <polygon points="295,175 395,175 445,224 392,210 348,232 304,208 248,226" fill="#f8fafc"/>
  <rect y="405" width="720" height="75" fill="url(#water)"/>
</svg>`);
}

/**
 * Starts a procedural 30fps animation loop on an offscreen canvas and exposes
 * its MediaStream so Video mode can showcase live video-to-kanji processing
 * even before the user uploads a local file.
 */
export function startProceduralDemoStream(): {
  stream: MediaStream;
  stop: () => void;
} {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");

  let rafId = 0;
  const start = performance.now();

  const draw = (now: number) => {
    const t = (now - start) / 1000;
    if (ctx) {
      const grad = ctx.createLinearGradient(
        0,
        0,
        640 * Math.cos(t * 0.4),
        360
      );
      grad.addColorStop(0, "#09090b");
      grad.addColorStop(0.5, "#1e1b4b");
      grad.addColorStop(1, "#0f172a");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 640, 360);

      for (let i = 0; i < 5; i++) {
        const angle = t * (0.9 + i * 0.15) + i * 1.25;
        const cx = 320 + Math.cos(angle) * (120 + i * 24);
        const cy = 180 + Math.sin(angle * 1.3) * (65 + i * 10);
        const r = 46 + Math.sin(t * 2 + i) * 10;

        const hue = (t * 45 + i * 62) % 360;
        const orb = ctx.createRadialGradient(cx, cy, 4, cx, cy, r * 1.7);
        orb.addColorStop(0, "#ffffff");
        orb.addColorStop(0.4, `hsl(${hue} 90% 60%)`);
        orb.addColorStop(1, `hsla(${hue} 90% 50% / 0)`);
        ctx.fillStyle = orb;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(320, 180);
      ctx.rotate(Math.sin(t * 0.7) * 0.18);
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.font = "700 118px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const glyphs = ["漢字", "光影", "森羅", "夢現"];
      const current = glyphs[Math.floor(t / 2.5) % glyphs.length];
      ctx.fillText(current, 0, 0);
      ctx.restore();
    }
    rafId = requestAnimationFrame(draw);
  };

  rafId = requestAnimationFrame(draw);
  const stream = canvas.captureStream(30);

  return {
    stream,
    stop: () => {
      cancelAnimationFrame(rafId);
      stream.getTracks().forEach((track) => track.stop());
    },
  };
}
