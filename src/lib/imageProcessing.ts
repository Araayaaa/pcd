import type { PipelineStep } from "@/types/enhancement";

export interface RawImageBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Computes ITU-R BT.601 luma for an RGB triplet in [0, 255] as a float.
 */
function computeLuminanceFloat(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Computes rounded ITU-R BT.601 luma for an RGB triplet in [0, 255].
 */
export function computeLuminance(r: number, g: number, b: number): number {
  return Math.round(computeLuminanceFloat(r, g, b));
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
 * Remaps RGB to a target luminance while capping chroma boost and damping
 * chromaticity in near-black regions so sensor/JPEG noise never turns purple/cyan.
 */
function writeChromaSafePixel(
  out: Uint8ClampedArray,
  idx: number,
  r: number,
  g: number,
  b: number,
  lum: number,
  targetLum: number,
  alpha: number,
  maxChromaBoost = 1.35
): void {
  if (lum <= 0.5) {
    const neutral = clampByte(targetLum);
    out[idx] = neutral;
    out[idx + 1] = neutral;
    out[idx + 2] = neutral;
  } else {
    const ratio = targetLum / lum;
    const chromaBoost = ratio < maxChromaBoost ? ratio : maxChromaBoost;
    const shadowFade = lum < 12 ? lum / 12 : 1;
    const chromaScale = chromaBoost * shadowFade;

    out[idx] = clampByte(targetLum + (r - lum) * chromaScale);
    out[idx + 1] = clampByte(targetLum + (g - lum) * chromaScale);
    out[idx + 2] = clampByte(targetLum + (b - lum) * chromaScale);
  }
  out[idx + 3] = alpha;
}

const BILATERAL_SPATIAL_7 = [0.25, 0.55, 0.85, 1.0, 0.85, 0.55, 0.25] as const;

/**
 * Computes exact (min, median, max) of 9 values using a 19-comparator sorting network.
 */
function minMedMax9(
  a0: number,
  a1: number,
  a2: number,
  a3: number,
  a4: number,
  a5: number,
  a6: number,
  a7: number,
  a8: number
): [number, number, number] {
  let t: number;
  // Sort rows of 3: (0,1,2), (3,4,5), (6,7,8)
  if (a1 > a2) { t = a1; a1 = a2; a2 = t; }
  if (a4 > a5) { t = a4; a4 = a5; a5 = t; }
  if (a7 > a8) { t = a7; a7 = a8; a8 = t; }
  if (a0 > a1) { t = a0; a0 = a1; a1 = t; }
  if (a3 > a4) { t = a3; a3 = a4; a4 = t; }
  if (a6 > a7) { t = a6; a6 = a7; a7 = t; }
  if (a1 > a2) { t = a1; a1 = a2; a2 = t; }
  if (a4 > a5) { t = a4; a4 = a5; a5 = t; }
  if (a7 > a8) { t = a7; a7 = a8; a8 = t; }

  // Find global min in col 0 -> a0
  if (a0 > a3) { t = a0; a0 = a3; a3 = t; }
  if (a3 > a6) { t = a3; a3 = a6; a6 = t; }
  if (a0 > a3) { t = a0; a0 = a3; a3 = t; }

  // Find global max in col 2 -> a8
  if (a2 > a5) { t = a2; a2 = a5; a5 = t; }
  if (a5 > a8) { t = a5; a5 = a8; a8 = t; }
  if (a2 > a5) { t = a2; a2 = a5; a5 = t; }

  // Sort col 1 -> a4 is median of row-medians
  if (a1 > a4) { t = a1; a1 = a4; a4 = t; }
  if (a4 > a7) { t = a4; a4 = a7; a7 = t; }
  if (a1 > a4) { t = a1; a1 = a4; a4 = t; }

  // Median of (a6, a4, a2) is the exact median of all 9
  if (a6 > a4) { t = a6; a6 = a4; a4 = t; }
  if (a4 > a2) { t = a4; a4 = a2; a2 = t; }
  if (a6 > a4) { t = a6; a6 = a4; a4 = t; }

  return [a0, a4, a8];
}

/**
 * Computes the median of a 5x5 neighborhood around (x, y) into a reusable 25-element buffer.
 */
function median5x5(
  buf: Float32Array,
  scratch25: Float32Array,
  x: number,
  y: number,
  width: number,
  height: number
): number {
  let k = 0;
  for (let dy = -2; dy <= 2; dy++) {
    const cy = y + dy;
    const row = (cy < 0 ? 0 : cy >= height ? height - 1 : cy) * width;
    for (let dx = -2; dx <= 2; dx++) {
      const cx = x + dx;
      const col = cx < 0 ? 0 : cx >= width ? width - 1 : cx;
      scratch25[k++] = buf[row + col];
    }
  }
  scratch25.sort();
  return scratch25[12];
}

/**
 * Adaptive switching median filter that removes salt-and-pepper impulse spikes
 * while leaving edges, thin lines, and normal photographic pixels untouched.
 */
function removeImpulseNoise(
  ySrc: Float32Array,
  uSrc: Float32Array,
  vSrc: Float32Array,
  yDst: Float32Array,
  uDst: Float32Array,
  vDst: Float32Array,
  width: number,
  height: number,
  impulseThreshold: number
): void {
  const scratch25 = new Float32Array(25);
  const simMargin = impulseThreshold;

  for (let y = 0; y < height; y++) {
    const ym1 = (y > 0 ? y - 1 : 0) * width;
    const y0 = y * width;
    const yp1 = (y < height - 1 ? y + 1 : height - 1) * width;

    for (let x = 0; x < width; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x < width - 1 ? x + 1 : width - 1;
      const p = y0 + x;

      const v0 = ySrc[ym1 + xm1];
      const v1 = ySrc[ym1 + x];
      const v2 = ySrc[ym1 + xp1];
      const v3 = ySrc[y0 + xm1];
      const c = ySrc[p];
      const v5 = ySrc[y0 + xp1];
      const v6 = ySrc[yp1 + xm1];
      const v7 = ySrc[yp1 + x];
      const v8 = ySrc[yp1 + xp1];

      const [zMin, zMed, zMax] = minMedMax9(v0, v1, v2, v3, c, v5, v6, v7, v8);
      const diffMed = Math.abs(c - zMed);

      if (diffMed <= simMargin) {
        yDst[p] = c;
        uDst[p] = uSrc[p];
        vDst[p] = vSrc[p];
        continue;
      }

      let similarNeighbors = 0;
      if (Math.abs(v0 - c) <= simMargin) similarNeighbors++;
      if (Math.abs(v1 - c) <= simMargin) similarNeighbors++;
      if (Math.abs(v2 - c) <= simMargin) similarNeighbors++;
      if (Math.abs(v3 - c) <= simMargin) similarNeighbors++;
      if (Math.abs(v5 - c) <= simMargin) similarNeighbors++;
      if (Math.abs(v6 - c) <= simMargin) similarNeighbors++;
      if (Math.abs(v7 - c) <= simMargin) similarNeighbors++;
      if (Math.abs(v8 - c) <= simMargin) similarNeighbors++;

      const isSaturatedExtreme = c <= 5 || c >= 250;
      const isImpulse =
        similarNeighbors <= 1 ||
        (isSaturatedExtreme && similarNeighbors <= 3 && diffMed > 45);

      if (!isImpulse) {
        yDst[p] = c;
        uDst[p] = uSrc[p];
        vDst[p] = vSrc[p];
        continue;
      }

      // If 3x3 median itself is an extreme spike while window has range, expand to 5x5
      if ((zMed <= zMin + 1 || zMed >= zMax - 1) && zMax - zMin > 20) {
        yDst[p] = median5x5(ySrc, scratch25, x, y, width, height);
        uDst[p] = median5x5(uSrc, scratch25, x, y, width, height);
        vDst[p] = median5x5(vSrc, scratch25, x, y, width, height);
      } else {
        yDst[p] = zMed;
        const [, uMed] = minMedMax9(
          uSrc[ym1 + xm1],
          uSrc[ym1 + x],
          uSrc[ym1 + xp1],
          uSrc[y0 + xm1],
          uSrc[p],
          uSrc[y0 + xp1],
          uSrc[yp1 + xm1],
          uSrc[yp1 + x],
          uSrc[yp1 + xp1]
        );
        const [, vMed] = minMedMax9(
          vSrc[ym1 + xm1],
          vSrc[ym1 + x],
          vSrc[ym1 + xp1],
          vSrc[y0 + xm1],
          vSrc[p],
          vSrc[y0 + xp1],
          vSrc[yp1 + xm1],
          vSrc[yp1 + x],
          vSrc[yp1 + xp1]
        );
        uDst[p] = uMed;
        vDst[p] = vMed;
      }
    }
  }
}

/**
 * Separable 7x7 joint-bilateral pass: filters `src` using edge weights computed from `guide`.
 * When `src === guide`, this acts as a fast separable 7x7 edge-preserving luminance filter;
 * when `src` is a chroma channel and `guide` is luminance, it smooths color noise without bleeding edges.
 */
function jointBilateralSeparable7(
  src: Float32Array,
  guide: Float32Array,
  temp: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  rangeLut: Float32Array
): void {
  // Horizontal 7-tap pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const centerIdx = row + x;
      const gCenter = guide[centerIdx];
      let sum = src[centerIdx];
      let wSum = 1.0;

      for (let k = -3; k <= 3; k++) {
        if (k === 0) continue;
        const nx = x + k;
        const clampedX = nx < 0 ? 0 : nx >= width ? width - 1 : nx;
        const nIdx = row + clampedX;
        const diff = Math.abs(guide[nIdx] - gCenter);
        const w = BILATERAL_SPATIAL_7[k + 3] * rangeLut[diff >= 255 ? 255 : diff | 0];
        sum += w * src[nIdx];
        wSum += w;
      }

      temp[centerIdx] = sum / wSum;
    }
  }

  // Vertical 7-tap pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const centerIdx = row + x;
      const gCenter = guide[centerIdx];
      let sum = temp[centerIdx];
      let wSum = 1.0;

      for (let k = -3; k <= 3; k++) {
        if (k === 0) continue;
        const ny = y + k;
        const clampedY = ny < 0 ? 0 : ny >= height ? height - 1 : ny;
        const nIdx = clampedY * width + x;
        const diff = Math.abs(guide[nIdx] - gCenter);
        const w = BILATERAL_SPATIAL_7[k + 3] * rangeLut[diff >= 255 ? 255 : diff | 0];
        sum += w * temp[nIdx];
        wSum += w;
      }

      dst[centerIdx] = sum / wSum;
    }
  }
}

