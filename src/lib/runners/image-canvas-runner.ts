// Image canvas runner (RUNNER-image-canvas-runner — phase-5).
//
// All operations run on a same-thread <canvas> via the browser's 2D
// rendering context — no library, no server, no upload. Inputs are
// data URLs (any image format the browser can decode: PNG/JPEG/GIF/WebP/SVG).
// Outputs are PNG or JPEG data URLs.
//
// Tools shipped:
//   1. image.image_to_base64        — file/url → data URL
//   2. image.base64_to_image        — data URL → preview + download
//   3. image.image_resize           — explicit width × height (with aspect lock)
//   4. image.image_crop             — x/y/w/h pixel crop
//   5. image.image_rotate           — 90/180/270/arbitrary
//   6. image.image_flip             — horizontal/vertical
//   7. image.image_color_picker     — pick RGB(A) at x/y
//   8. image.image_dominant_color   — k-means (k=1) over downsampled pixels
//   9. image.image_palette          — k-means top-N palette
//  10. image.image_watermark_add    — overlay text watermark at corner+opacity
//  11. image.favicon_generator      — emit 16/32/48/64 PNG data URLs

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error { constructor(m: string) { super(m); this.name = 'ValidationError'; } }
class NotImplementedError extends Error { constructor(m: string) { super(m); this.name = 'NotImplementedError'; } }

// Reclassify atob's raw DOMException on malformed base64 as a ValidationError
// so a corrupt upload reports VALIDATION_FAILED rather than HANDLER_THREW.
function decodeBase64(b64: string): string {
  try { return atob(b64); }
  catch { throw new ValidationError('File is not valid base64 — the upload may be corrupt or truncated.'); }
}

function asString(v: unknown, dflt: string): string { return typeof v === 'string' ? v : dflt; }
function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string' || v.length === 0) throw new ValidationError(`Input '${key}' must be a non-empty string`);
  return v;
}
function asNumber(v: unknown, dflt: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return dflt;
}

function requireBrowser(): void {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') {
    throw new NotImplementedError('Canvas-based image tools require a browser environment.');
  }
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  requireBrowser();
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image — input may not be a valid data URL or supported format'));
    img.src = src;
  });
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  return { canvas, ctx };
}

function toDataUrl(canvas: HTMLCanvasElement, format: string, quality: number): string {
  const mime = format === 'jpeg' || format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  return canvas.toDataURL(mime, mime === 'image/png' ? undefined : quality);
}

