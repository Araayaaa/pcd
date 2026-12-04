import { computeLuminance } from "@/lib/imageProcessing";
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