/**
 * Reduces salt-and-pepper impulse dots (adaptive switching median), color speckles
 * (separable 7x7 joint-bilateral chroma smoothing), and luminance grain
 * (separable 7x7 edge-preserving bilateral filter) without blurring edges.
 */
export function applyNoiseReduction(
  input: RawImageBuffer,
  parameters: Record<string, number>
): RawImageBuffer {
  const { data, width, height } = input;
  const pixelCount = width * height;
  if (width < 3 || height < 3 || pixelCount === 0) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const lumaStrength = Math.max(0, Math.min(1, parameters.lumaStrength ?? 0.9));
  const chromaStrength = Math.max(0, Math.min(1, parameters.chromaStrength ?? 1.0));
  const sigmaRange = Math.max(2, parameters.sigmaRange ?? 18);
  const impulseThreshold = Math.max(8, parameters.impulseThreshold ?? 24);

  const yRaw = new Float32Array(pixelCount);
  const uRaw = new Float32Array(pixelCount);
  const vRaw = new Float32Array(pixelCount);

  for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = computeLuminanceFloat(r, g, b);
    yRaw[p] = lum;
    uRaw[p] = r - lum;
    vRaw[p] = b - lum;
  }

  // Stage 1: Remove isolated salt-and-pepper impulse noise before bilateral filtering
  const yClean = new Float32Array(pixelCount);
  const uClean = new Float32Array(pixelCount);
  const vClean = new Float32Array(pixelCount);
  removeImpulseNoise(yRaw, uRaw, vRaw, yClean, uClean, vClean, width, height, impulseThreshold);

  const scratch = new Float32Array(pixelCount);

  // Stage 2: Smooth luminance with separable 7x7 edge-preserving filter
  let ySmooth = yClean;
  if (lumaStrength > 0) {
    const lumaRangeLut = new Float32Array(256);
    const lumaDenom = 2 * sigmaRange * sigmaRange;
    for (let d = 0; d < 256; d++) {
      lumaRangeLut[d] = Math.exp(-(d * d) / lumaDenom);
    }
    ySmooth = new Float32Array(pixelCount);
    jointBilateralSeparable7(yClean, yClean, scratch, ySmooth, width, height, lumaRangeLut);
  }

  // Stage 3: Smooth chromatic channels (u = R - Y, v = B - Y) guided by cleaned luminance
  let uSmooth = uClean;
  let vSmooth = vClean;
  if (chromaStrength > 0) {
    const chromaGuideSigma = sigmaRange * 1.75;
    const chromaRangeLut = new Float32Array(256);
    const chromaDenom = 2 * chromaGuideSigma * chromaGuideSigma;
    for (let d = 0; d < 256; d++) {
      chromaRangeLut[d] = Math.exp(-(d * d) / chromaDenom);
    }

    uSmooth = new Float32Array(pixelCount);
    vSmooth = new Float32Array(pixelCount);
    jointBilateralSeparable7(uClean, yClean, scratch, uSmooth, width, height, chromaRangeLut);
    jointBilateralSeparable7(vClean, yClean, scratch, vSmooth, width, height, chromaRangeLut);
  }

  const out = new Uint8ClampedArray(data.length);
  for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
    const yVal = yClean[p] + lumaStrength * (ySmooth[p] - yClean[p]);
    const shadowChromaFade = yVal < 6 ? yVal / 6 : 1;
    const uVal = (uClean[p] + chromaStrength * (uSmooth[p] - uClean[p])) * shadowChromaFade;
    const vVal = (vClean[p] + chromaStrength * (vSmooth[p] - vClean[p])) * shadowChromaFade;

    const r = yVal + uVal;
    const b = yVal + vVal;
    const g = yVal - (0.299 * uVal + 0.114 * vVal) / 0.587;

    out[i] = clampByte(r);
    out[i + 1] = clampByte(g);
    out[i + 2] = clampByte(b);
    out[i + 3] = data[i + 3];
  }

  return { width, height, data: out };
}

