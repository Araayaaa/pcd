/// <reference lib="webworker" />

import { runEnhancementPipeline } from "@/lib/imageProcessing";
import { computeImageStats, estimateNoise } from "@/lib/imageStats";
import type {
  ImageStats,
  PipelineStep,
} from "@/types/enhancement";

export interface EnhanceRequest {
  kind: "enhance";
  id: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  steps: PipelineStep[];
}

export type WorkerRequest = EnhanceRequest;

export interface EnhanceResponse {
  kind: "enhance";
  id: number;
  width: number;
  height: number;
  outputBuffer: ArrayBuffer;
  beforeStats: ImageStats;
  afterStats: ImageStats;
  beforeNoise: number;
  afterNoise: number;
  durationMs: number;
  error?: string;
}

export type WorkerResponse = EnhanceResponse;

const EMPTY_STATS: ImageStats = { mean: 0, stdDev: 0, entropy: 0, min: 0, max: 0, histogram: [] };

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Image processing failed inside Web Worker.";
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  const start = performance.now();

  {
    const { id, width, height, buffer, steps } = req;
    try {
      const inputData = new Uint8ClampedArray(buffer);
      const input = { data: inputData, width, height };
      const beforeStats = computeImageStats(inputData);
      const beforeNoise = estimateNoise(input);
      const enhanced = runEnhancementPipeline(input, steps);
      const afterStats = computeImageStats(enhanced.data);
      const afterNoise = estimateNoise(enhanced);
      const outputCopy = new Uint8ClampedArray(enhanced.data);
      const response: EnhanceResponse = {
        kind: "enhance",
        id,
        width,
        height,
        outputBuffer: outputCopy.buffer,
        beforeStats,
        afterStats,
        beforeNoise,
        afterNoise,
        durationMs: Math.round(performance.now() - start),
      };
      self.postMessage(response, [outputCopy.buffer]);
    } catch (err) {
      const response: EnhanceResponse = {
        kind: "enhance",
        id,
        width,
        height,
        outputBuffer: new ArrayBuffer(0),
        beforeStats: EMPTY_STATS,
        afterStats: EMPTY_STATS,
        beforeNoise: 0,
        afterNoise: 0,
        durationMs: 0,
        error: errorMessage(err),
      };
      self.postMessage(response);
    }
    return;
  }
};
