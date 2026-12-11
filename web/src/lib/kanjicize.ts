export type ColorModeId =
  | "true-color"
  | "monochrome"
  | "phosphor-green"
  | "amber-crt";

export interface CharPreset {
  id: string;
  label: string;
  chars: string;
  defaultAspect: number;
  description: string;
}

export interface ColorModeOption {
  id: ColorModeId;
  label: string;
  description: string;
  swatch: [string, string, string];
}

export interface KanjicizeOptions {
  /** Horizontal character count (columns). Analogous to quality in toimage.py. */
  quality: number;
  /** Ordered character density ramp. */
  chars: string;
  /** Reverses the character ramp (equivalent to Python chars[::-1]). */
  reverseChars: boolean;
  /** Color mapping strategy. */
  colorMode: ColorModeId;
  /** Brightness offset from -100 to 100. */
  brightness: number;
  /** Contrast offset from -100 to 100. */
  contrast: number;
  /** Color saturation percentage from 0 to 200 (applies to true-color). */
  saturation: number;
  /** Horizontal mirror (useful for front-facing webcams). */
  mirror: boolean;
  /** Width-to-height ratio of each character cell (1.0 for square Kanji, ~0.56 for ASCII). */
  charAspectRatio: number;
}

export interface GridMetrics {
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  canvasWidth: number;
  canvasHeight: number;
}

/** Fixed dark terminal canvas background & fallback placeholder text color. */
export const CANVAS_BACKGROUND = "#09090b";
export const CANVAS_FALLBACK_TEXT = "#fafafa";

/** Default Kanji ramp from main.py (dense -> sparse). */
export const DEFAULT_KANJI_CHARS = "鬱森冊花代日三二一丶";

export const CHAR_PRESETS: readonly CharPreset[] = [
  {
    id: "kanji-classic",
    label: "Classic Kanji",
    chars: DEFAULT_KANJI_CHARS,
    defaultAspect: 1.0,
    description: "Original main.py ramp (鬱 → 丶)",
  },
  {
    id: "ascii",
    label: "Classic ASCII",
    chars: "@%#*+=-:. ",
    defaultAspect: 0.56,
    description: "Traditional half-width ASCII characters",
  },
];

export const COLOR_MODES: readonly ColorModeOption[] = [
  {
    id: "true-color",
    label: "True Color (RGB)",
    description: "24-bit pixel colors (colors.py rgb_to_ansi)",
    swatch: ["#f43f5e", "#22c55e", "#38bdf8"],
  },
  {
    id: "monochrome",
    label: "Intensity Palette",
    description: "Quantized grayscale steps (colors.py)",
    swatch: ["#27272a", "#71717a", "#f4f4f5"],
  },
  {
    id: "phosphor-green",
    label: "Phosphor CRT",
    description: "Classic P1 green terminal glow",
    swatch: ["#064e3b", "#22c55e", "#bbf7d0"],
  },
  {
    id: "amber-crt",
    label: "Amber Terminal",
    description: "Warm P3 amber monitor phosphor",
    swatch: ["#78350f", "#f59e0b", "#fef3c7"],
  },
];

export const DEFAULT_OPTIONS: KanjicizeOptions = {
  quality: 72,
  chars: DEFAULT_KANJI_CHARS,
  reverseChars: true,
  colorMode: "true-color",
  brightness: 0,
  contrast: 10,
  saturation: 110,
  mirror: false,
  charAspectRatio: 1.0,
};

/** Port of colors.py quantized monochrome palette (dark -> bright). */
const MONOCHROME_PALETTE: readonly [number, number, number][] = [
  [39, 39, 42],
  [82, 82, 91],
  [161, 161, 170],
  [212, 212, 216],
  [244, 244, 245],
  [255, 255, 255],
];

/** Splits a Unicode string into grapheme/code-point characters safely. */
export function splitRampChars(chars: string, reverse: boolean): string[] {
  const list = Array.from(chars.length > 0 ? chars : DEFAULT_KANJI_CHARS);
  return reverse ? [...list].reverse() : list;
}