/**
 * Applies exposure-adaptive, shadow-safe power-law gamma correction on luminance
 * so dark photos are lifted cleanly while already well-exposed photos (e.g. B&W) are not washed out.
 */
export function applyGammaCorrection(
  input: RawImageBuffer,
  parameters: Record<string, number>
): RawImageBuffer {
  const { data, width, height } = input;
  const baseGamma = Math.max(0.1, parameters.gamma ?? 0.58);
  const maxToeSlope = Math.max(1.0, parameters.maxToeSlope ?? 2.2);
  const adaptive = (parameters.adaptive ?? 1) !== 0;
  const pixelCount = data.length / 4;
  if (pixelCount === 0) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  let effectiveGamma = baseGamma;
  if (adaptive && baseGamma < 1) {
    let lumSum = 0;
    for (let i = 0; i < data.length; i += 4) {
      lumSum += computeLuminanceFloat(data[i], data[i + 1], data[i + 2]);
    }
    const meanLum = lumSum / pixelCount;
    if (meanLum >= 105) {
      effectiveGamma = 1.0;
    } else if (meanLum > 45) {
      const t = (meanLum - 45) / (105 - 45);
      effectiveGamma = baseGamma + t * (1.0 - baseGamma);
    }
  }

  if (Math.abs(effectiveGamma - 1.0) < 0.005) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const floatLut = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const powerLift = 255 * Math.pow(v / 255, effectiveGamma);
    const toeCap = v * maxToeSlope;
    floatLut[v] = Math.min(255, Math.min(powerLift, toeCap));
  }

  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = computeLuminanceFloat(r, g, b);

    const lo = lum >= 255 ? 255 : lum <= 0 ? 0 : lum | 0;
    const hi = lo < 255 ? lo + 1 : 255;
    const frac = lum - lo;
    const targetLum = floatLut[lo] + frac * (floatLut[hi] - floatLut[lo]);

    writeChromaSafePixel(out, i, r, g, b, lum, targetLum, data[i + 3], 1.35);
  }

  return { width, height, data: out };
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
  meanLum: number;
} {
  const histogram = new Uint32Array(256);
  const pixelCount = data.length / 4;
  let lumSum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const lum = computeLuminance(data[i], data[i + 1], data[i + 2]);
    histogram[lum]++;
    lumSum += lum;
  }
  return { histogram, pixelCount, meanLum: pixelCount > 0 ? lumSum / pixelCount : 0 };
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
 * Scales pixel luminance from [lowPercentile, highPercentile] toward [0, 255]
 * with a maximum gain cap and near-black frame guard so dark images do not blow up.
 */
