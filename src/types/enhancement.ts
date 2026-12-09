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
  | "impulse_median"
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
  /** Estimated luminance noise sigma (Immerkaer/MAD), no reference needed (Goal 5 without reference). */
  beforeNoise: number;
  afterNoise: number;
  appliedAt: string;
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Goal 5 (restoration) test mode
// ---------------------------------------------------------------------------

export type DegradationPresetId = "ringan" | "sedang" | "berat";

export interface DegradationParams {
  /** Gaussian noise standard deviation in 0-255 intensity units. */
  sigma: number;
  /** Salt-and-pepper density, 0-1 (fraction of pixels corrupted). */
  saltPepperDensity: number;
  /** Optional Gaussian blur sigma in pixels (0 = off). */
  blurSigma: number;
  /** PRNG seed so results are reproducible. */
  seed: number;
}

export type RestorationVariantId = "nr_only" | "nr_unsharp" | "full";

export interface QualityMetrics {
  /** PSNR in dB vs the clean reference (Infinity for the reference itself). */
  psnr: number;
  /** Mean SSIM vs the clean reference (1 for the reference itself). */
  ssim: number;
  /** Estimated noise sigma (no reference needed). */
  noise: number;
}

export interface RestorationEvaluation {
  referenceNoise: number;
  degraded: QualityMetrics;
  restored: QualityMetrics;
  /** True when SSIM was computed on a downscaled copy. */
  ssimDownscaled: boolean;
  ssimWidth: number;
  ssimHeight: number;
}

export interface AblationRow {
  preset: DegradationPresetId;
  variant: RestorationVariantId;
  psnrDegraded: number;
  psnrRestored: number;
  ssimDegraded: number;
  ssimRestored: number;
  noiseDegraded: number;
  noiseRestored: number;
  pass: boolean;
}
