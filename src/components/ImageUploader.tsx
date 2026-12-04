"use client";

import { useRef, useState } from "react";
import { formatFileSize } from "@/lib/validation";
import type { SourceImage } from "@/types/enhancement";
import styles from "./ImageUploader.module.css";

interface ImageUploaderProps {
  sourceImage: SourceImage | null;
  error: string | null;
  isBusy: boolean;
  onFileSelected: (file: File) => void;
  onReset: () => void;
}

export function ImageUploader({
  sourceImage,
  error,
  isBusy,
  onFileSelected,
  onReset,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isBusy) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  return (
    <section className={styles.panel} aria-label="Image Upload">
      <div className={styles.headerRow}>
        <h2 className={styles.sectionLabel}>1. Input Image (Photography)</h2>
        <span className={styles.constraintHint}>JPEG / JPG / PNG · max 10 MB · session-only</span>
      </div>

      <div
        className={`${styles.dropzone} ${isDragging ? styles.dropzoneActive : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <div className={styles.fileMeta}>
          {sourceImage ? (
            <>
              <span className={styles.fileName}>✓ {sourceImage.fileName}</span>
              <span className={styles.fileSub}>
                {sourceImage.width} × {sourceImage.height} px · {formatFileSize(sourceImage.fileSize)} ·{" "}
                {sourceImage.mimeType}
              </span>
            </>
          ) : (
            <>
              <span className={styles.fileName}>● Drop an image file here or choose from disk</span>
              <span className={styles.fileSub}>
                Decoded at original resolution in browser memory. Nothing is uploaded or saved.
              </span>
            </>
          )}
        </div>

        <div className={styles.actions}>
          <input
            ref={inputRef}
            type="file"
            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
            className={styles.hiddenInput}
            onChange={handleFileChange}
            disabled={isBusy}
          />
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => inputRef.current?.click()}
            disabled={isBusy}
          >
            {sourceImage ? "Replace Image" : "Select Image"}
          </button>
          {sourceImage && (
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={onReset}
              disabled={isBusy}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          ✕ {error}
        </div>
      )}
    </section>
  );
}
