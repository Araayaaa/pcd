import type { EnhancementMethod, EnhancementMethodId, PipelineStep } from "@/types/enhancement";

/**
 * Registry of classical pixel/spatial enhancement operations mapped to Goal 1
 * ("Meningkatkan kualitas visual bagi manusia") for photography.
 */
export const ENHANCEMENT_METHODS: readonly EnhancementMethod[] = [
  {
    id: "noise_reduction",
    label: "Smoothing & Noise Reduction (Impulse + Edge-Preserving)",
    goal: "visual_quality",
    parameters: { lumaStrength: 0.9, chromaStrength: 1.0, sigmaRange: 18, impulseThreshold: 24 },
    description:
      "Applies adaptive switching median impulse removal followed by 7x7 edge-preserving luminance smoothing and joint-bilateral chroma smoothing to clean grain without blurring edges.",
    expectedMetricNote: "Smooths flat-area noise and salt-and-pepper artifacts while keeping edges intact.",
  },
  {
    id: "gamma_correction",
    label: "Gamma Correction (Exposure-Adaptive)",
    goal: "visual_quality",
    parameters: { gamma: 0.58, maxToeSlope: 2.2, adaptive: 1 },
    description:
      "Adaptive shadow-safe power-law transform that lifts underexposed shadows automatically while avoiding over-brightening already well-exposed or B&W photos.",
    expectedMetricNote: "Lifts dark photos cleanly while keeping well-exposed midtones balanced.",
  },
  {
    id: "contrast_stretching",
    label: "Contrast Stretching (1%–99%)",
    goal: "visual_quality",
    parameters: { lowPercentile: 1, highPercentile: 99, maxGain: 1.65 },
    description:
      "Stretches luminance from the 1st–99th percentile range with a gain cap and shadow-chroma protection so dark or near-black images never blow up into purple/cyan artifacts.",
    expectedMetricNote: "Expands tonal range and increases standard deviation (contrast) safely.",
  },
  {
    id: "histogram_equalization",
    label: "Luminance Histogram Equalization",
    goal: "visual_quality",
    parameters: { strength: 0.7 },
    description:
      "Redistributes pixel luminance via cumulative distribution function (CDF) and blends with original luminance to keep natural colors.",
    expectedMetricNote: "Increases Shannon entropy and spreads histogram utilization.",
  },
  {
    id: "unsharp_mask",
    label: "Unsharp Masking (Luminance Sharpening)",
    goal: "visual_quality",
    parameters: { amount: 0.75, threshold: 4 },
    description:
      "Adds a threshold-gated 5x5 luminance high-pass detail layer so real edges become visibly crisper without re-sharpening flat-area grain or color noise.",
    expectedMetricNote: "Enhances edge acutance and local micro-contrast cleanly.",
  },
  {
    id: "brightness_offset",
    label: "Linear Exposure Gain & Bias",
    goal: "visual_quality",
    parameters: { gain: 1.15, bias: 10 },
    description:
      "Uniformly scales intensity (alpha * I + beta) for a gentle overall exposure lift.",
    expectedMetricNote: "Shifts mean luminance upward across all tonal zones.",
  },
] as const;

export const DEFAULT_PIPELINE_IDS: readonly EnhancementMethodId[] = [
  "noise_reduction",
  "gamma_correction",
  "contrast_stretching",
  "unsharp_mask",
];

const METHOD_BY_ID = new Map<EnhancementMethodId, EnhancementMethod>(
  ENHANCEMENT_METHODS.map((method) => [method.id, method])
);

export function getEnhancementMethod(id: EnhancementMethodId): EnhancementMethod | undefined {
  return METHOD_BY_ID.get(id);
}

/**
 * Converts an ordered list of method IDs into numbered PipelineStep objects.
 */
export function buildPipelineSteps(methodIds: readonly EnhancementMethodId[]): PipelineStep[] {
  const steps: PipelineStep[] = [];
  for (const id of methodIds) {
    const method = METHOD_BY_ID.get(id);
    if (!method) continue;
    steps.push({
      order: steps.length + 1,
      methodId: method.id,
      label: method.label,
      parameters: { ...method.parameters },
      description: method.description,
    });
  }
  return steps;
}
