import type { PipelineStep } from "@/types/enhancement";

export interface RawImageBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Computes ITU-R BT.601 luma for an RGB triplet in [0, 255].
 */
export function computeLuminance(r: number, g: number, b: number): number {
  return Math.round(0.299 * r + 0.587 * g + 0.114 * b);
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function applyLookupTable(data: Uint8ClampedArray, lut: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = lut[data[i]];
    out[i + 1] = lut[data[i + 1]];
    out[i + 2] = lut[data[i + 2]];
    out[i + 3] = data[i + 3];
  }
  return out;
}

/**
 * Applies power-law gamma correction using a precomputed 256-entry LUT.
 * Values of gamma < 1 brighten shadow regions while compressing highlight clipping.
 */
export function applyGammaCorrection(
  input: RawImageBuffer,
  parameters: Record<string, number>
): RawImageBuffer {
  const gamma = Math.max(0.1, parameters.gamma ?? 0.55);
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    lut[v] = clampByte(255 * Math.pow(v / 255, gamma));
  }
  return {
    width: input.width,
    height: input.height,
    data: applyLookupTable(input.data, lut),
  };
}

/**
 * Applies linear gain and bias (gain * x + bias) via a 256-entry LUT.
 */
export function applyBrightnessGain(
  input: RawImageBuffer,
  parameters: Record<string, number>
): RawImageBuffer {
  const gain = parameters.gain ?? 1.15;
  const bias = parameters.bias ?? 10;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    lut[v] = clampByte(gain * v + bias);
  }
  return {
    width: input.width,
    height: input.height,
    data: applyLookupTable(input.data, lut),
  };
}

function buildLuminanceHistogram(data: Uint8ClampedArray): {
  histogram: Uint32Array;
  pixelCount: number;
} {
  const histogram = new Uint32Array(256);
  const pixelCount = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const lum = computeLuminance(data[i], data[i + 1], data[i + 2]);
    histogram[lum]++;
  }
  return { histogram, pixelCount };
}

function findPercentileValue(
  histogram: Uint32Array,
  targetCount: number,
  fromHigh = false
): number {
  let cumulative = 0;
  if (fromHigh) {
    for (let v = 255; v >= 0; v--) {
      cumulative += histogram[v];
      if (cumulative >= targetCount) return v;
    }
    return 0;
  }
  for (let v = 0; v < 256; v++) {
    cumulative += histogram[v];
    if (cumulative >= targetCount) return v;
  }
  return 255;
}

/**
 * Scales pixel luminance from [lowPercentile, highPercentile] to [0, 255]
 * while preserving original chromatic ratios.
 */
export function applyContrastStretching(
  input: RawImageBuffer,
  parameters: Record<string, number>
): RawImageBuffer {
  const { data, width, height } = input;
  const lowPct = Math.max(0, Math.min(49, parameters.lowPercentile ?? 1));
  const highPct = Math.max(51, Math.min(100, parameters.highPercentile ?? 99));

  const { histogram, pixelCount } = buildLuminanceHistogram(data);
  if (pixelCount === 0) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const lowBound = findPercentileValue(histogram, Math.ceil((lowPct / 100) * pixelCount), false);
  const highBound = findPercentileValue(
    histogram,
    Math.ceil(((100 - highPct) / 100) * pixelCount),
    true
  );

  const range = highBound - lowBound;
  if (range <= 1) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const scale = 255 / range;
  const out = new Uint8ClampedArray(data.length);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = computeLuminance(r, g, b);

    if (lum === 0) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
    } else {
      const stretchedLum = clampByte((lum - lowBound) * scale);
      const ratio = stretchedLum / lum;
      out[i] = clampByte(r * ratio);
      out[i + 1] = clampByte(g * ratio);
      out[i + 2] = clampByte(b * ratio);
    }
    out[i + 3] = data[i + 3];
  }

  return { width, height, data: out };
}

/**
 * Equalizes the luminance histogram via its CDF and blends with the original
 * luminance by `strength` (0..1) to prevent over-enhancement artifacts.
 */
