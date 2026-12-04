"use client";

import { useEffect, useRef } from "react";
import { drawImageDataToCanvas } from "@/lib/canvasHelpers";
import type { EnhancementResult, SourceImage } from "@/types/enhancement";
import styles from "./ComparisonView.module.css";

interface ComparisonViewProps {
  sourceImage: SourceImage | null;
  result: EnhancementResult | null;
  isProcessing: boolean;
  onDownload: (format: "image/png" | "image/jpeg") => void;
  onReset: () => void;
}

export function ComparisonView({
  sourceImage,
  result,
  isProcessing,
  onDownload,
  onReset,
}: ComparisonViewProps) {
  const beforeCanvasRef = useRef<HTMLCanvasElement>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    drawImageDataToCanvas(beforeCanvasRef.current, sourceImage?.imageData ?? null);
  }, [sourceImage]);

  useEffect(() => {
    drawImageDataToCanvas(afterCanvasRef.current, result?.outputImageData ?? null);
  }, [result]);

  return (
    <section className={styles.panel} aria-label="Before and After Comparison">
      <div className={styles.headerRow}>
        <h2 className={styles.sectionLabel}>2. Before / After Comparison (Original Resolution)</h2>

        <div className={styles.exportControls}>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => onDownload("image/png")}
            disabled={!result || isProcessing}
          >
            Download PNG
          </button>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => onDownload("image/jpeg")}
            disabled={!result || isProcessing}
          >
            Download JPG
          </button>
          {sourceImage && (
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={onReset}
              disabled={isProcessing}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className={styles.grid}>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardTitle}>Before (Input)</span>
            <span className={styles.cardMeta}>
              {sourceImage ? `${sourceImage.width} × ${sourceImage.height}` : "—"}
            </span>
          </div>
          <div className={styles.canvasFrame}>
            {sourceImage ? (
              <canvas ref={beforeCanvasRef} className={styles.canvas} />
            ) : (
              <span className={styles.placeholder}>Upload an image to inspect the original input.</span>
            )}
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardTitle}>After (Enhanced)</span>
            <span className={styles.cardMeta}>
              {result
                ? `${result.outputImageData.width} × ${result.outputImageData.height}`
                : "—"}
            </span>
          </div>
          <div className={styles.canvasFrame}>
            {isProcessing ? (
              <span className={styles.placeholder}>● Running pixel pipeline in Web Worker…</span>
            ) : result ? (
              <canvas ref={afterCanvasRef} className={styles.canvas} />
            ) : (
              <span className={styles.placeholder}>
                Run enhancement to render the processed output.
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
