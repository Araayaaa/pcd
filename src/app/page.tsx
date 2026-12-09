"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ComparisonView } from "@/components/ComparisonView";
import { ImageUploader } from "@/components/ImageUploader";
import { StatsPanel } from "@/components/StatsPanel";
import { decodeImageFile, downloadImageData } from "@/lib/canvasHelpers";
import { runEnhancementPipeline } from "@/lib/imageProcessing";
import { computeImageStats, estimateNoise } from "@/lib/imageStats";
import { buildCombinedSteps } from "@/lib/restoration";
import { validateImageFile } from "@/lib/validation";
import type { EnhancementResult, PipelineStep, SourceImage } from "@/types/enhancement";
import type { EnhanceRequest, WorkerResponse } from "@/workers/imageProcessor.worker";
import styles from "./page.module.css";

/** Combined Goal 1 + 5 pipeline, tuned to the noise measured on the upload. */
function stepsFor(image: SourceImage): PipelineStep[] {
  const noise = estimateNoise({
    data: image.imageData.data,
    width: image.width,
    height: image.height,
  });
  return buildCombinedSteps(noise);
}

export default function HomePage() {
  const [sourceImage, setSourceImage] = useState<SourceImage | null>(null);
  const [result, setResult] = useState<EnhancementResult | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [processError, setProcessError] = useState<string | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const handleReset = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    requestIdRef.current += 1;
    setSourceImage(null);
    setResult(null);
    setUploadError(null);
    setProcessError(null);
    setIsDecoding(false);
    setIsProcessing(false);
  }, []);

  const runOnMainThread = useCallback((image: SourceImage, steps: PipelineStep[]) => {
    const start = performance.now();
    const beforeStats = computeImageStats(image.imageData.data);
    const output = runEnhancementPipeline(
      { data: image.imageData.data, width: image.width, height: image.height },
      steps
    );
    const afterStats = computeImageStats(output.data);
    const beforeNoise = estimateNoise({
      data: image.imageData.data,
      width: image.width,
      height: image.height,
    });
    const afterNoise = estimateNoise(output);
    const outputImageData = new ImageData(
      new Uint8ClampedArray(output.data),
      output.width,
      output.height
    );
    setResult({
      pipelineSteps: steps,
      outputImageData,
      beforeStats,
      afterStats,
      beforeNoise,
      afterNoise,
      appliedAt: new Date().toISOString(),
      durationMs: Math.round(performance.now() - start),
    });
  }, []);

  const processImage = useCallback(
    (image: SourceImage) => {
      setProcessError(null);
      setIsProcessing(true);
      const steps = stepsFor(image);

      if (typeof Worker === "undefined") {
        try {
          runOnMainThread(image, steps);
        } catch (err) {
          setProcessError(err instanceof Error ? err.message : "Processing failed.");
        } finally {
          setIsProcessing(false);
        }
        return;
      }

      const requestId = ++requestIdRef.current;
      if (!workerRef.current) {
        workerRef.current = new Worker(
          new URL("../workers/imageProcessor.worker.ts", import.meta.url)
        );
      }

      const worker = workerRef.current;
      const pixelCopy = new Uint8ClampedArray(image.imageData.data);

      const cleanup = () => {
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
      };

      const onMessage = (event: MessageEvent<WorkerResponse>) => {
        const data = event.data;
        if (data.kind !== "enhance" || data.id !== requestId) return;
        cleanup();

        if (data.error) {
          setProcessError(data.error);
          setIsProcessing(false);
          return;
        }

        const outputBytes = new Uint8ClampedArray(data.outputBuffer);
        const outputImageData = new ImageData(outputBytes, data.width, data.height);
        setResult({
          pipelineSteps: steps,
          outputImageData,
          beforeStats: data.beforeStats,
          afterStats: data.afterStats,
          beforeNoise: data.beforeNoise,
          afterNoise: data.afterNoise,
          appliedAt: new Date().toISOString(),
          durationMs: data.durationMs,
        });
        setIsProcessing(false);
      };

      const onError = (event: ErrorEvent) => {
        cleanup();
        workerRef.current?.terminate();
        workerRef.current = null;
        setProcessError(event.message || "Web Worker processing error.");
        setIsProcessing(false);
      };

      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);

      const payload: EnhanceRequest = {
        kind: "enhance",
        id: requestId,
        width: image.width,
        height: image.height,
        buffer: pixelCopy.buffer,
        steps,
      };

      worker.postMessage(payload, [pixelCopy.buffer]);
    },
    [runOnMainThread]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      setUploadError(null);
      setProcessError(null);

      const validation = validateImageFile(file);
      if (!validation.valid) {
        setUploadError(validation.error ?? "Invalid image file.");
        return;
      }

      setIsDecoding(true);
      try {
        const decoded = await decodeImageFile(file);
        setSourceImage(decoded);
        setResult(null);
        setIsDecoding(false);
        processImage(decoded);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : "Failed to decode uploaded image.");
        setIsDecoding(false);
      }
    },
    [processImage]
  );

  const handleDownload = useCallback(
    async (format: "image/png" | "image/jpeg") => {
      if (!result || !sourceImage) return;
      setProcessError(null);
      try {
        await downloadImageData(result.outputImageData, sourceImage.fileName, format);
      } catch (err) {
        setProcessError(err instanceof Error ? err.message : "Failed to download output image.");
      }
    },
    [result, sourceImage]
  );

  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Perbaikan Citra Digital</h1>
        </div>
      </header>

      <ImageUploader
        sourceImage={sourceImage}
        error={uploadError}
        isBusy={isDecoding || isProcessing}
        onFileSelected={handleFileSelected}
        onReset={handleReset}
      />

      {processError && (
        <div className={styles.errorBanner} role="alert">
          ✕ {processError}
        </div>
      )}

      <ComparisonView
        sourceImage={sourceImage}
        result={result}
        isProcessing={isProcessing}
        onDownload={handleDownload}
        onReset={handleReset}
      />

      {result && (
        <StatsPanel
          beforeStats={result.beforeStats}
          afterStats={result.afterStats}
          beforeNoise={result.beforeNoise}
          afterNoise={result.afterNoise}
          steps={result.pipelineSteps}
        />
      )}
    </main>
  );
}
