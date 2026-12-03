"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { useNimbusProfile } from "@/components/dashboard/use-nimbus-profile";
import { SidebarTooltip } from "@/components/ui/sidebar-tooltip";
import {
  reducedToastVariants,
  toastVariants,
} from "@/lib/design/motion";

import styles from "./authenticated-account-control.module.css";

type AuthenticatedAccountControlProps = Readonly<{
  collapsed?: boolean;
  /** Where the popover opens relative to the trigger. */
  dock?: "bottom" | "top";
  ownerEmail: string;
  placement?: "header" | "sidebar";
  role?: "admin" | "member";
  username?: string;
}>;

type PanelCoords = Readonly<{
  top: number;
  left: number;
  width: number;
}>;

export function AuthenticatedAccountControl({
  collapsed = false,
  dock = "bottom",
  ownerEmail,
  placement = "header",
  role: _role = "member",
  username,
}: AuthenticatedAccountControlProps) {
  const { profile, updateProfile } = useNimbusProfile();
  const [isOpen, setIsOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile.displayName);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [coords, setCoords] = useState<PanelCoords | null>(null);
  const [mounted, setMounted] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const shouldReduceMotion = useReducedMotion() === true;
  const panelVariants = shouldReduceMotion
    ? reducedToastVariants
    : toastVariants;
  const brandIconSrc = "/brand/nimbus/icon/nimbus-appicon-close-1024.png";
  const usePortal = placement === "sidebar";

  useEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    if (!isOpen || !usePortal) {
      setCoords(null);
      return;
    }

    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(280, Math.max(rect.width, 220));
      const left = Math.min(
        Math.max(8, collapsed ? rect.right + 10 : rect.left),
        window.innerWidth - width - 8,
      );
      const top =
        dock === "top"
          ? Math.min(rect.bottom + 8, window.innerHeight - 12)
          : Math.max(8, rect.top - 8);
      setCoords({ top, left, width });
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [collapsed, dock, isOpen, usePortal]);

  useEffect(() => {
    if (!isOpen) {
      setIsEditing(false);
      setDraftName(profile.displayName);
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (rootRef.current?.contains(event.target)) return;
      if (panelRef.current?.contains(event.target)) return;
      setIsOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, profile.displayName]);

  useEffect(() => {
    if (!isEditing) return;
    const frame = window.requestAnimationFrame(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isEditing]);

  const saveName = () => {
    updateProfile({ displayName: draftName });
    setIsEditing(false);
  };

  const signOut = async () => {
    setIsSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.assign("/");
    }
  };

  const panel = (
    <motion.div
      aria-label="Digital profile"
      className={
        usePortal ? `${styles.panel} ${styles.panelPortaled}` : styles.panel
      }
      id={panelId}
      initial="initial"
      animate="animate"
      exit="exit"
      ref={panelRef}
      role="dialog"
      style={
        usePortal && coords
          ? {
              top: coords.top,
              left: coords.left,
              width: coords.width,
              bottom: "auto",
              right: "auto",
            }
          : undefined
      }
      variants={panelVariants}
    >
      <div className={styles.profileCard}>
        <span aria-hidden="true" className={styles.panelAvatar}>
          <img alt="" className={styles.avatarImage} src={brandIconSrc} />
        </span>
              <div className={styles.profileCopy}>
                {isEditing ? (
                  <input
                    aria-label="Display name"
                    className={styles.nameInput}
                    maxLength={80}
                    onChange={(event) => setDraftName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        saveName();
                      }
                    }}
                    ref={nameInputRef}
                    value={draftName}
                  />
                ) : (
                  <strong>{profile.displayName}</strong>
                )}
                {username ? (
                  <span className={styles.profileUsername}>@{username}</span>
                ) : null}
                <span>{ownerEmail}</span>
              </div>
      </div>

      <div className={styles.menu}>
        {isEditing ? (
          <>
            <button
              className={styles.menuItem}
              onClick={saveName}
              type="button"
            >
              Save name
            </button>
            <button
              className={styles.menuItem}
              onClick={() => {
                setDraftName(profile.displayName);
                setIsEditing(false);
              }}
              type="button"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            className={styles.menuItem}
            onClick={() => setIsEditing(true)}
            type="button"
          >
            Edit profile
          </button>
        )}
        <button
          className={`${styles.menuItem} ${styles.signOutItem}`}
          disabled={isSigningOut}
          onClick={() => {
            void signOut();
          }}
          type="button"
        >
          {isSigningOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </motion.div>
  );

  return (
    <div
      className={`${styles.accountControl} account-dock-control`}
      data-collapsed={collapsed}
      data-dock={dock}
      data-placement={placement}
      ref={rootRef}
    >
      <SidebarTooltip
        enabled={collapsed && !isOpen}
        label={profile.displayName}
        sideOffset={10}
      >
        <button
          aria-controls={panelId}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-label={`Account menu for ${profile.displayName}`}
          className={styles.trigger}
          onClick={() => setIsOpen((current) => !current)}
          ref={triggerRef}
          type="button"
        >
          <span aria-hidden="true" className={styles.avatar}>
            <img alt="" className={styles.avatarImage} src={brandIconSrc} />
          </span>
          <span className={styles.triggerText}>
            <strong>{profile.displayName}</strong>
            <small>{ownerEmail}</small>
          </span>
        </button>
      </SidebarTooltip>

      {usePortal
        ? mounted
          ? createPortal(
              <AnimatePresence>
                {isOpen && coords ? panel : null}
              </AnimatePresence>,
              document.body,
            )
          : null
        : (
            <AnimatePresence>{isOpen ? panel : null}</AnimatePresence>
          )}
    </div>
  );
}
