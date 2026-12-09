/**
 * Assignment goal identifiers defined in docs/PRD.md.
 * This workspace targets Goal 1 ("visual_quality") for photography.
 */
export type EnhancementGoal =
  | "visual_quality"
  | "machine_recognition"
  | "segmentation"
  | "measurement"
  | "restoration"
  | "interpretation";

export type EnhancementMethodId =
  | "noise_reduction"
  | "gamma_correction"
  | "contrast_stretching"
  | "histogram_equalization"
  | "unsharp_mask"
  | "brightness_offset";

export interface EnhancementMethod {
  id: EnhancementMethodId;
  label: string;
  goal: EnhancementGoal;
  parameters: Record<string, number>;
  description: string;
  expectedMetricNote: string;
}

export interface PipelineStep {
  order: number;
  methodId: EnhancementMethodId;
  label: string;
  parameters: Record<string, number>;
  description: string;
}

export interface SourceImage {
  fileName: string;
  mimeType: string;
  fileSize: number;
  width: number;
  height: number;
  imageData: ImageData;
}

export interface ImageStats {
  mean: number;
  stdDev: number;
  entropy: number;
  min: number;
  max: number;
  histogram: number[];
}

export interface EnhancementResult {
  pipelineSteps: PipelineStep[];
  outputImageData: ImageData;
  beforeStats: ImageStats;
  afterStats: ImageStats;
  appliedAt: string;
  durationMs: number;
}
