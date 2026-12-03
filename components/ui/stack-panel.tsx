"use client";

/**
 * Stack Panel — adapted from Kokonut UI (MIT).
 * https://kokonutui.com / @dorianbaffier
 */

import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import {
  AnimatePresence,
  animate,
  MotionConfig,
  motion,
  type PanInfo,
  useAnimate,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

import { cn } from "@/lib/utils";

import styles from "./stack-panel.module.css";

export type StackRow = Readonly<{
  id: string;
  label: string;
  detail?: string;
  to?: string;
  trailing?: ReactNode;
  onSelect?: () => void;
  selected?: boolean;
  checked?: boolean;
  tone?: "default" | "danger";
}>;

export type StackSection = Readonly<{
  title?: string;
  rows: readonly StackRow[];
  footer?: string;
}>;

export type StackPage = Readonly<{
  title: string;
  sections: readonly StackSection[];
}>;

export type StackPanelProps = Readonly<{
  pages: Record<string, StackPage>;
  root: string;
  className?: string;
}>;

const PUSH = { type: "spring", duration: 0.42, bounce: 0 } as const;
const HEIGHT = { type: "spring", duration: 0.38, bounce: 0 } as const;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const PARALLAX = 0.3;
const POP_DISTANCE = 0.35;
const POP_VELOCITY = 500;

type Origin = Readonly<{
  left: number;
  top: number;
  height: number;
  fontSize: number;
}>;

function Title({
  text,
  origin,
  direction,
  panel,
}: {
  text: string;
  origin: Origin | null;
  direction: 1 | -1;
  panel: HTMLElement | null;
}) {
  const [scope, run] = useAnimate<HTMLSpanElement>();
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const el = scope.current;
    if (!(el && panel)) return;
    if (!origin || reduced) {
      void run(
        el,
        { opacity: [0, 1], x: [direction * 24, 0] },
        { duration: reduced ? 0 : 0.28, ease: EASE_OUT },
      );
      return;
    }
    const box = panel.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    const fontSize = Number.parseFloat(getComputedStyle(el).fontSize);
    const scale = origin.fontSize / fontSize;
    const dx = origin.left - (own.left - box.left);
    const dy =
      origin.top + origin.height / 2 - (own.top - box.top + own.height / 2);
    el.style.transform = `translateX(${dx}px) translateY(${dy}px) scale(${scale})`;
    void run(
      el,
      { x: [dx, 0], y: [dy, 0], scale: [scale, 1], opacity: [1, 1] },
      PUSH,
    );
  }, [scope, run, origin, direction, panel, reduced]);

  return (
    <motion.span
      className={styles.title}
      exit={{
        opacity: 0,
        x: direction * -40,
        transition: { duration: 0.18, ease: EASE_OUT },
      }}
      ref={scope}
    >
      {text}
    </motion.span>
  );
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(styles.toggle, on && styles.toggleOn)}
    >
      <span className={styles.toggleThumb} />
    </span>
  );
}

function RowView({
  row,
  onOpen,
}: {
  row: StackRow;
  onOpen: (row: StackRow, label: HTMLElement) => void;
}) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const interactive = Boolean(row.to || row.onSelect);
  const content = (
    <>
      <span
        className={cn(
          styles.rowLabel,
          row.tone === "danger" && styles.rowLabelDanger,
        )}
        ref={labelRef}
      >
        {row.label}
      </span>
      {row.detail ? <span className={styles.rowDetail}>{row.detail}</span> : null}
      {row.trailing}
      {row.checked !== undefined ? <Toggle on={row.checked} /> : null}
      {row.selected !== undefined ? (
        <Check
          aria-hidden="true"
          className={cn(styles.check, !row.selected && styles.checkHidden)}
          size={16}
        />
      ) : null}
      {row.to ? (
        <ChevronRight aria-hidden="true" className={styles.chevron} size={16} />
      ) : null}
    </>
  );

  if (!interactive) {
    return <div className={cn(styles.row, styles.rowStatic)}>{content}</div>;
  }

  return (
    <button
      aria-checked={row.checked}
      aria-pressed={row.selected}
      className={styles.row}
      data-row={row.id}
      onClick={() => {
        if (labelRef.current) onOpen(row, labelRef.current);
      }}
      role={row.checked !== undefined ? "switch" : undefined}
      type="button"
    >
      {content}
    </button>
  );
}

function Page({
  page,
  onOpen,
  measureRef,
}: {
  page: StackPage;
  onOpen: (row: StackRow, label: HTMLElement) => void;
  measureRef?: (el: HTMLDivElement | null) => void;
}) {
  return (
    <div className={styles.page} ref={measureRef}>
      {page.sections.map((section, index) => (
        <section key={`${section.title ?? "section"}-${index}`}>
          {section.title ? (
            <h3 className={styles.sectionTitle}>{section.title}</h3>
          ) : null}
          <ul className={styles.sectionList}>
            {section.rows.map((row) => (
              <li key={row.id}>
                <RowView onOpen={onOpen} row={row} />
              </li>
            ))}
          </ul>
          {section.footer ? (
            <p className={styles.sectionFooter}>{section.footer}</p>
          ) : null}
        </section>
      ))}
    </div>
  );
}

