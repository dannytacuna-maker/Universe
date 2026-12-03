"use client";

import {
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";

import styles from "./image-drop-field.module.css";

type ImageDropFieldProps = Readonly<{
  busy?: boolean;
  imageDataUrl: string | null;
  label?: string;
  onClear: () => void;
  onFile: (file: File) => void;
}>;

export function ImageDropField({
  busy = false,
  imageDataUrl,
  label = "Cover image",
  onClear,
  onFile,
}: ImageDropFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [hover, setHover] = useState(false);

  const take = (file: File | undefined) => {
    if (!file || busy) return;
    if (!file.type.startsWith("image/")) return;
    onFile(file);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setHover(true);
  };

  const onDragLeave = () => setHover(false);

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setHover(false);
    take(event.dataTransfer.files?.[0]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      inputRef.current?.click();
    }
  };

  return (
    <div className={styles.imageField}>
      <span className={styles.fieldLabel}>{label}</span>
      {imageDataUrl ? (
        <div className={styles.imagePreview}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="" src={imageDataUrl} />
          <button className={styles.ghostButton} onClick={onClear} type="button">
            Remove image
          </button>
        </div>
      ) : (
        <div
          aria-label={`${label}. Drop it here, or press Enter to choose one.`}
          className={styles.dropZone}
          data-busy={busy ? "true" : undefined}
          data-hover={hover ? "true" : undefined}
          onClick={() => inputRef.current?.click()}
          onDragLeave={onDragLeave}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onKeyDown={onKeyDown}
          role="button"
          tabIndex={0}
        >
          <span className={styles.dropCore} aria-hidden="true">
            <svg
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
            </svg>
          </span>
          <strong className={styles.dropTitle}>
            {busy ? "Compressing…" : "Drop your image here"}
          </strong>
          <span className={styles.dropHint}>PNG or JPG, up to ~1 MB</span>
          <input
            accept="image/*"
            aria-hidden="true"
            disabled={busy}
            onChange={(event) => {
              take(event.target.files?.[0]);
              event.target.value = "";
            }}
            ref={inputRef}
            tabIndex={-1}
            type="file"
          />
        </div>
      )}
    </div>
  );
}
