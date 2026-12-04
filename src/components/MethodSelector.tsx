"use client";

import { DEFAULT_PIPELINE_IDS, ENHANCEMENT_METHODS } from "@/lib/methods";
import type { EnhancementMethodId } from "@/types/enhancement";
import styles from "./MethodSelector.module.css";

interface MethodSelectorProps {
  selectedIds: EnhancementMethodId[];
  hasSourceImage: boolean;
  isProcessing: boolean;
  onChange: (nextIds: EnhancementMethodId[]) => void;
  onRun: () => void;
}

export function MethodSelector({
  selectedIds,
  hasSourceImage,
  isProcessing,
  onChange,
  onRun,
}: MethodSelectorProps) {
  const toggleMethod = (id: EnhancementMethodId) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const moveMethod = (id: EnhancementMethodId, direction: -1 | 1) => {
    const idx = selectedIds.indexOf(id);
    if (idx === -1) return;
    const target = idx + direction;
    if (target < 0 || target >= selectedIds.length) return;
    const copy = [...selectedIds];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    onChange(copy);
  };

  const canRun = hasSourceImage && selectedIds.length > 0 && !isProcessing;

  return (
    <section className={styles.panel} aria-label="Enhancement Method Selector">
      <div className={styles.headerRow}>
        <h2 className={styles.sectionLabel}>2. Enhancement Pipeline (Goal 1 · Visual Quality)</h2>
        <button
          type="button"
          className={styles.presetBtn}
          onClick={() => onChange([...DEFAULT_PIPELINE_IDS])}
          disabled={isProcessing}
        >
          Reset to recommended preset
        </button>
      </div>

      <div className={styles.methodList}>
        {ENHANCEMENT_METHODS.map((method) => {
          const stepIndex = selectedIds.indexOf(method.id);
          const isSelected = stepIndex !== -1;

          return (
            <div
              key={method.id}
              className={`${styles.methodItem} ${isSelected ? styles.methodItemSelected : ""}`}
            >
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  className={styles.checkbox}
                  checked={isSelected}
                  onChange={() => toggleMethod(method.id)}
                  disabled={isProcessing}
                />
                <span className={styles.methodInfo}>
                  <span className={styles.methodTitleRow}>
                    <span>{method.label}</span>
                    <span className={styles.goalBadge}>Goal 1</span>
                  </span>
                  <span className={styles.methodDesc}>{method.description}</span>
                </span>
              </label>

              {isSelected && (
                <div className={styles.orderControls}>
                  <span className={styles.orderBadge}>#{stepIndex + 1}</span>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    title="Move earlier in pipeline"
                    aria-label={`Move ${method.label} up`}
                    onClick={() => moveMethod(method.id, -1)}
                    disabled={isProcessing || stepIndex === 0}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    title="Move later in pipeline"
                    aria-label={`Move ${method.label} down`}
                    onClick={() => moveMethod(method.id, 1)}
                    disabled={isProcessing || stepIndex === selectedIds.length - 1}
                  >
                    ↓
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className={styles.footerRow}>
        <span className={styles.helperText}>
          {selectedIds.length === 0 ? (
            <span className={styles.warningText}>● Select at least one enhancement step.</span>
          ) : (
            `${selectedIds.length} pipeline step${selectedIds.length > 1 ? "s" : ""} selected · runs in Web Worker`
          )}
        </span>
        <button type="button" className={styles.runBtn} onClick={onRun} disabled={!canRun}>
          {isProcessing ? "Processing…" : "Run Enhancement"}
        </button>
      </div>
    </section>
  );
}
