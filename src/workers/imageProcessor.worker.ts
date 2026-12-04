/// <reference lib="webworker" />

import { runEnhancementPipeline } from "@/lib/imageProcessing";
import { computeImageStats } from "@/lib/imageStats";
import type { ImageStats, PipelineStep } from "@/types/enhancement";

export interface WorkerRequest {
  id: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  steps: PipelineStep[];
}

export interface WorkerResponse {
  id: number;
  width: number;
  height: number;
  outputBuffer: ArrayBuffer;
  beforeStats: ImageStats;
  afterStats: ImageStats;
  durationMs: number;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, width, height, buffer, steps } = event.data;
  const start = performance.now();

  try {
    const inputData = new Uint8ClampedArray(buffer);
    const beforeStats = computeImageStats(inputData);
    const enhanced = runEnhancementPipeline({ data: inputData, width, height }, steps);
    const afterStats = computeImageStats(enhanced.data);
    const durationMs = Math.round(performance.now() - start);

    const outputCopy = new Uint8ClampedArray(enhanced.data);
    const response: WorkerResponse = {
      id,
      width,
      height,
      outputBuffer: outputCopy.buffer,
      beforeStats,
      afterStats,
      durationMs,
    };

    self.postMessage(response, [outputCopy.buffer]);
  } catch (err) {
    const response: WorkerResponse = {
      id,
      width,
      height,
      outputBuffer: new ArrayBuffer(0),
      beforeStats: { mean: 0, stdDev: 0, entropy: 0, min: 0, max: 0, histogram: [] },
      afterStats: { mean: 0, stdDev: 0, entropy: 0, min: 0, max: 0, histogram: [] },
      durationMs: 0,
      error: err instanceof Error ? err.message : "Image processing failed inside Web Worker.",
    };
    self.postMessage(response);
  }
};