export function StackPanel({ pages, root, className }: StackPanelProps) {
  const [stack, setStack] = useState<string[]>([root]);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [height, setHeight] = useState<number | "auto">("auto");
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const openers = useRef<string[]>([]);
  const x = useMotionValue(0);
  const [width, setWidth] = useState(320);
  const underX = useTransform(x, (v) => -PARALLAX * (width - v));
  const shade = useTransform(x, [0, width], [0.06, 0]);

  const top = stack.at(-1) ?? root;
  const under = stack.length > 1 ? stack.at(-2) : undefined;
  const parent = under ? pages[under] : undefined;

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const watch = new ResizeObserver(() => setWidth(body.clientWidth));
    watch.observe(body);
    return () => {
      watch.disconnect();
      observer.current?.disconnect();
    };
  }, []);

  const measure = (el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    observer.current = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.current.observe(el);
  };

  const push = (row: StackRow, label: HTMLElement) => {
    row.onSelect?.();
    if (!(row.to && pages[row.to]) || busy) return;
    const box = panelRef.current?.getBoundingClientRect();
    const rect = label.getBoundingClientRect();
    setOrigin(
      box
        ? {
            left: rect.left - box.left,
            top: rect.top - box.top,
            height: rect.height,
            fontSize: Number.parseFloat(getComputedStyle(label).fontSize),
          }
        : null,
    );
    setDirection(1);
    setBusy(true);
    x.set(width);
    const to = row.to;
    openers.current.push(row.id);
    flushSync(() => setStack((s) => [...s, to]));
    void animate(x, 0, PUSH).then(() => setBusy(false));
    backRef.current?.focus({ preventScroll: true });
  };

  const pop = () => {
    if (stack.length < 2 || busy) return;
    setOrigin(null);
    setDirection(-1);
    setBusy(true);
    const opener = openers.current.pop();
    const hadFocus = panelRef.current?.contains(document.activeElement);
    void animate(x, width, { ...PUSH, duration: 0.34 }).then(() => {
      flushSync(() => setStack((s) => s.slice(0, -1)));
      x.set(0);
      setBusy(false);
      if (hadFocus && opener) {
        const rows = bodyRef.current?.querySelectorAll<HTMLElement>(
          `[data-row="${CSS.escape(opener)}"]`,
        );
        const row = [...(rows ?? [])].find((el) => !el.closest("[inert]"));
        row?.focus({ preventScroll: true });
      }
    });
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (x.get() > width * POP_DISTANCE || info.velocity.x > POP_VELOCITY) {
      pop();
    } else {
      void animate(x, 0, PUSH);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && stack.length > 1) {
      event.preventDefault();
      pop();
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={cn(styles.panel, className)}
        onKeyDown={onKeyDown}
        ref={panelRef}
      >
        <div className={styles.header}>
          <AnimatePresence initial={false}>
            {parent ? (
              <motion.button
                animate={{ opacity: 1 }}
                className={styles.back}
                exit={{ opacity: 0 }}
                initial={{ opacity: 0 }}
                key="back"
                onClick={pop}
                ref={backRef}
                transition={{ duration: 0.18 }}
                type="button"
              >
                <ChevronLeft aria-hidden="true" size={16} />
                <span>{parent.title}</span>
              </motion.button>
            ) : null}
          </AnimatePresence>
          <AnimatePresence initial={false}>
            <Title
              direction={direction}
              key={`${top}-${stack.length}`}
              origin={origin}
              panel={panelRef.current}
              text={pages[top]?.title ?? ""}
            />
          </AnimatePresence>
        </div>

        <motion.div
          animate={{ height }}
          className={styles.body}
          ref={bodyRef}
          transition={HEIGHT}
        >
          {under && pages[under] ? (
            <motion.div
              aria-hidden="true"
              className={styles.page}
              inert
              key={`${under}-${stack.length - 1}`}
              style={{
                position: "absolute",
                insetInline: 0,
                top: 0,
                x: underX,
                pointerEvents: "none",
              }}
            >
              <Page onOpen={() => undefined} page={pages[under]} />
              <motion.div className={styles.shade} style={{ opacity: shade }} />
            </motion.div>
          ) : null}
          {pages[top] ? (
            <motion.div
              className={styles.page}
              drag={stack.length > 1 && !busy ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragDirectionLock
              dragElastic={{ left: 0, right: 1 }}
              dragMomentum={false}
              key={`${top}-${stack.length}`}
              onDragEnd={onDragEnd}
              style={{
                x,
                position: "relative",
                background: "var(--panel)",
                boxShadow:
                  stack.length > 1 ? "-8px 0 24px -12px rgb(0 0 0 / 0.18)" : "",
                padding: 0,
              }}
            >
              <Page measureRef={measure} onOpen={push} page={pages[top]} />
            </motion.div>
          ) : null}
        </motion.div>
      </div>
    </MotionConfig>
  );
}