export function applyContrastStretching(
  input: RawImageBuffer,
  parameters: Record<string, number>
): RawImageBuffer {
  const { data, width, height } = input;
  const lowPct = Math.max(0, Math.min(49, parameters.lowPercentile ?? 1));
  const highPct = Math.max(51, Math.min(100, parameters.highPercentile ?? 99));
  const maxGain = Math.max(1, parameters.maxGain ?? 1.65);

  const { histogram, pixelCount, meanLum } = buildLuminanceHistogram(data);
  if (pixelCount === 0) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const lowBound = findPercentileValue(histogram, Math.ceil((lowPct / 100) * pixelCount), false);
  const highBound = findPercentileValue(
    histogram,
    Math.ceil(((100 - highPct) / 100) * pixelCount),
    true
  );

  // Already well-exposed wide-dynamic-range photos (e.g. crisp B&W) need no brightness shift
  if (meanLum >= 95 && lowBound <= 25 && highBound >= 220) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  // Preserve lifted shadows in dark/night photos; anchor blacks gently on washed-out frames
  const effectiveLow =
    meanLum < 95 ? (lowBound <= 32 ? 0 : lowBound - 24) : lowBound <= 8 ? 0 : Math.min(lowBound, 24);
  const range = highBound - effectiveLow;
  if (range <= 4 || highBound <= 14) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const scale = Math.min(255 / range, maxGain);
  const out = new Uint8ClampedArray(data.length);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = computeLuminanceFloat(r, g, b);
    const targetLum = Math.max(0, Math.min(255, (lum - effectiveLow) * scale));

    writeChromaSafePixel(out, i, r, g, b, lum, targetLum, data[i + 3], 1.35);
  }

  return { width, height, data: out };
}

