import {
  computeLuminance,
  computeLuminanceFloat,
  type RawImageBuffer,
} from "@/lib/imageProcessing";
import type { ImageStats, PipelineStep } from "@/types/enhancement";

/**
 * Computes luminance statistics (mean, stdDev, entropy, min, max, 256-bin histogram)
 * from RGBA pixel bytes.
 */
export function computeImageStats(data: Uint8ClampedArray): ImageStats {
  const histogram = new Array<number>(256).fill(0);
  const pixelCount = data.length / 4;

  if (pixelCount === 0) {
    return { mean: 0, stdDev: 0, entropy: 0, min: 0, max: 0, histogram };
  }

  let sum = 0;
  let min = 255;
  let max = 0;

  for (let i = 0; i < data.length; i += 4) {
    const lum = computeLuminance(data[i], data[i + 1], data[i + 2]);
    histogram[lum]++;
    sum += lum;
    if (lum < min) min = lum;
    if (lum > max) max = lum;
  }

  const mean = sum / pixelCount;
  let varianceSum = 0;
  let entropy = 0;

  for (let v = 0; v < 256; v++) {
    const count = histogram[v];
    if (count === 0) continue;
    const diff = v - mean;
    varianceSum += count * diff * diff;
    const prob = count / pixelCount;
    entropy -= prob * Math.log2(prob);
  }

  const stdDev = Math.sqrt(varianceSum / pixelCount);

  return {
    mean: Number(mean.toFixed(2)),
    stdDev: Number(stdDev.toFixed(2)),
    entropy: Number(entropy.toFixed(3)),
    min,
    max,
    histogram,
  };
}

export interface QualitativeEvaluation {
  status: "improved" | "neutral";
  summary: string;
}

/**
 * Produces an evidence-based qualitative note comparing before/after statistics
 * against Assignment Goal 1 (visual quality for humans).
 */
export function buildQualitativeEvaluation(
  before: ImageStats,
  after: ImageStats,
  steps: readonly PipelineStep[]
): QualitativeEvaluation {
  const meanDelta = after.mean - before.mean;
  const stdDelta = after.stdDev - before.stdDev;
  const entropyDelta = after.entropy - before.entropy;

  const observations: string[] = [];

  if (meanDelta > 3) {
    observations.push(
      `mean luminance rose by +${meanDelta.toFixed(2)} (${before.mean.toFixed(1)} -> ${after.mean.toFixed(1)}), lifting shadow detail`
    );
  } else if (meanDelta < -3) {
    observations.push(
      `mean luminance shifted by ${meanDelta.toFixed(2)} (${before.mean.toFixed(1)} -> ${after.mean.toFixed(1)})`
    );
  }

  if (stdDelta > 1.5) {
    observations.push(
      `contrast (stdDev) increased by +${stdDelta.toFixed(2)} (${before.stdDev.toFixed(1)} -> ${after.stdDev.toFixed(1)})`
    );
  }

  if (entropyDelta > 0.05) {
    observations.push(
      `Shannon entropy rose by +${entropyDelta.toFixed(3)} bits, indicating richer tonal information`
    );
  }

  const pipelineSummary = steps.map((s) => s.label).join(" -> ");
  if (observations.length === 0) {
    return {
      status: "neutral",
      summary: `Pipeline (${pipelineSummary}) produced subtle local adjustments without large global histogram shifts (mean ${meanDelta >= 0 ? "+" : ""}${meanDelta.toFixed(2)}, stdDev ${stdDelta >= 0 ? "+" : ""}${stdDelta.toFixed(2)}).`,
    };
  }

  return {
    status: "improved",
    summary: `Goal 1 supported via ${pipelineSummary}: ${observations.join("; ")}.`,
  };
}

// ---------------------------------------------------------------------------
// Reference-based and no-reference quality metrics (Goal 5)
// ---------------------------------------------------------------------------

/** Float BT.601 luminance plane of an RGBA buffer. */
function lumaPlane(img: RawImageBuffer): Float32Array {
  const n = img.width * img.height;
  const out = new Float32Array(n);
  const d = img.data;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    out[i] = computeLuminanceFloat(d[p], d[p + 1], d[p + 2]);
  }
  return out;
}

function assertSameSize(a: RawImageBuffer, b: RawImageBuffer): void {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error("Image dimensions must match to compute a reference-based metric.");
  }
}

/**
 * PSNR (dB) on luminance, peak = 255. Returns Infinity for identical images.
 */
export function computePSNR(a: RawImageBuffer, b: RawImageBuffer): number {
  assertSameSize(a, b);
  const la = lumaPlane(a);
  const lb = lumaPlane(b);
  let sse = 0;
  for (let i = 0; i < la.length; i++) {
    const d = la[i] - lb[i];
    sse += d * d;
  }
  const mse = sse / Math.max(1, la.length);
  if (mse === 0) return Infinity;
  return 10 * Math.log10((255 * 255) / mse);
}

function gaussianKernel(size: number, sigma: number): Float32Array {
  const k = new Float32Array(size);
  const c = (size - 1) / 2;
  let sum = 0;
  for (let i = 0; i < size; i++) {
    k[i] = Math.exp(-((i - c) * (i - c)) / (2 * sigma * sigma));
    sum += k[i];
  }
  for (let i = 0; i < size; i++) k[i] /= sum;
  return k;
}

