import type { PipelineStep } from "@/types/enhancement";

export interface RawImageBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Computes ITU-R BT.601 luma for an RGB triplet in [0, 255] as a float.
 */
export function computeLuminanceFloat(r: number, g: number, b: number): number {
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

const NLM_LUT_SIZE = 4096;
const NLM_LUT_MAX_NORM = 12.0;
const NLM_STRIP_HEIGHT = 96;
const NLM_CHROMA_PATCH_WEIGHT = 0.15;

function buildExpLut(): Float32Array {
  const lut = new Float32Array(NLM_LUT_SIZE);
  for (let i = 0; i < NLM_LUT_SIZE; i++) {
    lut[i] = Math.exp(-(i / (NLM_LUT_SIZE - 1)) * NLM_LUT_MAX_NORM);
  }
  return lut;
}

const NLM_EXP_LUT = buildExpLut();

function populateYuvStrip(
  data: Uint8ClampedArray,
  width: number,
  gStart: number,
  stripH: number,
  yStrip: Float32Array,
  uStrip: Float32Array,
  vStrip: Float32Array
): void {
  for (let row = 0; row < stripH; row++) {
    const pBase = row * width;
    const gBase = (gStart + row) * width * 4;
    for (let col = 0; col < width; col++) {
      const i = gBase + col * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = computeLuminanceFloat(r, g, b);
      const p = pBase + col;
      yStrip[p] = lum;
      uStrip[p] = r - lum;
      vStrip[p] = b - lum;
    }
  }
}

function computeShiftHorizontalSum(
  yStrip: Float32Array,
  uStrip: Float32Array,
  vStrip: Float32Array,
  diff: Float32Array,
  hSum: Float32Array,
  width: number,
  stripH: number,
  dx: number,
  dy: number,
  xStart: number,
  xEnd: number,
  hStart: number,
  hEnd: number,
  patchRadius: number
): void {
  const validDiffEnd = Math.min(hEnd, stripH - dy);
  for (let row = hStart; row < validDiffEnd; row++) {
    const r1 = row * width;
    const r2 = (row + dy) * width + dx;
    for (let col = xStart; col < xEnd; col++) {
      const p = r1 + col;
      const q = r2 + col;
      const dY = yStrip[p] - yStrip[q];
      const dU = uStrip[p] - uStrip[q];
      const dV = vStrip[p] - vStrip[q];
      diff[col] = dY * dY + NLM_CHROMA_PATCH_WEIGHT * (dU * dU + dV * dV);
    }

    if (xStart > 0) diff.fill(diff[xStart], 0, xStart);
    if (xEnd < width) diff.fill(diff[xEnd - 1], xEnd, width);

    let run = diff[0] * (patchRadius + 1);
    for (let k = 1; k <= patchRadius; k++) {
      run += diff[k < width ? k : width - 1];
    }
    hSum[r1] = run;
    for (let col = 1; col < width; col++) {
      const addCol = col + patchRadius < width ? col + patchRadius : width - 1;
      const subCol = col - patchRadius - 1 >= 0 ? col - patchRadius - 1 : 0;
      run += diff[addCol] - diff[subCol];
      hSum[r1 + col] = run;
    }
  }

  if (validDiffEnd < hEnd) {
    const lastValidOff = (validDiffEnd - 1) * width;
    for (let row = validDiffEnd; row < hEnd; row++) {
      hSum.copyWithin(row * width, lastValidOff, lastValidOff + width);
    }
  }
}

function accumulateShiftWeights(
  yStrip: Float32Array,
  uStrip: Float32Array,
  vStrip: Float32Array,
  hSum: Float32Array,
  vSum: Float32Array,
  sumW: Float32Array,
  maxW: Float32Array,
  accY: Float32Array,
  accU: Float32Array,
  accV: Float32Array,
  width: number,
  dx: number,
  dy: number,
  xStart: number,
  xEnd: number,
  pStart: number,
  rowEnd: number,
  hStart: number,
  hEnd: number,
  patchRadius: number,
  weightScale: number
): void {
  vSum.fill(0);
  for (let k = -patchRadius; k <= patchRadius; k++) {
    const rr = Math.max(hStart, Math.min(hEnd - 1, pStart + k));
    const rOff = rr * width;
    for (let col = 0; col < width; col++) {
      vSum[col] += hSum[rOff + col];
    }
  }

  for (let row = pStart; row < rowEnd; row++) {
    const r1 = row * width;
    const r2 = (row + dy) * width + dx;

    for (let col = xStart; col < xEnd; col++) {
      const idx = (vSum[col] * weightScale) | 0;
      if (idx >= NLM_LUT_SIZE) continue;

      const p = r1 + col;
      const q = r2 + col;
      const w = NLM_EXP_LUT[idx < 0 ? 0 : idx];

      sumW[p] += w;
      sumW[q] += w;
      if (w > maxW[p]) maxW[p] = w;
      if (w > maxW[q]) maxW[q] = w;

      accY[p] += w * yStrip[q];
      accY[q] += w * yStrip[p];
      accU[p] += w * uStrip[q];
      accU[q] += w * uStrip[p];
      accV[p] += w * vStrip[q];
      accV[q] += w * vStrip[p];
    }

    if (row + 1 < rowEnd) {
      const addRow = Math.min(hEnd - 1, row + patchRadius + 1);
      const subRow = Math.max(hStart, row - patchRadius);
      const addOff = addRow * width;
      const subOff = subRow * width;
      for (let col = xStart; col < xEnd; col++) {
        vSum[col] += hSum[addOff + col] - hSum[subOff + col];
      }
    }
  }
}

function writeDenoisedStrip(
  srcData: Uint8ClampedArray,
  outData: Uint8ClampedArray,
  width: number,
  gStart: number,
  localY0: number,
  localY1: number,
  yStrip: Float32Array,
  uStrip: Float32Array,
  vStrip: Float32Array,
  sumW: Float32Array,
  maxW: Float32Array,
  accY: Float32Array,
  accU: Float32Array,
  accV: Float32Array,
  lumaStrength: number,
  chromaStrength: number
): void {
  for (let row = localY0; row < localY1; row++) {
    const pOff = row * width;
    const gByteOff = (gStart + row) * width * 4;
    for (let col = 0; col < width; col++) {
      const p = pOff + col;
      const i = gByteOff + col * 4;

      const wSelf = maxW[p] > 0 ? maxW[p] : 1;
      const denom = sumW[p] + wSelf;

      const yDenoised = (accY[p] + wSelf * yStrip[p]) / denom;
      const yVal = yStrip[p] + lumaStrength * (yDenoised - yStrip[p]);

      const uDenoised = (accU[p] + wSelf * uStrip[p]) / denom;
      const vDenoised = (accV[p] + wSelf * vStrip[p]) / denom;

      const shadowChromaFade = yVal < 6 ? yVal / 6 : 1;
      const uVal = (uStrip[p] + chromaStrength * (uDenoised - uStrip[p])) * shadowChromaFade;
      const vVal = (vStrip[p] + chromaStrength * (vDenoised - vStrip[p])) * shadowChromaFade;

      const r = yVal + uVal;
      const b = yVal + vVal;
      const g = yVal - (0.299 * uVal + 0.114 * vVal) / 0.587;

      outData[i] = clampByte(r);
      outData[i + 1] = clampByte(g);
      outData[i + 2] = clampByte(b);
      outData[i + 3] = srcData[i + 3];
    }
  }
}

/**
 * Applies strip-tiled Fast Non-Local Means (NLM) denoising in YUV space using
 * separable sliding-window patch distances and symmetric shift accumulation
 * so edges and repeating textures remain crisp while grain and color noise smooth cleanly.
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
  if (lumaStrength === 0 && chromaStrength === 0) {
    return { width, height, data: new Uint8ClampedArray(data) };
  }

  const h = Math.max(1, parameters.h ?? 14);
  const searchRadius = Math.max(1, Math.min(8, Math.round(parameters.searchRadius ?? 3)));
  const patchRadius = Math.max(1, Math.min(3, Math.round(parameters.patchRadius ?? 1)));

  const patchArea = (2 * patchRadius + 1) * (2 * patchRadius + 1);
  const weightScale = ((NLM_LUT_SIZE - 1) / NLM_LUT_MAX_NORM) / (h * h * patchArea);

  const maxStripH = Math.min(height, NLM_STRIP_HEIGHT + 2 * (searchRadius + patchRadius));
  const bufSize = maxStripH * width;

  const yStrip = new Float32Array(bufSize);
  const uStrip = new Float32Array(bufSize);
  const vStrip = new Float32Array(bufSize);
  const sumW = new Float32Array(bufSize);
  const maxW = new Float32Array(bufSize);
  const accY = new Float32Array(bufSize);
  const accU = new Float32Array(bufSize);
  const accV = new Float32Array(bufSize);
  const hSum = new Float32Array(bufSize);
  const diff = new Float32Array(width);
  const vSum = new Float32Array(width);

  const out = new Uint8ClampedArray(data.length);

  for (let y0 = 0; y0 < height; y0 += NLM_STRIP_HEIGHT) {
    const y1 = Math.min(height, y0 + NLM_STRIP_HEIGHT);
    const gStart = Math.max(0, y0 - searchRadius - patchRadius);
    const gEnd = Math.min(height, y1 + searchRadius + patchRadius);
    const stripH = gEnd - gStart;
    const stripCount = stripH * width;

    populateYuvStrip(data, width, gStart, stripH, yStrip, uStrip, vStrip);

    sumW.fill(0, 0, stripCount);
    maxW.fill(0, 0, stripCount);
    accY.fill(0, 0, stripCount);
    accU.fill(0, 0, stripCount);
    accV.fill(0, 0, stripCount);

    const localY0 = y0 - gStart;
    const localY1 = y1 - gStart;
    const pStart = Math.max(0, localY0 - searchRadius);
    const pEnd = localY1;

    for (let dy = 0; dy <= searchRadius; dy++) {
      const dxStart = dy === 0 ? 1 : -searchRadius;
      for (let dx = dxStart; dx <= searchRadius; dx++) {
        const rowEnd = Math.min(pEnd, stripH - dy);
        if (pStart >= rowEnd) continue;

        const xStart = dx < 0 ? -dx : 0;
        const xEnd = dx > 0 ? width - dx : width;
        if (xStart >= xEnd) continue;

        const hStart = Math.max(0, pStart - patchRadius);
        const hEnd = Math.min(stripH, rowEnd + patchRadius);

        computeShiftHorizontalSum(
          yStrip,
          uStrip,
          vStrip,
          diff,
          hSum,
          width,
          stripH,
          dx,
          dy,
          xStart,
          xEnd,
          hStart,
          hEnd,
          patchRadius
        );

        accumulateShiftWeights(
          yStrip,
          uStrip,
          vStrip,
          hSum,
          vSum,
          sumW,
          maxW,
          accY,
          accU,
          accV,
          width,
          dx,
          dy,
          xStart,
          xEnd,
          pStart,
          rowEnd,
          hStart,
          hEnd,
          patchRadius,
          weightScale
        );
      }
    }

    writeDenoisedStrip(
      data,
      out,
      width,
      gStart,
      localY0,
      localY1,
      yStrip,
      uStrip,
      vStrip,
      sumW,
      maxW,
      accY,
      accU,
      accV,
      lumaStrength,
      chromaStrength
    );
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

/**
 * Switching median filter for salt-and-pepper impulses. Only pixels whose RGB
 * channels are all 0 or all 255 are replaced, by the per-channel median of the
 * non-impulse neighbours (3x3, widened to 5x5 if too few remain). All other
 * pixels are untouched, so clean detail is preserved.
 */
export function applyImpulseMedian(input: RawImageBuffer): RawImageBuffer {
  const { width: w, height: h, data } = input;
  const out = new Uint8ClampedArray(data);
  const isImpulse = (p: number) =>
    (data[p] === 0 && data[p + 1] === 0 && data[p + 2] === 0) ||
    (data[p] === 255 && data[p + 1] === 255 && data[p + 2] === 255);
  const buf: number[][] = [[], [], []];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      if (!isImpulse(p)) continue;
      for (const radius of [1, 2]) {
        buf[0].length = buf[1].length = buf[2].length = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -radius; dx <= radius; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w || (dx === 0 && dy === 0)) continue;
            const q = (yy * w + xx) * 4;
            if (isImpulse(q)) continue;
            buf[0].push(data[q]);
            buf[1].push(data[q + 1]);
            buf[2].push(data[q + 2]);
          }
        }
        if (buf[0].length >= 3) {
          for (let c = 0; c < 3; c++) {
            buf[c].sort((a, b) => a - b);
            out[p + c] = buf[c][buf[c].length >> 1];
          }
          break;
        }
      }
    }
  }
  return { width: w, height: h, data: out };
}

type StepProcessor = (
  input: RawImageBuffer,
  parameters: Record<string, number>
) => RawImageBuffer;

const STEP_PROCESSORS: Record<PipelineStep["methodId"], StepProcessor> = {
  impulse_median: applyImpulseMedian,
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
