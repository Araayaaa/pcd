export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB limit per PRD
export const ACCEPTED_MIME_TYPES = ["image/jpeg", "image/png"] as const;
export const ACCEPTED_EXTENSIONS = [".jpg", ".jpeg", ".png"] as const;

export interface FileValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates an uploaded image file against PRD format (JPEG/JPG/PNG) and 10 MB size rules.
 */
export function validateImageFile(file: File): FileValidationResult {
  const lowerName = file.name.toLowerCase();
  const hasValidMime = (ACCEPTED_MIME_TYPES as readonly string[]).includes(file.type);
  const hasValidExtension = ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

  if (!hasValidMime && !hasValidExtension) {
    return {
      valid: false,
      error: `Unsupported file type (${file.type || file.name}). Please upload a JPEG, JPG, or PNG image.`,
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: "Selected file is empty (0 bytes).",
    };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      valid: false,
      error: `File size (${sizeMb} MB) exceeds the 10 MB upload limit.`,
    };
  }

  return { valid: true };
}

/**
 * Formats a byte count into a human-readable KB/MB string.
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
