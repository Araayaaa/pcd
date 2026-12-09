import type { RawImageBuffer } from "@/lib/imageProcessing";
import type { DegradationParams, DegradationPresetId } from "@/types/enhancement";

export const DEGRADATION_PRESETS: Record<DegradationPresetId, DegradationParams> = {
  ringan: { sigma: 10, saltPepperDensity: 0.01, blurSigma: 0, seed: 1234 },
  sedang: { sigma: 25, saltPepperDensity: 0.05, blurSigma: 0, seed: 1234 },
  berat: { sigma: 45, saltPepperDensity: 0.1, blurSigma: 0, seed: 1234 },
};

export const PRESET_IDS: readonly DegradationPresetId[] = ["ringan", "sedang", "berat"];

/** mulberry32: tiny deterministic PRNG returning floats in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createGaussian(rand: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const v = spare;
      spare = null;
      return v;
    }
    const u = Math.max(rand(), 1e-12);
    const v = rand();
    const mag = Math.sqrt(-2 * Math.log(u));
    spare = mag * Math.sin(2 * Math.PI * v);
    return mag * Math.cos(2 * Math.PI * v);
  };
}

function gaussianBlur(img: RawImageBuffer, sigma: number): Uint8ClampedArray {
  const { width: w, height: h, data } = img;
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernel = new Float32Array(2 * radius + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + radius] = v;
    sum += v;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;

  const tmp = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let t = -radius; t <= radius; t++) {
        const xx = Math.min(w - 1, Math.max(0, x + t));
        const p = (y * w + xx) * 4;
        const k = kernel[t + radius];
        r += data[p] * k; g += data[p + 1] * k; b += data[p + 2] * k;
      }
      const o = (y * w + x) * 3;
      tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b;
    }
  }
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let t = -radius; t <= radius; t++) {
        const yy = Math.min(h - 1, Math.max(0, y + t));
        const o = (yy * w + x) * 3;
        const k = kernel[t + radius];
        r += tmp[o] * k; g += tmp[o + 1] * k; b += tmp[o + 2] * k;
      }
      const p = (y * w + x) * 4;
      out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = data[p + 3];
    }
  }
  return out;
}

/**
 * Deterministic degradation: optional Gaussian blur -> additive Gaussian noise
 * (independent per channel) -> salt-and-pepper impulses. The same input, params
 * and seed always give the same output. Noise and impulses use independent PRNG
 * streams so tweaking one slider does not reshuffle the other pattern.
 */
export function degradeImage(input: RawImageBuffer, params: DegradationParams): RawImageBuffer {
  const { width, height } = input;
  const data =
    params.blurSigma > 0
      ? gaussianBlur(input, params.blurSigma)
      : new Uint8ClampedArray(input.data);

  if (params.sigma > 0) {
    const gauss = createGaussian(mulberry32(params.seed));
    for (let i = 0; i < data.length; i += 4) {
      data[i] = data[i] + gauss() * params.sigma;
      data[i + 1] = data[i + 1] + gauss() * params.sigma;
      data[i + 2] = data[i + 2] + gauss() * params.sigma;
    }
  }

  if (params.saltPepperDensity > 0) {
    const rand = mulberry32((params.seed ^ 0x9e3779b9) >>> 0);
    const density = Math.min(1, params.saltPepperDensity);
    for (let i = 0; i < data.length; i += 4) {
      if (rand() < density) {
        const v = rand() < 0.5 ? 0 : 255;
        data[i] = v; data[i + 1] = v; data[i + 2] = v;
      }
    }
  }

  return { width, height, data };
}
