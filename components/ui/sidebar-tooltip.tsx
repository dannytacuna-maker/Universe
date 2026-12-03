"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import styles from "./sidebar-tooltip.module.css";

/** StatSnap / Base UI: first tip waits; neighbours open instantly. */
const FIRST_OPEN_DELAY_MS = 400;
const SKIP_DELAY_WINDOW_MS = 300;

type TipPoint = Readonly<{
  left: number;
  top: number;
}>;

type TipMode = "delayed" | "instant";

type GroupApi = Readonly<{
  notifyClosed: () => void;
  notifyOpened: () => void;
  shouldOpenInstantly: () => boolean;
}>;

const TooltipGroupContext = createContext<GroupApi | null>(null);

export function SidebarTooltipGroup({ children }: Readonly<{ children: ReactNode }>) {
  const openCountRef = useRef(0);
  const skipUntilRef = useRef(0);

  const api = useRef<GroupApi>({
    shouldOpenInstantly: () =>
      openCountRef.current > 0 || performance.now() < skipUntilRef.current,
    notifyOpened: () => {
      openCountRef.current += 1;
    },
    notifyClosed: () => {
      openCountRef.current = Math.max(0, openCountRef.current - 1);
      if (openCountRef.current === 0) {
        skipUntilRef.current = performance.now() + SKIP_DELAY_WINDOW_MS;
      }
    },
  }).current;

  return (
    <TooltipGroupContext.Provider value={api}>
      {children}
    </TooltipGroupContext.Provider>
  );
}

type TooltipSide = "right" | "left" | "bottom";

type SidebarTooltipProps = Readonly<{
  children: ReactNode;
  enabled?: boolean;
  /** Shrink wrap to the trigger (header icon docks). */
  inline?: boolean;
  kbd?: ReactNode;
  label: string;
  /** Default right (sidebar). Header docks should use bottom or left. */
  side?: TooltipSide;
  sideOffset?: number;
}>;

export function SidebarTooltip({
  children,
  enabled = true,
  inline = false,
  kbd,
  label,
  side = "right",
  sideOffset = 10,
}: SidebarTooltipProps) {
  const tipId = useId();
  const group = useContext(TooltipGroupContext);
  const rootRef = useRef<HTMLSpanElement>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const countedOpenRef = useRef(false);
  const [point, setPoint] = useState<TipPoint | null>(null);
  const [mode, setMode] = useState<TipMode>("delayed");
  const [visible, setVisible] = useState(false);

  const clearOpenTimer = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  };

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const measure = useCallback((): TipPoint | null => {
    const root = rootRef.current;
    if (!root) return null;
    const target = (root.firstElementChild as HTMLElement | null) ?? root;
    const rect = target.getBoundingClientRect();
    if (side === "bottom") {
      return {
        left: rect.left + rect.width / 2,
        top: rect.bottom + sideOffset,
      };
    }
    if (side === "left") {
      return {
        left: rect.left - sideOffset,
        top: rect.top + rect.height / 2,
      };
    }
    return {
      left: rect.right + sideOffset,
      top: rect.top + rect.height / 2,
    };
  }, [side, sideOffset]);

  const markOpened = useCallback(() => {
    if (countedOpenRef.current) return;
    countedOpenRef.current = true;
    group?.notifyOpened();
  }, [group]);

  const markClosed = useCallback(() => {
    if (!countedOpenRef.current) return;
    countedOpenRef.current = false;
    group?.notifyClosed();
  }, [group]);

  const hide = useCallback(() => {
    clearOpenTimer();
    clearCloseTimer();
    setVisible(false);
    // Keep node mounted briefly so exit motion can play.
    closeTimerRef.current = window.setTimeout(() => {
      setPoint(null);
      markClosed();
      closeTimerRef.current = null;
    }, 80);
  }, [markClosed]);

  const show = useCallback(() => {
    clearCloseTimer();
    const nextPoint = measure();
    if (nextPoint === null) return;

    const instant = group?.shouldOpenInstantly() === true;
    setMode(instant ? "instant" : "delayed");
    setPoint(nextPoint);

    if (instant) {
      clearOpenTimer();
      setVisible(true);
      markOpened();
      return;
    }

    clearOpenTimer();
    openTimerRef.current = window.setTimeout(() => {
      setVisible(true);
      markOpened();
      openTimerRef.current = null;
    }, FIRST_OPEN_DELAY_MS);
  }, [group, markOpened, measure]);

  useEffect(() => {
    return () => {
      clearOpenTimer();
      clearCloseTimer();
      markClosed();
    };
  }, [markClosed]);

  if (!enabled) return children;

  return (
    <>
      <span
        aria-describedby={visible ? tipId : undefined}
        className={styles.wrap}
        data-inline={inline ? "true" : undefined}
        onBlur={hide}
        onFocus={show}
        onMouseEnter={show}
        onMouseLeave={hide}
        ref={rootRef}
      >
        {children}
      </span>
      {point !== null && typeof document !== "undefined"
        ? createPortal(
            <span
              className={styles.tip}
              data-instant={mode === "instant" ? "true" : undefined}
              data-side={side}
              data-visible={visible ? "true" : "false"}
              id={tipId}
              role="tooltip"
              style={{ left: point.left, top: point.top }}
            >
              {label}
              {kbd ? <kbd className={styles.kbd}>{kbd}</kbd> : null}
            </span>,
            document.body,
          )
        : null}
    </>
  );
}