export function applyHistogramEqualization(
  input: RawImageBuffer,
  parameters: Record<string, number>
): RawImageBuffer {
  const { data, width, height } = input;
  const strength = Math.max(0, Math.min(1, parameters.strength ?? 0.7));
  const { histogram, pixelCount } = buildLuminanceHistogram(data);

  if (pixelCount === 0) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const cdf = new Uint32Array(256);
  let running = 0;
  let cdfMin = 0;
  for (let v = 0; v < 256; v++) {
    running += histogram[v];
    cdf[v] = running;
    if (cdfMin === 0 && running > 0) {
      cdfMin = running;
    }
  }

  const denom = pixelCount - cdfMin;
  if (denom <= 0) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const equalized = ((cdf[v] - cdfMin) / denom) * 255;
    lut[v] = clampByte(v * (1 - strength) + equalized * strength);
  }

  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = computeLuminance(r, g, b);
    const targetLum = lut[lum];

    if (lum === 0) {
      out[i] = targetLum;
      out[i + 1] = targetLum;
      out[i + 2] = targetLum;
    } else {
      const ratio = targetLum / lum;
      out[i] = clampByte(r * ratio);
      out[i + 1] = clampByte(g * ratio);
      out[i + 2] = clampByte(b * ratio);
    }
    out[i + 3] = data[i + 3];
  }

  return { width, height, data: out };
}

/**
 * Applies 3x3 separable Gaussian unsharp masking: out = orig + amount * (orig - blur).
 */
export function applyUnsharpMask(
  input: RawImageBuffer,
  parameters: Record<string, number>
): RawImageBuffer {
  const { data, width, height } = input;
  const amount = Math.max(0, parameters.amount ?? 0.6);
  if (width < 3 || height < 3 || amount === 0) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  // Horizontal 1D Gaussian pass [1, 2, 1] / 4
  const temp = new Float32Array(data.length);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x < width - 1 ? x + 1 : width - 1;
      const idx = rowOffset + x * 4;
      const left = rowOffset + xm1 * 4;
      const right = rowOffset + xp1 * 4;

      temp[idx] = (data[left] + 2 * data[idx] + data[right]) * 0.25;
      temp[idx + 1] = (data[left + 1] + 2 * data[idx + 1] + data[right + 1]) * 0.25;
      temp[idx + 2] = (data[left + 2] + 2 * data[idx + 2] + data[right + 2]) * 0.25;
    }
  }

  // Vertical 1D Gaussian pass + high-pass sharpen blend
  const out = new Uint8ClampedArray(data.length);
  const rowStride = width * 4;
  for (let y = 0; y < height; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y < height - 1 ? y + 1 : height - 1;
    const topRow = ym1 * rowStride;
    const curRow = y * rowStride;
    const botRow = yp1 * rowStride;

    for (let x = 0; x < width; x++) {
      const col = x * 4;
      const idx = curRow + col;
      const top = topRow + col;
      const bot = botRow + col;

      const blurR = (temp[top] + 2 * temp[idx] + temp[bot]) * 0.25;
      const blurG = (temp[top + 1] + 2 * temp[idx + 1] + temp[bot + 1]) * 0.25;
      const blurB = (temp[top + 2] + 2 * temp[idx + 2] + temp[bot + 2]) * 0.25;

      out[idx] = clampByte(data[idx] + amount * (data[idx] - blurR));
      out[idx + 1] = clampByte(data[idx + 1] + amount * (data[idx + 1] - blurG));
      out[idx + 2] = clampByte(data[idx + 2] + amount * (data[idx + 2] - blurB));
      out[idx + 3] = data[idx + 3];
    }
  }

  return { width, height, data: out };
}

type StepProcessor = (
  input: RawImageBuffer,
  parameters: Record<string, number>
) => RawImageBuffer;

const STEP_PROCESSORS: Record<PipelineStep["methodId"], StepProcessor> = {
  gamma_correction: applyGammaCorrection,
  contrast_stretching: applyContrastStretching,
  histogram_equalization: applyHistogramEqualization,
  unsharp_mask: applyUnsharpMask,
  brightness_offset: applyBrightnessGain,
};

/**
 * Runs an ordered sequence of enhancement steps over an image buffer without mutating the input.
 */
export function runEnhancementPipeline(
  input: RawImageBuffer,
  steps: readonly PipelineStep[]
): RawImageBuffer {
  let current: RawImageBuffer = {
    width: input.width,
    height: input.height,
    data: new Uint8ClampedArray(input.data),
  };

  for (const step of steps) {
    const processor = STEP_PROCESSORS[step.methodId];
    if (processor) {
      current = processor(current, step.parameters);
    }
  }

  return current;
}