/** Separable "valid" Gaussian filtering: output is (w-n+1) x (h-n+1). */
function filterValid(src: Float32Array, w: number, h: number, k: Float32Array): Float32Array {
  const n = k.length;
  const ow = w - n + 1;
  const oh = h - n + 1;
  const tmp = new Float32Array(ow * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < ow; x++) {
      let acc = 0;
      for (let t = 0; t < n; t++) acc += src[row + x + t] * k[t];
      tmp[y * ow + x] = acc;
    }
  }
  const out = new Float32Array(ow * oh);
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      let acc = 0;
      for (let t = 0; t < n; t++) acc += tmp[(y + t) * ow + x] * k[t];
      out[y * ow + x] = acc;
    }
  }
  return out;
}

/**
 * Mean SSIM (Wang et al. 2004) on luminance: 11x11 Gaussian window (sigma 1.5),
 * K1 = 0.01, K2 = 0.03, L = 255, evaluated over the valid window region.
 */
export function computeSSIM(a: RawImageBuffer, b: RawImageBuffer): number {
  assertSameSize(a, b);
  const w = a.width;
  const h = a.height;
  const la = lumaPlane(a);
  const lb = lumaPlane(b);

  let win = Math.min(11, w, h);
  if (win % 2 === 0) win -= 1;
  if (win < 3) {
    let same = true;
    for (let i = 0; i < la.length; i++) if (la[i] !== lb[i]) { same = false; break; }
    return same ? 1 : 0;
  }

  const k = gaussianKernel(win, win === 11 ? 1.5 : win / 7.33);
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;

  const aa = new Float32Array(la.length);
  const bb = new Float32Array(la.length);
  const ab = new Float32Array(la.length);
  for (let i = 0; i < la.length; i++) {
    aa[i] = la[i] * la[i];
    bb[i] = lb[i] * lb[i];
    ab[i] = la[i] * lb[i];
  }

  const muA = filterValid(la, w, h, k);
  const muB = filterValid(lb, w, h, k);
  const sAA = filterValid(aa, w, h, k);
  const sBB = filterValid(bb, w, h, k);
  const sAB = filterValid(ab, w, h, k);

  let total = 0;
  for (let i = 0; i < muA.length; i++) {
    const ma = muA[i];
    const mb = muB[i];
    const varA = sAA[i] - ma * ma;
    const varB = sBB[i] - mb * mb;
    const cov = sAB[i] - ma * mb;
    total +=
      ((2 * ma * mb + C1) * (2 * cov + C2)) /
      ((ma * ma + mb * mb + C1) * (varA + varB + C2));
  }
  return total / Math.max(1, muA.length);
}

/**
 * Immerkaer-style noise sigma estimate on luminance, made robust with the
 * median absolute deviation (MAD) of the Laplacian-difference response.
 * Mask [1 -2 1; -2 4 -2; 1 -2 1] cancels flat/linear structure; its L2 norm is 6.
 * Note: MAD ignores sparse impulses, so salt-and-pepper is under-estimated.
 */
export function estimateNoise(img: RawImageBuffer): number {
  const { width: w, height: h } = img;
  if (w < 3 || h < 3) return 0;
  const luma = new Int16Array(w * h);
  const d = img.data;
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    luma[i] = computeLuminance(d[p], d[p + 1], d[p + 2]);
  }

  // |response| <= 16 * 255 = 4080
  const hist = new Uint32Array(4081);
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    const r0 = (y - 1) * w;
    const r1 = y * w;
    const r2 = (y + 1) * w;
    for (let x = 1; x < w - 1; x++) {
      const r =
        luma[r0 + x - 1] - 2 * luma[r0 + x] + luma[r0 + x + 1] -
        2 * luma[r1 + x - 1] + 4 * luma[r1 + x] - 2 * luma[r1 + x + 1] +
        luma[r2 + x - 1] - 2 * luma[r2 + x] + luma[r2 + x + 1];
      hist[Math.abs(r)]++;
      count++;
    }
  }

  const half = count / 2;
  let acc = 0;
  let median = 0;
  for (let v = 0; v < hist.length; v++) {
    acc += hist[v];
    if (acc >= half) {
      median = v;
      break;
    }
  }
  // MAD -> sigma for a zero-median Gaussian response: sigma_r = median / 0.6745
  return Number((median / 0.6745 / 6).toFixed(2));
}

/**
 * Box-average downscale by an integer factor so the result has at most
 * `maxPixels` pixels. Returns the input untouched when it is already small enough.
 */
export function downscaleToMaxPixels(
  img: RawImageBuffer,
  maxPixels: number
): { image: RawImageBuffer; factor: number } {
  const total = img.width * img.height;
  if (total <= maxPixels) return { image: img, factor: 1 };
  const factor = Math.ceil(Math.sqrt(total / maxPixels));
  const ow = Math.max(1, Math.floor(img.width / factor));
  const oh = Math.max(1, Math.floor(img.height / factor));
  const out = new Uint8ClampedArray(ow * oh * 4);
  const src = img.data;
  const inv = 1 / (factor * factor);
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < factor; dy++) {
        let p = ((y * factor + dy) * img.width + x * factor) * 4;
        for (let dx = 0; dx < factor; dx++, p += 4) {
          r += src[p]; g += src[p + 1]; b += src[p + 2];
        }
      }
      const o = (y * ow + x) * 4;
      out[o] = r * inv; out[o + 1] = g * inv; out[o + 2] = b * inv; out[o + 3] = 255;
    }
  }
  return { image: { data: out, width: ow, height: oh }, factor };
}