// ──────────────────────────────────────────────────────────────────────
// 1. image_to_base64 — echo data URL with metadata.
// ──────────────────────────────────────────────────────────────────────
async function imageToBase64(inputs: RunInputs): Promise<RunOutputs> {
  const dataUrl = requireString(inputs, 'image');
  const img = await loadImage(dataUrl);
  const sizeBytes = Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
  return {
    data_url: dataUrl,
    width: img.naturalWidth,
    height: img.naturalHeight,
    byte_size: sizeBytes,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 2. base64_to_image — validate and surface preview-able data URL.
// ──────────────────────────────────────────────────────────────────────
async function base64ToImage(inputs: RunInputs): Promise<RunOutputs> {
  let input = requireString(inputs, 'base64').trim();
  if (!input.startsWith('data:')) {
    const mime = asString(inputs.mime, 'image/png');
    input = `data:${mime};base64,${input}`;
  }
  const img = await loadImage(input);
  return {
    data_url: input,
    width: img.naturalWidth,
    height: img.naturalHeight,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 3. image_resize
// ──────────────────────────────────────────────────────────────────────
async function imageResize(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  // Read the RAW targets first (0/blank = "auto from aspect ratio"). The old
  // code applied Math.max(1, …) BEFORE the ===0 aspect check, so a 0 could never
  // be seen — leaving one dimension blank produced a 1px-tall image every time.
  const rawW = Math.floor(asNumber(inputs.width, 0));
  const rawH = Math.floor(asNumber(inputs.height, 0));
  const format = asString(inputs.format, 'png');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));
  const img = await loadImage(src);
  if (rawW <= 0 && rawH <= 0) throw new ValidationError(`At least one of width/height must be > 0`);
  let w = rawW;
  let h = rawH;
  if (w <= 0) w = Math.round(img.naturalWidth * (h / img.naturalHeight));
  if (h <= 0) h = Math.round(img.naturalHeight * (w / img.naturalWidth));
  w = Math.max(1, w);
  h = Math.max(1, h);
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  const out = toDataUrl(canvas, format, quality);
  return {
    data_url: out,
    width: w,
    height: h,
    original_width: img.naturalWidth,
    original_height: img.naturalHeight,
    format,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 4. image_crop — x/y/w/h pixel crop.
// ──────────────────────────────────────────────────────────────────────
async function imageCrop(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const img = await loadImage(src);
  const x = Math.max(0, Math.floor(asNumber(inputs.x, 0)));
  const y = Math.max(0, Math.floor(asNumber(inputs.y, 0)));
  const w = Math.max(1, Math.floor(asNumber(inputs.width, img.naturalWidth - x)));
  const h = Math.max(1, Math.floor(asNumber(inputs.height, img.naturalHeight - y)));
  const format = asString(inputs.format, 'png');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));
  if (x + w > img.naturalWidth || y + h > img.naturalHeight) {
    throw new ValidationError(`Crop rect (${x},${y},${w}×${h}) extends beyond image (${img.naturalWidth}×${img.naturalHeight})`);
  }
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
  return {
    data_url: toDataUrl(canvas, format, quality),
    width: w, height: h,
    original_width: img.naturalWidth,
    original_height: img.naturalHeight,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 5. image_rotate
// ──────────────────────────────────────────────────────────────────────
async function imageRotate(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const img = await loadImage(src);
  const degrees = ((asNumber(inputs.degrees, 90) % 360) + 360) % 360;
  const format = asString(inputs.format, 'png');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));
  const rad = degrees * Math.PI / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const outW = Math.round(w * cos + h * sin);
  const outH = Math.round(w * sin + h * cos);
  const { canvas, ctx } = makeCanvas(outW, outH);
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(rad);
  ctx.drawImage(img, -w / 2, -h / 2);
  return {
    data_url: toDataUrl(canvas, format, quality),
    width: outW, height: outH,
    degrees,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 6. image_flip
// ──────────────────────────────────────────────────────────────────────
async function imageFlip(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const img = await loadImage(src);
  const direction = asString(inputs.direction, 'horizontal');
  if (direction !== 'horizontal' && direction !== 'vertical' && direction !== 'both') {
    throw new ValidationError(`direction must be horizontal|vertical|both (got '${direction}')`);
  }
  const format = asString(inputs.format, 'png');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));
  const { canvas, ctx } = makeCanvas(img.naturalWidth, img.naturalHeight);
  const sx = direction === 'horizontal' || direction === 'both' ? -1 : 1;
  const sy = direction === 'vertical' || direction === 'both' ? -1 : 1;
  ctx.translate(sx === -1 ? img.naturalWidth : 0, sy === -1 ? img.naturalHeight : 0);
  ctx.scale(sx, sy);
  ctx.drawImage(img, 0, 0);
  return {
    data_url: toDataUrl(canvas, format, quality),
    width: img.naturalWidth, height: img.naturalHeight,
    direction,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 7. image_color_picker — pick RGBA at coordinate.
// ──────────────────────────────────────────────────────────────────────
function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}
async function imageColorPicker(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const img = await loadImage(src);
  const x = Math.max(0, Math.min(img.naturalWidth - 1, Math.floor(asNumber(inputs.x, 0))));
  const y = Math.max(0, Math.min(img.naturalHeight - 1, Math.floor(asNumber(inputs.y, 0))));
  const { ctx } = makeCanvas(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, 0, 0);
  const pixel = ctx.getImageData(x, y, 1, 1).data;
  const [r, g, b, a] = [pixel[0]!, pixel[1]!, pixel[2]!, pixel[3]!];
  return {
    x, y, r, g, b, a,
    hex: rgbToHex(r, g, b),
    rgba: `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 8. image_dominant_color — naive most-frequent quantised bucket.
// ──────────────────────────────────────────────────────────────────────
function quantisePixels(data: Uint8ClampedArray, bucketBits = 4): Map<string, { r: number; g: number; b: number; count: number }> {
  const mask = ~((1 << (8 - bucketBits)) - 1);
  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) continue; // skip transparent
    const r = data[i]! & mask;
    const g = data[i + 1]! & mask;
    const b = data[i + 2]! & mask;
    const key = `${r},${g},${b}`;
    const entry = buckets.get(key);
    if (entry) {
      entry.r += data[i]!; entry.g += data[i + 1]!; entry.b += data[i + 2]!;
      entry.count += 1;
    } else {
      buckets.set(key, { r: data[i]!, g: data[i + 1]!, b: data[i + 2]!, count: 1 });
    }
  }
  return buckets;
}
async function imageDominantColor(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const img = await loadImage(src);
  // Downsample to ≤128px wide for performance.
  const scale = Math.min(1, 128 / img.naturalWidth);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const { ctx } = makeCanvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const buckets = quantisePixels(data);
  let best: { r: number; g: number; b: number; count: number } | null = null;
  for (const entry of buckets.values()) {
    if (!best || entry.count > best.count) best = entry;
  }
  if (!best || best.count === 0) throw new ValidationError(`Image has no opaque pixels to sample`);
  const r = Math.round(best.r / best.count);
  const g = Math.round(best.g / best.count);
  const b = Math.round(best.b / best.count);
  return {
    hex: rgbToHex(r, g, b), r, g, b,
    rgb: `rgb(${r}, ${g}, ${b})`,
    sample_count: best.count,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 9. image_palette — top-N dominant buckets.
// ──────────────────────────────────────────────────────────────────────
async function imagePalette(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const count = Math.max(2, Math.min(16, Math.floor(asNumber(inputs.count, 6))));
  const img = await loadImage(src);
  const scale = Math.min(1, 128 / img.naturalWidth);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const { ctx } = makeCanvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const buckets = quantisePixels(data);
  const sorted = [...buckets.values()].sort((a, b) => b.count - a.count).slice(0, count);
  const palette = sorted.map(({ r, g, b, count: c }) => {
    const ar = Math.round(r / c);
    const ag = Math.round(g / c);
    const ab = Math.round(b / c);
    return { hex: rgbToHex(ar, ag, ab), r: ar, g: ag, b: ab, count: c };
  });
  return { palette, count: palette.length };
}

// ──────────────────────────────────────────────────────────────────────
// 10. image_watermark_add — overlay text watermark.
// ──────────────────────────────────────────────────────────────────────
async function imageWatermarkAdd(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const text = requireString(inputs, 'text');
  const position = asString(inputs.position, 'bottom-right');
  const opacity = Math.max(0, Math.min(1, asNumber(inputs.opacity, 0.5)));
  const fontColor = asString(inputs.color, '#ffffff');
  const format = asString(inputs.format, 'png');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));
  const img = await loadImage(src);
  const { canvas, ctx } = makeCanvas(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, 0, 0);
  // Font size = ~4% of the shorter dimension.
  const fontSize = Math.max(14, Math.floor(Math.min(img.naturalWidth, img.naturalHeight) * 0.04));
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.fillStyle = fontColor;
  ctx.globalAlpha = opacity;
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 4;
  const metrics = ctx.measureText(text);
  const padding = fontSize * 0.5;
  let x = padding;
  let y = padding + fontSize;
  if (position === 'top-right') { x = img.naturalWidth - metrics.width - padding; y = padding + fontSize; }
  else if (position === 'bottom-left') { x = padding; y = img.naturalHeight - padding; }
  else if (position === 'bottom-right') { x = img.naturalWidth - metrics.width - padding; y = img.naturalHeight - padding; }
  else if (position === 'center') { x = (img.naturalWidth - metrics.width) / 2; y = (img.naturalHeight + fontSize) / 2; }
  ctx.fillText(text, x, y);
  return {
    data_url: toDataUrl(canvas, format, quality),
    width: img.naturalWidth,
    height: img.naturalHeight,
    position,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 11. favicon_generator — emit 16/32/48/64 PNG data URLs.
// ──────────────────────────────────────────────────────────────────────
const FAVICON_SIZES = [16, 32, 48, 64, 128, 192] as const;
async function faviconGenerator(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const img = await loadImage(src);
  const sizes: Record<string, string> = {};
  for (const size of FAVICON_SIZES) {
    const { canvas, ctx } = makeCanvas(size, size);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, size, size);
    sizes[String(size)] = canvas.toDataURL('image/png');
  }
  return {
    sizes,
    sizes_emitted: FAVICON_SIZES as readonly number[],
  };
}

// ──────────────────────────────────────────────────────────────────────
// 12. image_compress — JPEG/WebP quality compression via Canvas.
// ──────────────────────────────────────────────────────────────────────
function dataUrlByteSize(s: string): number {
  const comma = s.indexOf(',');
  const base64 = comma === -1 ? s : s.slice(comma + 1);
  return Math.floor(base64.length * 0.75);
}
async function imageCompress(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.7)));
  const format = asString(inputs.format, 'jpeg');
  if (format === 'png') {
    throw new ValidationError(`PNG is lossless — compression quality has no effect. Use JPEG or WebP for lossy compression.`);
  }
  const img = await loadImage(src);
  const { canvas, ctx } = makeCanvas(img.naturalWidth, img.naturalHeight);
  // Paint white background for JPEG (no alpha).
  if (format === 'jpeg' || format === 'jpg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);
  const out = toDataUrl(canvas, format, quality);
  const originalBytes = dataUrlByteSize(src);
  const compressedBytes = dataUrlByteSize(out);
  return {
    data_url: out,
    width: canvas.width,
    height: canvas.height,
    original_byte_size: originalBytes,
    compressed_byte_size: compressedBytes,
    reduction_pct: originalBytes > 0 ? Math.round(((originalBytes - compressedBytes) / originalBytes) * 1000) / 10 : 0,
    quality,
    format,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 13. image_convert — PNG ↔ JPEG ↔ WebP via Canvas. Skips HEIC.
// ──────────────────────────────────────────────────────────────────────
async function imageConvert(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const format = asString(inputs.format, 'png');
  if (!['png', 'jpeg', 'jpg', 'webp'].includes(format)) {
    throw new ValidationError(`format must be one of png / jpeg / webp (got '${format}')`);
  }
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));
  const img = await loadImage(src);
  const { canvas, ctx } = makeCanvas(img.naturalWidth, img.naturalHeight);
  if (format === 'jpeg' || format === 'jpg') {
    // JPEG has no alpha — paint white background.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);
  return {
    data_url: toDataUrl(canvas, format, quality),
    width: canvas.width,
    height: canvas.height,
    format,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 14. exif_viewer — read EXIF/XMP/IPTC metadata via ExifReader.
// ──────────────────────────────────────────────────────────────────────
async function exifViewer(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const ExifReader = (await import('exifreader')).default;
  // Convert data URL to ArrayBuffer.
  const comma = src.indexOf(',');
  const base64 = comma === -1 ? src : src.slice(comma + 1);
  const bin = decodeBase64(base64);
  const buf = new ArrayBuffer(bin.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  // ExifReader.load(buffer, { expanded: true }) returns synchronously for
  // ArrayBuffer input, even though the type declaration claims Promise.
  // Cast through unknown to bypass the bogus signature.
  let tags: Record<string, unknown>;
  try {
    tags = ExifReader.load(buf, { expanded: true }) as unknown as Record<string, unknown>;
  }
  catch (e) { throw new ValidationError(`No readable EXIF data: ${e instanceof Error ? e.message : String(e)}`); }
  // Flatten relevant tags into a UI-friendly shape.
  const flatten = (group: Record<string, unknown> | undefined): Record<string, string | number> => {
    const out: Record<string, string | number> = {};
    if (!group) return out;
    for (const [k, v] of Object.entries(group)) {
      if (v && typeof v === 'object' && 'description' in v) {
        const desc = (v as { description?: unknown }).description;
        if (typeof desc === 'string' || typeof desc === 'number') out[k] = desc;
      }
    }
    return out;
  };
  return {
    exif: flatten(tags.exif as Record<string, unknown> | undefined),
    iptc: flatten(tags.iptc as Record<string, unknown> | undefined),
    xmp: flatten(tags.xmp as Record<string, unknown> | undefined),
    gps: flatten(tags.gps as Record<string, unknown> | undefined),
    file: flatten(tags.file as Record<string, unknown> | undefined),
  };
}

// ──────────────────────────────────────────────────────────────────────
// 15. heic_to_jpg — convert HEIC/HEIF → JPEG via heic2any (lazy-loaded).
// ──────────────────────────────────────────────────────────────────────
async function heicToJpg(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.9)));
  requireBrowser();
  // Convert data URL to Blob.
  const comma = src.indexOf(',');
  const meta = comma === -1 ? '' : src.slice(0, comma);
  const base64 = comma === -1 ? src : src.slice(comma + 1);
  const mime = /data:([^;]+)/.exec(meta)?.[1] ?? 'image/heic';
  const bin = decodeBase64(base64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const inBlob = new Blob([buf], { type: mime });
  // heic2any only ships as ESM with side effects — lazy import keeps the
  // ~700 KB out of the initial bundle.
  const { default: heic2any } = await import('heic2any');
  let outBlob: Blob;
  try {
    const result = await heic2any({ blob: inBlob, toType: 'image/jpeg', quality });
    outBlob = Array.isArray(result) ? result[0]! : result;
  } catch (e) {
    throw new ValidationError(`HEIC conversion failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  // Blob → data URL.
  const reader = new FileReader();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read converted JPEG'));
    reader.readAsDataURL(outBlob);
  });
  return {
    data_url: dataUrl,
    output_format: 'image/jpeg',
    quality,
    input_byte_size: inBlob.size,
    output_byte_size: outBlob.size,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 17. image_filters — brightness/contrast/saturation/grayscale/sepia/
//     invert/hue-rotate/blur via the canvas `filter` property. All eight
//     are composited in one pass; every value is clamped to a safe range.
// ──────────────────────────────────────────────────────────────────────
async function imageFilters(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const img = await loadImage(src);
  const brightness = Math.max(0, Math.min(300, asNumber(inputs.brightness, 100)));
  const contrast = Math.max(0, Math.min(300, asNumber(inputs.contrast, 100)));
  const saturate = Math.max(0, Math.min(300, asNumber(inputs.saturate, 100)));
  const grayscale = Math.max(0, Math.min(100, asNumber(inputs.grayscale, 0)));
  const sepia = Math.max(0, Math.min(100, asNumber(inputs.sepia, 0)));
  const invert = Math.max(0, Math.min(100, asNumber(inputs.invert, 0)));
  const hueRotate = Math.max(0, Math.min(360, asNumber(inputs.hue_rotate, 0)));
  const blur = Math.max(0, Math.min(50, asNumber(inputs.blur, 0)));
  const format = asString(inputs.format, 'png');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));

  const filter = [
    `brightness(${brightness}%)`,
    `contrast(${contrast}%)`,
    `saturate(${saturate}%)`,
    `grayscale(${grayscale}%)`,
    `sepia(${sepia}%)`,
    `invert(${invert}%)`,
    `hue-rotate(${hueRotate}deg)`,
    `blur(${blur}px)`,
  ].join(' ');

  const { canvas, ctx } = makeCanvas(img.naturalWidth, img.naturalHeight);
  ctx.filter = filter;
  ctx.drawImage(img, 0, 0);
  return {
    data_url: toDataUrl(canvas, format, quality),
    width: img.naturalWidth,
    height: img.naturalHeight,
    filter,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 18. profile_photo_maker — center-crop the largest square, resize to a
//     target size, optionally mask to a circle (transparent corners →
//     forced PNG). Square output honours the requested format.
// ──────────────────────────────────────────────────────────────────────
async function profilePhotoMaker(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const img = await loadImage(src);
  const size = Math.max(16, Math.min(2048, Math.round(asNumber(inputs.size, 400))));
  const shape = asString(inputs.shape, 'circle');
  if (shape !== 'circle' && shape !== 'square') {
    throw new ValidationError(`shape must be circle|square (got '${shape}')`);
  }
  // Circle output needs alpha → force PNG; square honours requested format.
  const format = shape === 'circle' ? 'png' : asString(inputs.format, 'png');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));

  // Center-crop the largest square from the source.
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = Math.floor((img.naturalWidth - side) / 2);
  const sy = Math.floor((img.naturalHeight - side) / 2);

  const { canvas, ctx } = makeCanvas(size, size);
  if (shape === 'circle') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    ctx.restore();
  } else {
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  }
  return {
    data_url: toDataUrl(canvas, format, quality),
    width: size,
    height: size,
    shape,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 19. image_splitter — slice an image into a rows×cols grid of tiles.
//     The last row/column absorbs the floor() remainder so no pixels are
//     dropped. Returns one data URL per tile.
// ──────────────────────────────────────────────────────────────────────
async function imageSplitter(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'image');
  const img = await loadImage(src);
  const rows = Math.max(1, Math.min(20, Math.round(asNumber(inputs.rows, 2))));
  const cols = Math.max(1, Math.min(20, Math.round(asNumber(inputs.cols, 2))));
  const format = asString(inputs.format, 'png');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));
  const baseW = Math.floor(img.naturalWidth / cols);
  const baseH = Math.floor(img.naturalHeight / rows);
  if (baseW < 1 || baseH < 1) {
    throw new ValidationError(`Image ${img.naturalWidth}×${img.naturalHeight} is too small for a ${rows}×${cols} grid`);
  }
  const tiles: Array<{ data_url: string; row: number; col: number; index: number; width: number; height: number }> = [];
  let index = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const w = c === cols - 1 ? img.naturalWidth - baseW * c : baseW;
      const h = r === rows - 1 ? img.naturalHeight - baseH * r : baseH;
      const { canvas, ctx } = makeCanvas(w, h);
      ctx.drawImage(img, baseW * c, baseH * r, w, h, 0, 0, w, h);
      tiles.push({ data_url: toDataUrl(canvas, format, quality), row: r, col: c, index, width: w, height: h });
      index += 1;
    }
  }
  return { tiles, rows, cols, tile_count: tiles.length };
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'image.image_to_base64': imageToBase64,
  'image.base64_to_image': base64ToImage,
  'image.image_resize': imageResize,
  'image.image_crop': imageCrop,
  'image.image_rotate': imageRotate,
  'image.image_flip': imageFlip,
  'image.image_color_picker': imageColorPicker,
  'image.image_dominant_color': imageDominantColor,
  'image.image_palette': imagePalette,
  'image.image_watermark_add': imageWatermarkAdd,
  'image.favicon_generator': faviconGenerator,
  'image.image_compress': imageCompress,
  'image.image_convert': imageConvert,
  'image.exif_viewer': exifViewer,
  'image.image_metadata': exifViewer, // alias — same EXIF/XMP/IPTC reader
  'image.heic_to_jpg': heicToJpg,
  'image.image_filters': imageFilters,
  'image.profile_photo_maker': profilePhotoMaker,
  'image.image_splitter': imageSplitter,
};

export const IMAGE_CANVAS_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'image-canvas-runner';

export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = utf8ByteLength(opts.inputs);

  telemetry.toolRunStarted({ runId, toolId, toolSlug, userId, isAnonymous, inputByteSize, runnerKey: RUNNER_KEY });

  const handler = HANDLERS[toolId];
  if (!handler) {
    const result: RunFailure = {
      ok: false, errorCode: 'UNKNOWN_TOOL',
      errorMessage: `image-canvas-runner does not handle tool '${toolId}'`,
      durationMs: performance.now() - start,
    };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs: result.durationMs, errorCode: result.errorCode, errorMessage: result.errorMessage });
    return result;
  }
  try {
    const outputs = await handler(opts.inputs);
    const durationMs = performance.now() - start;
    const outputByteSize = utf8ByteLength(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, outputByteSize, outputStorageStrategy: 'inline' });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED'
      : err instanceof NotImplementedError ? 'NOT_IMPLEMENTED' : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage });
    return result;
  }
}

export const imageCanvasRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['image']),
  run,
};

export default imageCanvasRunner;
