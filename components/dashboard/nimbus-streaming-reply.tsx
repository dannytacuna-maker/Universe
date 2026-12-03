"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  clampChat,
  createChatSpring,
  sanitizeAssistantChatText,
  splitChatWords,
  stepChatSpring,
  tuneChatSpring,
  type ChatSpring,
} from "@/lib/nimbus-chat-spring";

import styles from "./nimbus-assistant.module.css";

type WordSpring = {
  el: HTMLSpanElement | null;
  isWord: boolean;
  on: boolean;
  s: ChatSpring;
  text: string;
};

type NimbusStreamingReplyProps = Readonly<{
  isStreaming: boolean;
  text: string;
}>;

const PAD_X = 14;
const PAD_Y = 9;
const THINK_H = 40;
const WORD_STAGGER_S = 0.045;

function isWhitespaceToken(token: string) {
  return /^\s+$/u.test(token);
}

export function NimbusStreamingReply({
  isStreaming,
  text,
}: NimbusStreamingReplyProps) {
  const reduceMotion = useReducedMotion() === true;
  const displayText = useMemo(
    () => sanitizeAssistantChatText(text),
    [text],
  );
  const shellRef = useRef<HTMLDivElement | null>(null);
  const thinkRef = useRef<HTMLSpanElement | null>(null);
  const textRef = useRef<HTMLParagraphElement | null>(null);
  const wordsRef = useRef<WordSpring[]>([]);
  const releasedRef = useRef(0);
  const entranceRef = useRef(createChatSpring(0, 300, 22));
  const widthRef = useRef(createChatSpring(0, 260, 26));
  const heightRef = useRef(createChatSpring(THINK_H, 260, 26));
  const thinkOpacityRef = useRef(createChatSpring(1, 300, 30));
  const [live, setLive] = useState({
    height: THINK_H,
    thinkOpacity: 1,
    width: 96,
  });
  const [, setTick] = useState(0);
  const hasText = displayText.trim().length > 0;
  const showThinking = isStreaming && !hasText;
  const settleStatic = !isStreaming && hasText;

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const think = thinkRef.current;
    if (!shell || !think) return;

    tuneChatSpring(entranceRef.current, 300, 22, reduceMotion);
    tuneChatSpring(widthRef.current, 260, 26, reduceMotion);
    tuneChatSpring(heightRef.current, 260, 26, reduceMotion);
    tuneChatSpring(thinkOpacityRef.current, 300, 30, reduceMotion);

    const fullW = Math.max(
      (shell.parentElement?.clientWidth ?? 280) * 0.92,
      160,
    );
    const thinkW = think.offsetWidth + PAD_X * 2;

    if (settleStatic || reduceMotion) {
      entranceRef.current.x = 1;
      entranceRef.current.t = 1;
      widthRef.current.x = fullW;
      widthRef.current.t = fullW;
      thinkOpacityRef.current.x = 0;
      thinkOpacityRef.current.t = 0;
      const textNode = textRef.current;
      const height = textNode
        ? Math.max(textNode.scrollHeight + PAD_Y * 2, THINK_H)
        : THINK_H;
      heightRef.current.x = height;
      heightRef.current.t = height;
      setLive({ height, thinkOpacity: 0, width: fullW });
      return;
    }

    entranceRef.current.x = 0;
    entranceRef.current.t = 1;
    widthRef.current.x = thinkW;
    widthRef.current.t = thinkW;
    heightRef.current.x = THINK_H;
    heightRef.current.t = THINK_H;
    thinkOpacityRef.current.x = 1;
    thinkOpacityRef.current.t = 1;
    setLive({ height: THINK_H, thinkOpacity: 1, width: thinkW });
  }, [reduceMotion, settleStatic]);

  useEffect(() => {
    const tokens = splitChatWords(displayText);
    const next = tokens.map((token, index) => {
      const prev = wordsRef.current[index];
      const isWord = !isWhitespaceToken(token);
      if (prev && prev.isWord === isWord) {
        prev.text = token;
        return prev;
      }
      return {
        el: null,
        isWord,
        on: !isWord,
        s: createChatSpring(isWord ? 0 : 1, 340, 26),
        text: token,
      };
    });
    wordsRef.current = next;

    if (settleStatic || reduceMotion) {
      next.forEach((word) => {
        word.on = true;
        word.s.x = 1;
        word.s.t = 1;
      });
      releasedRef.current = next.length;
      setTick((value) => value + 1);
      return;
    }

    const already = releasedRef.current;
    const timers: number[] = [];
    let wordDelayIndex = 0;
    for (let index = already; index < next.length; index += 1) {
      const entry = next[index];
      if (!entry) continue;
      if (!entry.isWord) {
        entry.on = true;
        entry.s.x = 1;
        entry.s.t = 1;
        releasedRef.current = Math.max(releasedRef.current, index + 1);
        continue;
      }
      const delay = wordDelayIndex * WORD_STAGGER_S * 1000;
      wordDelayIndex += 1;
      const id = window.setTimeout(() => {
        const word = wordsRef.current[index];
        if (!word) return;
        word.on = true;
        word.s.t = 1;
        releasedRef.current = Math.max(releasedRef.current, index + 1);
        setTick((value) => value + 1);
      }, Math.max(0, delay));
      timers.push(id);
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [displayText, reduceMotion, settleStatic]);

  useEffect(() => {
    if (showThinking) {
      thinkOpacityRef.current.t = 1;
      const think = thinkRef.current;
      if (think) {
        widthRef.current.t = think.offsetWidth + PAD_X * 2;
      }
      heightRef.current.t = THINK_H;
      return;
    }

    if (!hasText) return;

    thinkOpacityRef.current.t = 0;
    const shell = shellRef.current;
    if (shell) {
      widthRef.current.t = Math.max(
        (shell.parentElement?.clientWidth ?? shell.clientWidth) * 0.92,
        160,
      );
    }
  }, [hasText, showThinking]);

  useEffect(() => {
    if (reduceMotion) {
      const shell = shellRef.current;
      if (shell) {
        shell.style.opacity = "1";
        shell.style.transform = "none";
      }
      wordsRef.current.forEach((word) => {
        if (!word.el) return;
        word.el.style.opacity = "1";
        word.el.style.transform = "none";
        word.el.style.filter = "none";
      });
      return;
    }

    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;

      stepChatSpring(entranceRef.current, dt);
      stepChatSpring(widthRef.current, dt);
      stepChatSpring(heightRef.current, dt);
      stepChatSpring(thinkOpacityRef.current, dt);
      wordsRef.current.forEach((word) => {
        if (!word.isWord) return;
        tuneChatSpring(word.s, 340, 26, false);
        stepChatSpring(word.s, dt);
      });

      const textNode = textRef.current;
      if (textNode && hasText) {
        heightRef.current.t = Math.max(
          textNode.scrollHeight + PAD_Y * 2,
          THINK_H,
        );
      }

      const shell = shellRef.current;
      if (shell) {
        const enter = clampChat(entranceRef.current.x, 0, 1);
        shell.style.opacity = enter.toFixed(3);
        shell.style.transform = `translateY(${((1 - enter) * 14).toFixed(2)}px)`;
      }

      wordsRef.current.forEach((word) => {
        if (!word.el || !word.isWord || !word.on) return;
        const value = clampChat(word.s.x, 0, 1.2);
        word.el.style.opacity = clampChat(value, 0, 1).toFixed(3);
        word.el.style.transform = `translateY(${((1 - word.s.x) * 6).toFixed(2)}px)`;
        word.el.style.filter =
          value < 0.98
            ? `blur(${((1 - clampChat(value, 0, 1)) * 3).toFixed(2)}px)`
            : "none";
      });

      setLive({
        height: Math.max(heightRef.current.x, THINK_H),
        thinkOpacity: clampChat(thinkOpacityRef.current.x, 0, 1),
        width: Math.max(widthRef.current.x, 72),
      });

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [hasText, reduceMotion]);

  const words = splitChatWords(displayText);
  const sized = !(reduceMotion && settleStatic);

  return (
    <div
      className={styles.streamBubble}
      data-static={settleStatic ? "true" : undefined}
      ref={shellRef}
      style={
        sized
          ? {
              height: `${live.height}px`,
              width: `${live.width}px`,
            }
          : undefined
      }
    >
      <span
        aria-hidden={!showThinking}
        className={styles.streamThink}
        ref={thinkRef}
        style={{ opacity: live.thinkOpacity }}
      >
        Thinking
      </span>
      <p
        aria-live="polite"
        className={styles.streamText}
        ref={textRef}
        style={{
          opacity: hasText ? 1 : 0,
          width: sized
            ? `calc(${Math.max(live.width, 120)}px - ${PAD_X * 2}px)`
            : undefined,
        }}
      >
        {words.map((token, index) => {
          if (isWhitespaceToken(token)) {
            return (
              <span className={styles.streamSpace} key={index}>
                {token}
              </span>
            );
          }
          return (
            <span
              className={styles.streamWord}
              key={index}
              ref={(node) => {
                const entry = wordsRef.current[index];
                if (entry) entry.el = node;
              }}
            >
              {token}
            </span>
          );
        })}
      </p>
    </div>
  );
}

type NimbusUserBubbleProps = Readonly<{
  imageUrls?: readonly string[];
  text: string;
}>;

export function NimbusUserBubble({
  imageUrls = [],
  text,
}: NimbusUserBubbleProps) {
  const reduceMotion = useReducedMotion() === true;
  const ref = useRef<HTMLDivElement | null>(null);
  const springRef = useRef(createChatSpring(0, 300, 22));
  const hasText = text.trim().length > 0;

  useEffect(() => {
    if (reduceMotion) {
      const node = ref.current;
      if (node) {
        node.style.opacity = "1";
        node.style.transform = "none";
      }
      return;
    }

    const spring = springRef.current;
    spring.x = 0;
    spring.v = 0;
    spring.t = 1;
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      stepChatSpring(spring, dt);
      const node = ref.current;
      if (node) {
        const value = clampChat(spring.x, 0, 1);
        node.style.opacity = value.toFixed(3);
        node.style.transform = `translateY(${((1 - value) * 14).toFixed(2)}px) scale(${(0.92 + 0.08 * value).toFixed(4)})`;
      }
      if (Math.abs(spring.x - spring.t) > 0.001 || Math.abs(spring.v) > 0.01) {
        frame = requestAnimationFrame(tick);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduceMotion, text, imageUrls.length]);

  return (
    <div className={`${styles.bubbleText} ${styles.userBubble}`} ref={ref}>
      {imageUrls.length > 0 ? (
        <div className={styles.userImages}>
          {imageUrls.map((url) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt="Attached schedule"
              className={styles.userImage}
              key={url.slice(0, 48)}
              src={url}
            />
          ))}
        </div>
      ) : null}
      {hasText ? <p className={styles.userText}>{text}</p> : null}
    </div>
  );
}