function clampByte(value: number): number {
  if (value < 0) return 0;
  if (value > 255) return 255;
  return value | 0;
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function interpolateStops(
  stops: readonly [
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ],
  t: number
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped < 0.5) {
    const k = clamped * 2;
    return [
      lerpChannel(stops[0][0], stops[1][0], k),
      lerpChannel(stops[0][1], stops[1][1], k),
      lerpChannel(stops[0][2], stops[1][2], k),
    ];
  }
  const k = (clamped - 0.5) * 2;
  return [
    lerpChannel(stops[1][0], stops[2][0], k),
    lerpChannel(stops[1][1], stops[2][1], k),
    lerpChannel(stops[1][2], stops[2][2], k),
  ];
}

function resolvePixelColor(
  r: number,
  g: number,
  b: number,
  intensity: number,
  options: KanjicizeOptions
): [number, number, number] {
  const t = intensity / 255;

  switch (options.colorMode) {
    case "true-color": {
      if (options.saturation === 100) {
        return [r, g, b];
      }
      const sat = options.saturation / 100;
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      return [
        clampByte(gray + (r - gray) * sat),
        clampByte(gray + (g - gray) * sat),
        clampByte(gray + (b - gray) * sat),
      ];
    }
    case "monochrome": {
      const bucket = Math.min(
        Math.floor((intensity * (MONOCHROME_PALETTE.length - 1)) / 255),
        MONOCHROME_PALETTE.length - 1
      );
      return MONOCHROME_PALETTE[bucket];
    }
    case "phosphor-green":
      return interpolateStops(
        [
          [5, 46, 22],
          [34, 197, 94],
          [220, 252, 231],
        ],
        t
      );
    case "amber-crt":
      return interpolateStops(
        [
          [69, 26, 3],
          [245, 158, 11],
          [254, 243, 199],
        ],
        t
      );
  }
}

/** Computes output grid & high-DPI target canvas dimensions. */
export function computeGridMetrics(
  srcWidth: number,
  srcHeight: number,
  options: KanjicizeOptions,
  targetRenderWidth = 1080
): GridMetrics {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  const cols = Math.max(16, Math.min(200, Math.round(options.quality)));
  const aspect = Math.max(0.4, Math.min(1.6, options.charAspectRatio));
  const rows = Math.max(
    1,
    Math.round(((cols * safeSrcH) / safeSrcW) * aspect)
  );

  const cellWidth = Math.max(6, Math.floor(targetRenderWidth / cols));
  const cellHeight = Math.max(6, Math.round(cellWidth / aspect));

  return {
    cols,
    rows,
    cellWidth,
    cellHeight,
    canvasWidth: cols * cellWidth,
    canvasHeight: rows * cellHeight,
  };
}

function adjustPixel(
  r: number,
  g: number,
  b: number,
  brightnessOffset: number,
  contrastFactor: number
): [number, number, number] {
  const nr = clampByte(contrastFactor * (r - 128) + 128 + brightnessOffset);
  const ng = clampByte(contrastFactor * (g - 128) + 128 + brightnessOffset);
  const nb = clampByte(contrastFactor * (b - 128) + 128 + brightnessOffset);
  return [nr, ng, nb];
}

/**
 * Samples a video/image/canvas frame into an offscreen pixel buffer
 * matching the requested character grid dimensions.
 */
