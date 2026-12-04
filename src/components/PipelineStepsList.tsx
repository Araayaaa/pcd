"use client";

import type { PipelineStep } from "@/types/enhancement";
import styles from "./PipelineStepsList.module.css";

interface PipelineStepsListProps {
  steps: readonly PipelineStep[];
  durationMs?: number;
}

export function PipelineStepsList({ steps, durationMs }: PipelineStepsListProps) {
  return (
    <section className={styles.panel} aria-label="Pipeline Steps">
      <div className={styles.headerRow}>
        <h2 className={styles.sectionLabel}>Active Processing Stages (Tahapan)</h2>
        {typeof durationMs === "number" && (
          <span className={styles.meta}>✓ Completed in {durationMs} ms</span>
        )}
      </div>

      {steps.length === 0 ? (
        <div className={styles.meta}>No active stages selected.</div>
      ) : (
        <ol className={styles.list}>
          {steps.map((step) => {
            const paramSummary = Object.entries(step.parameters)
              .map(([key, value]) => `${key}=${value}`)
              .join(", ");
            return (
              <li key={`${step.order}-${step.methodId}`} className={styles.item}>
                <span className={styles.stepTitle}>
                  {step.order}. {step.label}
                </span>
                <span className={styles.stepParams}>{paramSummary}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
