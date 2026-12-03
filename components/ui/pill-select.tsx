"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

import styles from "./pill-select.module.css";

export type PillSelectOption = Readonly<{
  label: string;
  value: string;
}>;

type PillSelectProps = Readonly<{
  className?: string;
  disabled?: boolean;
  label?: string;
  name?: string;
  onChange?: (value: string) => void;
  options: readonly PillSelectOption[];
  value: string;
}>;

type MenuPosition = Readonly<{
  left: number;
  maxHeight: number;
  top: number;
  width: number;
}>;

function measureMenu(trigger: HTMLElement): MenuPosition {
  const rect = trigger.getBoundingClientRect();
  const gutter = 8;
  const preferredMax = 240;
  const spaceBelow = window.innerHeight - rect.bottom - gutter;
  const spaceAbove = rect.top - gutter;
  const openUp = spaceBelow < 160 && spaceAbove > spaceBelow;
  const maxHeight = Math.max(
    120,
    Math.min(preferredMax, openUp ? spaceAbove : spaceBelow),
  );
  const top = openUp
    ? Math.max(gutter, rect.top - maxHeight - 6)
    : rect.bottom + 6;

  return {
    left: Math.min(
      rect.left,
      Math.max(gutter, window.innerWidth - rect.width - gutter),
    ),
    maxHeight,
    top,
    width: rect.width,
  };
}

export function PillSelect({
  className,
  disabled = false,
  label,
  name,
  onChange,
  options,
  value,
}: PillSelectProps) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const selected =
    options.find((option) => option.value === value) ?? options[0] ?? null;

  useLayoutEffect(() => {
    if (!open || triggerRef.current === null) {
      setMenuPosition(null);
      return;
    }

    const update = () => {
      if (triggerRef.current === null) return;
      setMenuPosition(measureMenu(triggerRef.current));
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open]);

  const choose = (next: string) => {
    onChange?.(next);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (
      event.key === "ArrowDown" ||
      event.key === "Enter" ||
      event.key === " "
    ) {
      event.preventDefault();
      setOpen(true);
    }
  };

  const menuStyle: CSSProperties | undefined =
    menuPosition === null
      ? undefined
      : {
          left: menuPosition.left,
          maxHeight: menuPosition.maxHeight,
          top: menuPosition.top,
          width: menuPosition.width,
        };

  return (
    <div
      className={[styles.root, className].filter(Boolean).join(" ")}
      data-open={open ? "true" : undefined}
      ref={rootRef}
    >
      {label ? <span className={styles.label}>{label}</span> : null}
      {name ? <input name={name} type="hidden" value={value} /> : null}
      <button
        aria-controls={listId}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={styles.trigger}
        disabled={disabled || options.length === 0}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={onTriggerKeyDown}
        ref={triggerRef}
        type="button"
      >
        <span className={styles.value}>{selected?.label ?? "Select"}</span>
        <span aria-hidden="true" className={styles.chevron}>
          <svg fill="none" height="14" viewBox="0 0 14 14" width="14">
            <path
              d="M3.5 5.25 7 8.75l3.5-3.5"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.5"
            />
          </svg>
        </span>
      </button>

      {open && menuPosition !== null && typeof document !== "undefined"
        ? createPortal(
            <ul
              aria-label={label ?? "Options"}
              className={styles.menu}
              id={listId}
              ref={menuRef}
              role="listbox"
              style={menuStyle}
            >
              {options.map((option) => {
                const isSelected = option.value === value;
                return (
                  <li key={option.value} role="presentation">
                    <button
                      aria-selected={isSelected}
                      className={styles.option}
                      data-selected={isSelected ? "true" : undefined}
                      onClick={() => choose(option.value)}
                      role="option"
                      type="button"
                    >
                      <span
                        aria-hidden="true"
                        className={styles.dot}
                        data-selected={isSelected ? "true" : undefined}
                      />
                      {option.label}
                    </button>
                  </li>
                );
              })}
            </ul>,
            document.body,
          )
        : null}
    </div>
  );
}
