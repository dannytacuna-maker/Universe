"use client";

import { ListTodoIcon } from "@/components/icons/list-todo";
import { SparklesIcon } from "@/components/icons/sparkles";
import {
  SidebarTooltip,
  SidebarTooltipGroup,
} from "@/components/ui/sidebar-tooltip";
import type { NimbusRailMode } from "@/lib/nimbus-assistant";

import controlStyles from "./dashboard-shell-controls.module.css";
import styles from "./nimbus-rail-dock.module.css";

type NimbusRailDockProps = Readonly<{
  /** Focus is for everyone; Nimbus assistant only when enabled. */
  mode: NimbusRailMode;
  nimbusEnabled?: boolean;
  onSelect: (mode: Exclude<NimbusRailMode, "closed">) => void;
}>;

export function NimbusRailDock({
  mode,
  nimbusEnabled = false,
  onSelect,
}: NimbusRailDockProps) {
  return (
    <SidebarTooltipGroup>
      <div aria-label="Rail panels" className={styles.dock} role="toolbar">
        <SidebarTooltip
          enabled
          inline
          label="Focus"
          side="bottom"
          sideOffset={8}
        >
          <button
            aria-label="Focus"
            aria-pressed={mode === "focus"}
            className={`mc-press ${controlStyles.iconButton}`}
            data-active={mode === "focus" ? "true" : undefined}
            onClick={() => onSelect("focus")}
            type="button"
          >
            <ListTodoIcon
              aria-hidden="true"
              className="mc-animated-icon"
              size={16}
            />
          </button>
        </SidebarTooltip>
        {nimbusEnabled ? (
          <SidebarTooltip
            enabled
            inline
            label="Nimbus"
            side="bottom"
            sideOffset={8}
          >
            <button
              aria-label="Nimbus"
              aria-pressed={mode === "nimbus"}
              className={`mc-press ${controlStyles.iconButton}`}
              data-active={mode === "nimbus" ? "true" : undefined}
              onClick={() => onSelect("nimbus")}
              type="button"
            >
              <SparklesIcon
                aria-hidden="true"
                className="mc-animated-icon"
                size={16}
              />
            </button>
          </SidebarTooltip>
        ) : null}
      </div>
    </SidebarTooltipGroup>
  );
}
