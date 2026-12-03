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

import styles from "./nimbus-time-popover.module.css";
import { timeColumns, WheelPicker } from "./wheel-picker";

type NimbusTimePopoverProps = Readonly<{
  label?: string;
  onChange: (time: string) => void;
  placeholder?: string;
  stepMinutes?: 5 | 10 | 15;
  value: string;
}>;

type MenuPosition = Readonly<{
  left: number;
  top: number;
  width: number;
}>;

function parseTime(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (match === null) return { hour: 10, minute: 0 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return {
    hour: Number.isFinite(hour) ? hour : 10,
    minute: Number.isFinite(minute) ? minute : 0,
  };
}

function formatTime(hour: number, minute: number) {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function formatDisplay(value: string) {
  if (!/^\d{1,2}:\d{2}$/.test(value.trim())) return null;
  const { hour, minute } = parseTime(value);
  return formatTime(hour, minute);
}

function nearestStep(minute: number, step: number) {
  return Math.round(minute / step) * step;
}

function measurePopover(trigger: HTMLElement): MenuPosition {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(240, Math.max(rect.width, 200));
  const gutter = 10;
  let left = rect.left;
  if (left + width > window.innerWidth - gutter) {
    left = Math.max(gutter, window.innerWidth - width - gutter);
  }
  const estimatedHeight = 260;
  const spaceBelow = window.innerHeight - rect.bottom - gutter;
  const openUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
  const top = openUp
    ? Math.max(gutter, rect.top - estimatedHeight - 8)
    : rect.bottom + 8;
  return { left, top, width };
}

export function NimbusTimePopover({
  label = "Time",
  onChange,
  placeholder = "Select time",
  stepMinutes = 5,
  value,
}: NimbusTimePopoverProps) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion() === true;
  const parsed = parseTime(value);
  const display = formatDisplay(value);
  const columns = useMemo(() => timeColumns(stepMinutes), [stepMinutes]);
  const wheelValue = useMemo(() => {
    const minute = nearestStep(parsed.minute, stepMinutes) % 60;
    return {
      hour: String(parsed.hour),
      minute: String(minute),
    };
  }, [parsed.hour, parsed.minute, stepMinutes]);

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
        <span aria-hidden="true" className={styles.clockIcon}>
          <svg fill="none" height="16" viewBox="0 0 16 16" width="16">
            <circle
              cx="8"
              cy="8"
              r="5.5"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <path
              d="M8 5v3.2L10.2 10"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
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
                  aria-label="Select time"
                  className={styles.popover}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  key="mission-time-popover"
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
                  <WheelPicker
                    columns={columns}
                    label={label}
                    onValueChange={(next) => {
                      const hour = Number(next.hour ?? parsed.hour);
                      const minute = Number(next.minute ?? parsed.minute);
                      onChange(formatTime(hour, minute));
                    }}
                    value={wheelValue}
                  />
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )}
    </div>
  );
}
