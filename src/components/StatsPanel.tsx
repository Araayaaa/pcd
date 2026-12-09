"use client";

import { buildQualitativeEvaluation } from "@/lib/imageStats";
import type { ImageStats, PipelineStep } from "@/types/enhancement";
import styles from "./StatsPanel.module.css";

interface StatsPanelProps {
  beforeStats: ImageStats;
  afterStats: ImageStats;
  beforeNoise: number;
  afterNoise: number;
  steps: readonly PipelineStep[];
}

function HistogramBars({ histogram, color }: { histogram: number[]; color: string }) {
  const maxCount = Math.max(1, ...histogram);
  return (
    <svg
      viewBox="0 0 256 64"
      preserveAspectRatio="none"
      className={styles.histogramSvg}
      aria-hidden="true"
    >
      {histogram.map((count, idx) => {
        const barHeight = (count / maxCount) * 64;
        if (barHeight <= 0) return null;
        return (
          <rect
            key={idx}
            x={idx}
            y={64 - barHeight}
            width={1}
            height={barHeight}
            fill={color}
          />
        );
      })}
    </svg>
  );
}

function formatDelta(delta: number, decimals = 2): string {
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(decimals)}`;
}

export function StatsPanel({
  beforeStats,
  afterStats,
  beforeNoise,
  afterNoise,
  steps,
}: StatsPanelProps) {
  const evaluation = buildQualitativeEvaluation(beforeStats, afterStats, steps);

  const rows: {
    metric: string;
    before: string;
    after: string;
    delta: number;
    decimals: number;
    goal1: string;
    lowerIsBetter?: boolean;
  }[] = [
    {
      metric: "Mean Luminance (0–255)",
      before: beforeStats.mean.toFixed(2),
      after: afterStats.mean.toFixed(2),
      delta: afterStats.mean - beforeStats.mean,
      decimals: 2,
      goal1: "Kecerahan: foto gelap menjadi lebih terlihat",
    },
    {
      metric: "Std Dev / Contrast",
      before: beforeStats.stdDev.toFixed(2),
      after: afterStats.stdDev.toFixed(2),
      delta: afterStats.stdDev - beforeStats.stdDev,
      decimals: 2,
      goal1: "Kontras: objek lebih mudah dibedakan dari latar",
    },
    {
      metric: "Shannon Entropy (bits)",
      before: beforeStats.entropy.toFixed(3),
      after: afterStats.entropy.toFixed(3),
      delta: afterStats.entropy - beforeStats.entropy,
      decimals: 3,
      goal1: "Kekayaan detail/informasi tonal",
    },
    {
      metric: "Intensity Min / Max",
      before: `${beforeStats.min} / ${beforeStats.max}`,
      after: `${afterStats.min} / ${afterStats.max}`,
      delta: afterStats.max - afterStats.min - (beforeStats.max - beforeStats.min),
      decimals: 0,
      goal1: "Rentang dinamis yang terpakai",
    },
    {
      metric: "Estimasi Noise σ (Immerkaer/MAD)",
      before: beforeNoise.toFixed(2),
      after: afterNoise.toFixed(2),
      delta: afterNoise - beforeNoise,
      decimals: 2,
      goal1: "Pengurangan noise (Tujuan 1) · juga bukti Tujuan 5 tanpa referensi",
      lowerIsBetter: true,
    },
  ];

  return (
    <section className={styles.panel} aria-label="Quantitative and Qualitative Evaluation">
      <div className={styles.headerRow}>
        <h2 className={styles.sectionLabel}>3. Quantitative &amp; Qualitative Evaluation</h2>
      </div>

      <table className={styles.table}>
        <thead>
          <tr>
            <th>Metric</th>
            <th>Before</th>
            <th>After</th>
            <th>Delta</th>
            <th>Kaitan dengan Tujuan 1</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.metric}>
              <td>{row.metric}</td>
              <td>{row.before}</td>
              <td>{row.after}</td>
              <td
                className={
                  (row.lowerIsBetter ? row.delta < 0 : row.delta > 0)
                    ? styles.deltaPositive
                    : styles.deltaNeutral
                }
              >
                {formatDelta(row.delta, row.decimals)}
              </td>
              <td>{row.goal1}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className={styles.goalNote}>
        <strong>Pemetaan ke Tujuan 1</strong> (<em>meningkatkan kualitas visual bagi manusia</em>): mean
        = kecerahan, std dev = kontras, entropy = kekayaan detail, min/max = rentang dinamis, dan estimasi noise =
        pengurangan noise. Untuk foto nyata yang berisik, estimasi noise sebelum/sesudah merupakan bukti{" "}
        <strong>Tujuan 5 tanpa citra referensi</strong>; evaluasi dengan referensi (PSNR/SSIM) tersedia di Mode
        Uji Pemulihan. Catatan: gamma/kontras dapat menaikkan σ absolut karena memperkuat sinyal, jadi baca
        bersama pipeline yang dipakai.
      </p>

      <div className={styles.histogramGrid}>
        <div className={styles.histogramBox}>
          <span className={styles.histogramLabel}>Before Luminance Histogram (0–255)</span>
          <HistogramBars histogram={beforeStats.histogram} color="#737373" />
        </div>
        <div className={styles.histogramBox}>
          <span className={styles.histogramLabel}>After Luminance Histogram (0–255)</span>
          <HistogramBars histogram={afterStats.histogram} color="#34d399" />
        </div>
      </div>

      <div
        className={`${styles.noteBanner} ${
          evaluation.status === "neutral" ? styles.noteNeutral : ""
        }`}
      >
        {evaluation.status === "improved" ? "✓" : "●"} {evaluation.summary}
      </div>
    </section>
  );
}