/**
 * Equalizes the luminance histogram via its CDF and blends with the original
 * luminance by `strength` (0..1) while protecting near-black pixels from chroma artifacts.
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

  const lut = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const equalized = ((cdf[v] - cdfMin) / denom) * 255;
    lut[v] = v * (1 - strength) + equalized * strength;
  }

  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = computeLuminanceFloat(r, g, b);
    const lumIdx = Math.min(255, Math.max(0, Math.round(lum)));
    const targetLum = lut[lumIdx];

    writeChromaSafePixel(out, i, r, g, b, lum, targetLum, data[i + 3], 1.35);
  }

  return { width, height, data: out };
}

/**
 * Applies threshold-gated 5x5 Gaussian unsharp masking on luminance only so
 * real edges sharpen visibly without re-sharpening flat-area grain or color noise.
 */
export function applyUnsharpMask(
  input: RawImageBuffer,
  parameters: Record<string, number>
): RawImageBuffer {
  const { data, width, height } = input;
  const amount = Math.max(0, parameters.amount ?? 0.75);
  const threshold = Math.max(0, parameters.threshold ?? 4);
  const pixelCount = width * height;

  if (width < 3 || height < 3 || amount === 0 || pixelCount === 0) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const lum = new Float32Array(pixelCount);
  for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
    lum[p] = computeLuminanceFloat(data[i], data[i + 1], data[i + 2]);
  }

  // Horizontal 1D Gaussian pass [1, 4, 6, 4, 1] / 16
  const temp = new Float32Array(pixelCount);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const xm2 = x >= 2 ? x - 2 : 0;
      const xm1 = x >= 1 ? x - 1 : 0;
      const xp1 = x + 1 < width ? x + 1 : width - 1;
      const xp2 = x + 2 < width ? x + 2 : width - 1;
      temp[row + x] =
        (lum[row + xm2] +
          4 * lum[row + xm1] +
          6 * lum[row + x] +
          4 * lum[row + xp1] +
          lum[row + xp2]) *
        0.0625;
    }
  }

  // Vertical 1D Gaussian pass + coring-gated luminance sharpen blend
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    const ym2 = (y >= 2 ? y - 2 : 0) * width;
    const ym1 = (y >= 1 ? y - 1 : 0) * width;
    const curRow = y * width;
    const yp1 = (y + 1 < height ? y + 1 : height - 1) * width;
    const yp2 = (y + 2 < height ? y + 2 : height - 1) * width;

    for (let x = 0; x < width; x++) {
      const p = curRow + x;
      const i = p * 4;
      const blurLum =
        (temp[ym2 + x] +
          4 * temp[ym1 + x] +
          6 * temp[p] +
          4 * temp[yp1 + x] +
          temp[yp2 + x]) *
        0.0625;
      const detail = lum[p] - blurLum;
      const absDetail = Math.abs(detail);

      if (absDetail <= threshold) {
        out[i] = data[i];
        out[i + 1] = data[i + 1];
        out[i + 2] = data[i + 2];
      } else {
        const excess = absDetail - threshold;
        const delta = Math.max(-40, Math.min(40, amount * (detail > 0 ? excess : -excess)));
        out[i] = clampByte(data[i] + delta);
        out[i + 1] = clampByte(data[i + 1] + delta);
        out[i + 2] = clampByte(data[i + 2] + delta);
      }
      out[i + 3] = data[i + 3];
    }
  }

  return { width, height, data: out };
}

type StepProcessor = (
  input: RawImageBuffer,
  parameters: Record<string, number>
) => RawImageBuffer;

const STEP_PROCESSORS: Record<PipelineStep["methodId"], StepProcessor> = {
  noise_reduction: applyNoiseReduction,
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
