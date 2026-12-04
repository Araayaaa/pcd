import type { EnhancementMethod, EnhancementMethodId, PipelineStep } from "@/types/enhancement";

/**
 * Registry of classical pixel/spatial enhancement operations mapped to Goal 1
 * ("Meningkatkan kualitas visual bagi manusia") for photography.
 */
export const ENHANCEMENT_METHODS: readonly EnhancementMethod[] = [
  {
    id: "gamma_correction",
    label: "Gamma Correction",
    goal: "visual_quality",
    parameters: { gamma: 0.55 },
    description:
      "Non-linear power-law transform (gamma < 1) that lifts underexposed shadows while preserving bright highlights.",
    expectedMetricNote: "Raises mean intensity in dark photos without clipping bright regions.",
  },
  {
    id: "contrast_stretching",
    label: "Contrast Stretching (1%–99%)",
    goal: "visual_quality",
    parameters: { lowPercentile: 1, highPercentile: 99 },
    description:
      "Stretches luminance from the 1st–99th percentile range across [0, 255] while preserving RGB ratios.",
    expectedMetricNote: "Expands tonal range and increases standard deviation (contrast).",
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
    label: "Unsharp Masking (Sharpening)",
    goal: "visual_quality",
    parameters: { amount: 0.6 },
    description:
      "Adds a weighted high-pass detail layer (original minus 3x3 Gaussian blur) to improve perceived edge crispness.",
    expectedMetricNote: "Enhances local edge micro-contrast and visual clarity.",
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
