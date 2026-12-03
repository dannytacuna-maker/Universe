"use client";

import { useState } from "react";

import {
  createStrengthFocusOption,
  type StrengthFocusOption,
} from "@/lib/training-preferences";

import styles from "./strength-focus-editor.module.css";

type StrengthFocusEditorProps = Readonly<{
  onChange: (options: readonly StrengthFocusOption[]) => void;
  options: readonly StrengthFocusOption[];
}>;

export function StrengthFocusEditor({
  onChange,
  options,
}: StrengthFocusEditorProps) {
  const [draft, setDraft] = useState("");

  const rename = (id: string, label: string) => {
    onChange(
      options.map((option) =>
        option.id === id ? { ...option, label: label.slice(0, 24) } : option,
      ),
    );
  };

  const remove = (id: string) => {
    if (options.length <= 1) return;
    onChange(options.filter((option) => option.id !== id));
  };

  const add = () => {
    try {
      const next = createStrengthFocusOption(draft);
      onChange([...options, next]);
      setDraft("");
    } catch {
      // Keep draft so the member can fix the name.
    }
  };

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <strong>Workout days</strong>
        <span>Rename, add, or remove the focuses you log.</span>
      </header>
      <ul className={styles.list}>
        {options.map((option) => (
          <li key={option.id}>
            <input
              aria-label={`Rename ${option.label}`}
              onChange={(event) => rename(option.id, event.target.value)}
              value={option.label}
            />
            <button
              aria-label={`Remove ${option.label}`}
              disabled={options.length <= 1}
              onClick={() => remove(option.id)}
              type="button"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        className={styles.addRow}
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          onChange={(event) => setDraft(event.target.value)}
          placeholder="e.g. Upper, Lower, Full body"
          value={draft}
        />
        <button type="submit">Add</button>
      </form>
    </div>
  );
}
