"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";

import { nestedPopoverVariants } from "@/lib/design/motion";

import styles from "./nimbus-date-popover.module.css";

type NimbusDatePopoverProps = Readonly<{
  label?: string;
  max?: string;
  min?: string;
  onChange: (dateKey: string) => void;
  placeholder?: string;
  value: string;
}>;

type MenuPosition = Readonly<{
  left: number;
  top: number;
  width: number;
}>;

function parseDateKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    Number.isNaN(year) ||
    Number.isNaN(month) ||
    Number.isNaN(day)
  ) {
    return new Date();
  }
  return new Date(year, month - 1, day);
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDisplay(dateKey: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function measurePopover(trigger: HTMLElement): MenuPosition {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(288, Math.max(rect.width, 260));
  const gutter = 10;
  let left = rect.left;
  if (left + width > window.innerWidth - gutter) {
    left = Math.max(gutter, window.innerWidth - width - gutter);
  }
  const estimatedHeight = 320;
  const spaceBelow = window.innerHeight - rect.bottom - gutter;
  const openUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
  const top = openUp
    ? Math.max(gutter, rect.top - estimatedHeight - 8)
    : rect.bottom + 8;
  return { left, top, width };
}

export function NimbusDatePopover({
  label = "Date",
  max,
  min,
  onChange,
  placeholder = "Select date",
  value,
}: NimbusDatePopoverProps) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion() === true;
  const selected = parseDateKey(value);
  const todayKey = toDateKey(new Date());
  const [viewMonth, setViewMonth] = useState(
    () => new Date(selected.getFullYear(), selected.getMonth(), 1),
  );
  const display = formatDisplay(value);

  // Sync calendar view only when the selected value string changes — never on
  // every render (Date object identity would reset month navigation).
  useEffect(() => {
    const next = parseDateKey(value);
    setViewMonth(new Date(next.getFullYear(), next.getMonth(), 1));
  }, [value]);

  useLayoutEffect(() => {
    if (!open || triggerRef.current === null) {
      setMenuPosition(null);
      return;
    }
    const update = () => {
      if (triggerRef.current === null) return;
      setMenuPosition(measurePopover(triggerRef.current));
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
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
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

  const days = useMemo(() => {
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    const startOffset = (first.getDay() + 6) % 7;
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - startOffset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + index);
      return date;
    });
  }, [viewMonth]);

  const monthLabel = new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
  }).format(viewMonth);

  const shiftMonth = (delta: number) => {
    setViewMonth(
      (current) =>
        new Date(current.getFullYear(), current.getMonth() + delta, 1),
    );
  };

  const popoverStyle: CSSProperties | undefined =
    menuPosition === null
      ? undefined
      : {
          left: menuPosition.left,
          top: menuPosition.top,
          width: menuPosition.width,
        };

  return (
    <div className={styles.root} ref={rootRef}>
      {label ? <span className={styles.label}>{label}</span> : null}
      <button
        aria-expanded={open}
        className={styles.trigger}
        data-empty={display === null}
        onClick={() => setOpen((current) => !current)}
        ref={triggerRef}
        type="button"
      >
        <span>{display ?? placeholder}</span>
        <span aria-hidden="true" className={styles.calendarIcon}>
          <svg fill="none" height="16" viewBox="0 0 16 16" width="16">
            <rect
              height="11"
              rx="2"
              stroke="currentColor"
              strokeWidth="1.4"
              width="12"
              x="2"
              y="3"
            />
            <path
              d="M5 1.5v3M11 1.5v3M2 6.5h12"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.4"
            />
          </svg>
        </span>
      </button>
      {typeof document === "undefined"
        ? null
        : createPortal(
            <AnimatePresence>
              {open && menuPosition !== null ? (
                <motion.div
                  aria-label="Select date"
                  className={styles.popover}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  key="mission-date-popover"
                  onPointerDown={(event) => event.stopPropagation()}
                  ref={popoverRef}
                  role="dialog"
                  style={popoverStyle}
                  variants={
                    shouldReduceMotion
                      ? {
                          initial: { opacity: 0 },
                          animate: { opacity: 1 },
                          exit: { opacity: 0 },
                        }
                      : nestedPopoverVariants
                  }
                >
                  <div className={styles.monthRow}>
                    <button
                      aria-label="Previous month"
                      className={styles.monthNav}
                      onClick={() => shiftMonth(-1)}
                      type="button"
                    >
                      ←
                    </button>
                    <strong>{monthLabel}</strong>
                    <button
                      aria-label="Next month"
                      className={styles.monthNav}
                      onClick={() => shiftMonth(1)}
                      type="button"
                    >
                      →
                    </button>
                  </div>
                  <div className={styles.weekdays}>
                    {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((day) => (
                      <span key={day}>{day}</span>
                    ))}
                  </div>
                  <div className={styles.grid}>
                    {days.map((date) => {
                      const key = toDateKey(date);
                      const inMonth =
                        date.getMonth() === viewMonth.getMonth();
                      const isSelected = key === value;
                      const isToday = key === todayKey;
                      const disabled =
                        (min !== undefined && key < min) ||
                        (max !== undefined && key > max);
                      return (
                        <button
                          className={styles.day}
                          data-outside={!inMonth}
                          data-selected={isSelected}
                          data-today={isToday && !isSelected}
                          disabled={disabled}
                          key={key}
                          onClick={() => {
                            onChange(key);
                            setOpen(false);
                            triggerRef.current?.focus();
                          }}
                          type="button"
                        >
                          {date.getDate()}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )}
    </div>
  );
}