export function sampleSourceFrame(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  cols: number,
  rows: number,
  samplerCanvas: HTMLCanvasElement,
  mirror: boolean
): ImageData | null {
  if (srcWidth <= 0 || srcHeight <= 0 || cols <= 0 || rows <= 0) {
    return null;
  }

  if (samplerCanvas.width !== cols || samplerCanvas.height !== rows) {
    samplerCanvas.width = cols;
    samplerCanvas.height = rows;
  }

  const ctx = samplerCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.save();
  ctx.clearRect(0, 0, cols, rows);
  if (mirror) {
    ctx.translate(cols, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, 0, 0, cols, rows);
  ctx.restore();

  return ctx.getImageData(0, 0, cols, rows);
}

/**
 * Renders ImageData into a stylized Kanji art canvas.
 * Rewrites the Python toimage.py + colors.py pipeline for 60fps canvas rendering.
 */
export function renderImageDataToKanjiCanvas(
  imageData: ImageData,
  outputCanvas: HTMLCanvasElement,
  metrics: GridMetrics,
  options: KanjicizeOptions
): void {
  const ctx = outputCanvas.getContext("2d", { alpha: false });
  if (!ctx) return;

  const { cols, rows, cellWidth, cellHeight, canvasWidth, canvasHeight } =
    metrics;
  if (
    outputCanvas.width !== canvasWidth ||
    outputCanvas.height !== canvasHeight
  ) {
    outputCanvas.width = canvasWidth;
    outputCanvas.height = canvasHeight;
  }

  ctx.fillStyle = CANVAS_BACKGROUND;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const ramp = splitRampChars(options.chars, options.reverseChars);
  const rampMaxIdx = Math.max(1, ramp.length - 1);
  const brightnessOffset = (options.brightness / 100) * 128;
  const cVal = (options.contrast / 100) * 255;
  const contrastFactor =
    (259 * (cVal + 255)) / Math.max(1, 255 * (259 - cVal));

  const fontPx = Math.max(6, Math.round(Math.min(cellWidth, cellHeight) * 0.94));
  ctx.font = `600 ${fontPx}px "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Noto Sans JP", "Noto Sans CJK JP", ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const data = imageData.data;
  const halfW = cellWidth * 0.5;
  const halfH = cellHeight * 0.52;

  for (let y = 0; y < rows; y++) {
    const rowOffset = y * cols;
    const py = y * cellHeight + halfH;

    for (let x = 0; x < cols; x++) {
      const idx = (rowOffset + x) * 4;
      const alpha = data[idx + 3];
      if (alpha < 12) continue;

      const [r, g, b] = adjustPixel(
        data[idx],
        data[idx + 1],
        data[idx + 2],
        brightnessOffset,
        contrastFactor
      );

      // ITU-R 601-2 luma transform matching Pillow's ImageOps.grayscale
      const intensity = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      const charIndex = Math.floor((intensity * rampMaxIdx) / 255);
      const glyph = ramp[charIndex] ?? " ";
      if (glyph === " " || glyph === "　") continue;

      const [fr, fg, fb] = resolvePixelColor(r, g, b, intensity, options);

      ctx.fillStyle = `rgb(${fr},${fg},${fb})`;
      ctx.fillText(glyph, x * cellWidth + halfW, py);
    }
  }
}

/**
 * Generates plain text or 24-bit ANSI escape output (matching colors.py)
 * from the sampled ImageData frame.
 */
export function formatKanjiTextOutput(
  imageData: ImageData,
  cols: number,
  rows: number,
  options: KanjicizeOptions,
  format: "plain" | "ansi"
): string {
  const ramp = splitRampChars(options.chars, options.reverseChars);
  const rampMaxIdx = Math.max(1, ramp.length - 1);
  const brightnessOffset = (options.brightness / 100) * 128;
  const cVal = (options.contrast / 100) * 255;
  const contrastFactor =
    (259 * (cVal + 255)) / Math.max(1, 255 * (259 - cVal));

  const data = imageData.data;
  const lines: string[] = [];

  for (let y = 0; y < rows; y++) {
    let line = "";
    const rowOffset = y * cols;

    for (let x = 0; x < cols; x++) {
      const idx = (rowOffset + x) * 4;
      const [r, g, b] = adjustPixel(
        data[idx],
        data[idx + 1],
        data[idx + 2],
        brightnessOffset,
        contrastFactor
      );
      const intensity = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      const charIndex = Math.floor((intensity * rampMaxIdx) / 255);
      const glyph = ramp[charIndex] ?? " ";

      if (format === "plain") {
        line += glyph;
      } else {
        const [fr, fg, fb] = resolvePixelColor(r, g, b, intensity, options);
        line += `\x1b[38;2;${fr};${fg};${fb}m${glyph}`;
      }
    }

    if (format === "ansi") {
      line += "\x1b[0m";
    }
    lines.push(line);
  }

  return lines.join("\n");
}
