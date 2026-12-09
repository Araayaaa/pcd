import { degradeImage, DEGRADATION_PRESETS, PRESET_IDS } from "@/lib/degradation";
import type { RawImageBuffer } from "@/lib/imageProcessing";
import { runEnhancementPipeline } from "@/lib/imageProcessing";
import {
  computePSNR,
  computeSSIM,
  downscaleToMaxPixels,
  estimateNoise,
} from "@/lib/imageStats";
import { buildPipelineSteps, DEFAULT_PIPELINE_IDS } from "@/lib/methods";
import type {
  AblationRow,
  DegradationParams,
  EnhancementMethodId,
  PipelineStep,
  QualityMetrics,
  RestorationEvaluation,
  RestorationVariantId,
} from "@/types/enhancement";

/** SSIM is computed on a downscaled copy above this many pixels. */
export const SSIM_MAX_PIXELS = 2_000_000;
/** The ablation grid (3 presets x 3 variants) runs on at most this many pixels. */
export const ABLATION_MAX_PIXELS = 1_000_000;

export const RESTORATION_VARIANTS: readonly {
  id: RestorationVariantId;
  label: string;
  methodIds: readonly EnhancementMethodId[];
}[] = [
  { id: "nr_only", label: "Noise reduction saja", methodIds: ["noise_reduction"] },
  {
    id: "nr_unsharp",
    label: "Noise reduction + Unsharp mask",
    methodIds: ["noise_reduction", "unsharp_mask"],
  },
  { id: "full", label: "Pipeline penuh (default Tujuan 1)", methodIds: DEFAULT_PIPELINE_IDS },
];

export function variantLabel(id: RestorationVariantId): string {
  return RESTORATION_VARIANTS.find((v) => v.id === id)?.label ?? id;
}

/**
 * Noise-adaptive NLM settings. Heavier measured noise gets a stronger filter
 * (h ~ 2x sigma), larger patches and a wider search window; light noise keeps
 * the cheap Goal 1 defaults.
 */
export function adaptiveNoiseReduction(noise: number, minH: number): Record<string, number> {
  const heavy = noise > 8;
  return {
    h: Math.min(70, Math.max(minH, noise * 2)),
    patchRadius: heavy ? 2 : 1,
    searchRadius: heavy ? 6 : 3,
  };
}

/**
 * Builds the pipeline for a variant. The NLM filter strength `h` is tied to the
 * noise estimated on the degraded image so heavier degradation is filtered harder.
 */
export function buildRestorationSteps(
  variant: RestorationVariantId,
  degradedNoise: number
): PipelineStep[] {
  const ids = RESTORATION_VARIANTS.find((v) => v.id === variant)?.methodIds ?? [];
  // Every restoration variant starts with the impulse filter so the ablation
  // isolates the effect of the remaining stages on top of it.
  const steps = buildPipelineSteps(["impulse_median", ...ids]);
  const nr = adaptiveNoiseReduction(degradedNoise, 8);
  return steps.map((s) =>
    s.methodId === "noise_reduction" ? { ...s, parameters: { ...s.parameters, ...nr } } : s
  );
}

interface Scorer {
  ssimDownscaled: boolean;
  ssimWidth: number;
  ssimHeight: number;
  score: (img: RawImageBuffer) => QualityMetrics;
}

function createScorer(reference: RawImageBuffer): Scorer {
  const scaledRef = downscaleToMaxPixels(reference, SSIM_MAX_PIXELS);
  return {
    ssimDownscaled: scaledRef.factor > 1,
    ssimWidth: scaledRef.image.width,
    ssimHeight: scaledRef.image.height,
    score: (img) => ({
      // PSNR and noise stay at full resolution; only SSIM may use the downscaled copy.
      psnr: computePSNR(reference, img),
      ssim: computeSSIM(scaledRef.image, downscaleToMaxPixels(img, SSIM_MAX_PIXELS).image),
      noise: estimateNoise(img),
    }),
  };
}

export function isImprovement(degraded: QualityMetrics, restored: QualityMetrics): boolean {
  return restored.psnr > degraded.psnr && restored.ssim > degraded.ssim;
}

export interface RestorationOutcome {
  degraded: RawImageBuffer;
  restored: RawImageBuffer;
  steps: PipelineStep[];
  evaluation: RestorationEvaluation;
}

