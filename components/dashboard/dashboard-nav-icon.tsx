"use client";

import type { ComponentType, HTMLAttributes } from "react";

import { BicepsFlexedIcon } from "@/components/icons/biceps-flexed";
import { BookTextIcon } from "@/components/icons/book-text";
import { BriefcaseIcon } from "@/components/icons/briefcase";
import { CalendarDaysIcon } from "@/components/icons/calendar-days";
import { Columns3Icon } from "@/components/icons/columns-3";
import { FileTextIcon } from "@/components/icons/file-text";
import { GraduationCapIcon } from "@/components/icons/graduation-cap";
import { HandFistIcon } from "@/components/icons/hand-fist";
import { HomeIcon } from "@/components/icons/home";
import { InboxIcon } from "@/components/icons/inbox";
import { SettingsIcon } from "@/components/icons/settings";
import { UsersIcon } from "@/components/icons/users";
import type { DashboardSectionId } from "@/lib/dashboard-sections";

type AnimatedIconProps = HTMLAttributes<HTMLDivElement> & { size?: number };

const sectionIcons = {
  accounts: UsersIcon,
  french: HomeIcon,
  home: HomeIcon,
  inbox: InboxIcon,
  internships: BriefcaseIcon,
  "peak-shorts": Columns3Icon,
  "jiu-jitsu": HandFistIcon,
  notes: FileTextIcon,
  observatory: HomeIcon,
  projects: Columns3Icon,
  reading: BookTextIcon,
  schedule: CalendarDaysIcon,
  settings: SettingsIcon,
  "strength-physique": BicepsFlexedIcon,
  university: GraduationCapIcon,
  work: BriefcaseIcon,
} as const satisfies Record<DashboardSectionId, ComponentType<AnimatedIconProps>>;

type DashboardNavIconProps = Readonly<{
  active?: boolean;
  section: DashboardSectionId;
  size?: number;
}>;

export function DashboardNavIcon({
  section,
  size = 16,
}: DashboardNavIconProps) {
  const Icon = sectionIcons[section];

  return <Icon aria-hidden="true" className="mc-animated-icon" size={size} />;
}