export function runRestorationTest(
  reference: RawImageBuffer,
  params: DegradationParams,
  variant: RestorationVariantId
): RestorationOutcome {
  const degraded = degradeImage(reference, params);
  const degradedNoise = estimateNoise(degraded);
  const steps = buildRestorationSteps(variant, degradedNoise);
  const restored = runEnhancementPipeline(degraded, steps);
  const scorer = createScorer(reference);
  return {
    degraded,
    restored,
    steps,
    evaluation: {
      referenceNoise: estimateNoise(reference),
      degraded: scorer.score(degraded),
      restored: scorer.score(restored),
      ssimDownscaled: scorer.ssimDownscaled,
      ssimWidth: scorer.ssimWidth,
      ssimHeight: scorer.ssimHeight,
    },
  };
}

/**
 * Ablation grid: 3 presets x 3 pipeline variants. Runs on a downscaled copy
 * (<= ABLATION_MAX_PIXELS) because it executes nine full restorations.
 */
export function runAblation(
  reference: RawImageBuffer,
  baseParams: Pick<DegradationParams, "blurSigma" | "seed">
): { rows: AblationRow[]; width: number; height: number; downscaled: boolean } {
  const { image, factor } = downscaleToMaxPixels(reference, ABLATION_MAX_PIXELS);
  const scorer = createScorer(image);
  const rows: AblationRow[] = [];

  for (const preset of PRESET_IDS) {
    const params = { ...DEGRADATION_PRESETS[preset], ...baseParams };
    const degraded = degradeImage(image, params);
    const degradedMetrics = scorer.score(degraded);
    for (const variant of RESTORATION_VARIANTS) {
      const steps = buildRestorationSteps(variant.id, degradedMetrics.noise);
      const restoredMetrics = scorer.score(runEnhancementPipeline(degraded, steps));
      rows.push({
        preset,
        variant: variant.id,
        psnrDegraded: degradedMetrics.psnr,
        psnrRestored: restoredMetrics.psnr,
        ssimDegraded: degradedMetrics.ssim,
        ssimRestored: restoredMetrics.ssim,
        noiseDegraded: degradedMetrics.noise,
        noiseRestored: restoredMetrics.noise,
        pass: isImprovement(degradedMetrics, restoredMetrics),
      });
    }
  }
  return { rows, width: image.width, height: image.height, downscaled: factor > 1 };
}

export function ablationToCsv(
  rows: readonly AblationRow[],
  meta: { width: number; height: number; downscaled: boolean }
): string {
  const header = [
    "preset",
    "variant",
    "psnr_degraded_db",
    "psnr_restored_db",
    "ssim_degraded",
    "ssim_restored",
    "noise_degraded",
    "noise_restored",
    "delta_psnr_db",
    "delta_ssim",
    "pass",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.preset,
        variantLabel(r.variant),
        r.psnrDegraded.toFixed(2),
        r.psnrRestored.toFixed(2),
        r.ssimDegraded.toFixed(4),
        r.ssimRestored.toFixed(4),
        r.noiseDegraded.toFixed(2),
        r.noiseRestored.toFixed(2),
        (r.psnrRestored - r.psnrDegraded).toFixed(2),
        (r.ssimRestored - r.ssimDegraded).toFixed(4),
        r.pass ? "LULUS" : "CATATAN",
      ]
        .map((c) => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c))
        .join(",")
    );
  }
  lines.push(
    `# Ablasi dijalankan pada ${meta.width}x${meta.height}px${meta.downscaled ? " (di-downscale dari gambar asli)" : ""}; PSNR/SSIM pada luminance; LULUS = PSNR dan SSIM sama-sama naik.`
  );
  return lines.join("\n") + "\n";
}

/**
 * Combined Goal 1 + Goal 5 pipeline for real photos: clean impulses and noise
 * first (so brightening does not amplify them), then lift brightness/contrast
 * and sharpen. NLM settings follow the measured noise (see adaptiveNoiseReduction) and
 * never drop below the Goal 1 default strength (h = 14).
 */
export function buildCombinedSteps(noise: number): PipelineStep[] {
  const steps = buildPipelineSteps(["impulse_median", ...DEFAULT_PIPELINE_IDS]);
  const nr = adaptiveNoiseReduction(noise, 14);
  return steps.map((s) =>
    s.methodId === "noise_reduction" ? { ...s, parameters: { ...s.parameters, ...nr } } : s
  );
}
