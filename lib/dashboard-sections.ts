export const dashboardSectionIds = [
  "home",
  "schedule",
  "notes",
  "projects",
  "internships",
  "work",
  "university",
  "french",
  "jiu-jitsu",
  "strength-physique",
  "reading",
  "observatory",
  "accounts",
  "inbox",
  "peak-shorts",
  "settings",
] as const;

export type DashboardSectionId = (typeof dashboardSectionIds)[number];

export type StrengthSubview = "training" | "archive" | "playlist";

export type DashboardNavigation = Readonly<{
  section: DashboardSectionId;
  strengthSubview: StrengthSubview;
}>;

export const defaultDashboardNavigation: DashboardNavigation = {
  section: "home",
  strengthSubview: "training",
};

export type DashboardNavItem = Readonly<{
  id: DashboardSectionId;
  label: string;
}>;

export type DashboardNavGroup = Readonly<{
  id: string;
  label: string;
  items: readonly DashboardNavItem[];
}>;

export const dashboardNavGroups = [
  {
    id: "career",
    label: "Career",
    items: [
      { id: "projects", label: "Projects" },
      { id: "internships", label: "Internships" },
      { id: "work", label: "Work" },
      { id: "university", label: "University" },
    ],
  },
  {
    id: "training",
    label: "Training",
    items: [
      { id: "jiu-jitsu", label: "Jiu-Jitsu" },
      { id: "strength-physique", label: "Gym" },
    ],
  },
  {
    id: "focus",
    label: "Focus",
    items: [{ id: "reading", label: "Reading" }],
  },
] as const satisfies readonly DashboardNavGroup[];

export const dashboardTopLevelItems = [
  { id: "home", label: "Home" },
  { id: "schedule", label: "Calendar" },
  { id: "notes", label: "Notes" },
] as const satisfies readonly DashboardNavItem[];

export const dashboardAdminItems = [
  { id: "accounts", label: "Accounts" },
  { id: "inbox", label: "Inbox" },
  { id: "peak-shorts", label: "YouTube Channel" },
] as const satisfies readonly DashboardNavItem[];

const sectionParameter = "section";
const destinationParameter = "destination";

function isDashboardSectionId(value: string): value is DashboardSectionId {
  return (dashboardSectionIds as readonly string[]).includes(value);
}

function parseSectionPath(path: string): DashboardNavigation | null {
  const [sectionId, subview, ...rest] = path.split("/").filter(Boolean);
  if (sectionId === undefined || rest.length > 0) return null;
  if (!isDashboardSectionId(sectionId)) return null;

  if (sectionId === "jiu-jitsu") {
    // Legacy /review and /log paths collapse to the single training log.
    if (
      subview === undefined ||
      subview === "log" ||
      subview === "review"
    ) {
      return { ...defaultDashboardNavigation, section: "jiu-jitsu" };
    }
    return null;
  }

  if (sectionId === "strength-physique") {
    if (subview === undefined || subview === "training") {
      return { ...defaultDashboardNavigation, section: "strength-physique" };
    }
    if (subview === "archive" || subview === "playlist") {
      return {
        ...defaultDashboardNavigation,
        section: "strength-physique",
        strengthSubview: subview,
      };
    }
    return null;
  }

  if (subview !== undefined) return null;
  return { ...defaultDashboardNavigation, section: sectionId };
}

function migrateLegacyDestination(destination: string): DashboardNavigation {
  if (destination === "observatory") {
    return defaultDashboardNavigation;
  }

  if (destination === "work" || destination.startsWith("work/")) {
    return { ...defaultDashboardNavigation, section: "work" };
  }

  if (destination === "university" || destination.startsWith("university/")) {
    return { ...defaultDashboardNavigation, section: "university" };
  }

  if (destination === "forge/websites" || destination.startsWith("forge/")) {
    return defaultDashboardNavigation;
  }

  if (
    destination.includes("celestial-library") ||
    destination === "personal-growth/reading" ||
    destination.startsWith("personal-growth/reading/")
  ) {
    return { ...defaultDashboardNavigation, section: "reading" };
  }

  if (
    destination.includes("hyperbolic-time-chamber") ||
    destination.includes("jiu-jitsu") ||
    destination === "personal-growth/jiu-jitsu" ||
    destination.endsWith("/review")
  ) {
    return { ...defaultDashboardNavigation, section: "jiu-jitsu" };
  }

  if (
    destination.includes("training-archive") ||
    destination.endsWith("/archive")
  ) {
    return {
      ...defaultDashboardNavigation,
      section: "strength-physique",
      strengthSubview: "archive",
    };
  }

  if (
    destination.includes("gym-playlist") ||
    destination.endsWith("/playlist")
  ) {
    return {
      ...defaultDashboardNavigation,
      section: "strength-physique",
      strengthSubview: "playlist",
    };
  }

  if (
    destination.includes("beerus") ||
    destination.includes("strength-physique")
  ) {
    return { ...defaultDashboardNavigation, section: "strength-physique" };
  }

  if (destination.includes("french") || destination.includes("lumiere")) {
    return defaultDashboardNavigation;
  }

  if (destination === "personal-growth") {
    return defaultDashboardNavigation;
  }

  return defaultDashboardNavigation;
}

export function readDashboardNavigation(search: string): DashboardNavigation {
  const parameters = new URLSearchParams(search);
  const section = parameters.get(sectionParameter);
  if (section !== null) {
    return parseSectionPath(section) ?? defaultDashboardNavigation;
  }

  const destination = parameters.get(destinationParameter);
  if (destination !== null) {
    return migrateLegacyDestination(destination);
  }

  return defaultDashboardNavigation;
}

export function createDashboardNavigationPath(
  navigation: DashboardNavigation,
): string {
  if (navigation.section === "strength-physique") {
    if (navigation.strengthSubview === "archive") {
      return "strength-physique/archive";
    }
    if (navigation.strengthSubview === "playlist") {
      return "strength-physique/playlist";
    }
    return "strength-physique";
  }

  return navigation.section;
}

export function createDashboardNavigationUrl(
  currentHref: string,
  navigation: DashboardNavigation,
) {
  const url = new URL(currentHref);
  url.searchParams.delete(destinationParameter);

  if (navigation.section === "home") {
    url.searchParams.delete(sectionParameter);
  } else {
    url.searchParams.set(
      sectionParameter,
      createDashboardNavigationPath(navigation),
    );
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

export function sectionTitle(section: DashboardSectionId): string {
  switch (section) {
    case "home":
      return "Home";
    case "schedule":
      return "Calendar";
    case "notes":
      return "Notes";
    case "projects":
      return "Projects";
    case "internships":
      return "Internships";
    case "work":
      return "Work";
    case "university":
      return "University";
    case "french":
      return "Language";
    case "jiu-jitsu":
      return "Jiu-Jitsu";
    case "strength-physique":
      return "Gym";
    case "reading":
      return "Reading";
    case "observatory":
      return "Observatory";
    case "accounts":
      return "Accounts";
    case "inbox":
      return "Inbox";
    case "peak-shorts":
      return "YouTube Channel";
    case "settings":
      return "Settings";
    default: {
      const exhaustive: never = section;
      return exhaustive;
    }
  }
}

export function sectionDescription(section: DashboardSectionId): string {
  switch (section) {
    case "home":
      return "Today’s calendar, next class, and how training is tracking.";
    case "schedule":
      return "Classes, sessions, and one-offs across the week.";
    case "notes":
      return "Quick captures — reminders, ideas, and loose threads.";
    case "projects":
      return "Kanban board — to do, in progress, in review, and done.";
    case "internships":
      return "Track roles you’re watching — saved through offer.";
    case "work":
      return "Deliverables, presentations, and career deadlines.";
    case "university":
      return "Courses, exams, and what each class needs next.";
    case "french":
      return "Language practice — open Duolingo and keep the streak.";
    case "jiu-jitsu":
      return "Mat days, sparring rounds, and techniques you’ve drilled.";
    case "strength-physique":
      return "Lifts, weekly plan, archive, and gym playlist.";
    case "reading":
      return "Books in progress, sessions, and shelves.";
    case "observatory":
      return "Daily briefing and trusted explainers.";
    case "accounts":
      return "Create and manage Nimbus accounts.";
    case "inbox":
      return "Messages, suggestions, and issues from your users.";
    case "peak-shorts":
      return "Approve, schedule, and track Shorts for your YouTube channel.";
    case "settings":
      return "Appearance, calendar connect, and workspace modules.";
    default: {
      const exhaustive: never = section;
      return exhaustive;
    }
  }
}

export const searchableDashboardDestinations = [
  { id: "home" as const, keywords: ["home", "status", "overview"], label: "Home" },
  {
    id: "schedule" as const,
    keywords: ["schedule", "calendar", "timetable", "events"],
    label: "Calendar",
  },
  {
    id: "notes" as const,
    keywords: ["notes", "ideas", "reminders", "comments", "scratchpad"],
    label: "Notes",
  },
  {
    id: "projects" as const,
    keywords: ["projects", "kanban", "board", "tasks", "pipeline"],
    label: "Projects",
  },
  {
    id: "internships" as const,
    keywords: [
      "internships",
      "internship",
      "jobs",
      "career",
      "applications",
      "linkedin",
    ],
    label: "Internships",
  },
  {
    id: "work" as const,
    keywords: [
      "work",
      "ops",
      "operations",
      "career",
      "deliverable",
      "deliverables",
      "client",
    ],
    label: "Work",
  },
  {
    id: "university" as const,
    keywords: [
      "university",
      "campus",
      "modules",
      "courses",
      "studies",
      "exams",
    ],
    label: "University",
  },
  {
    id: "jiu-jitsu" as const,
    keywords: ["jiu", "jitsu", "bjj", "training"],
    label: "Jiu-Jitsu",
  },
  {
    id: "strength-physique" as const,
    keywords: ["strength", "gym", "lifting", "physique"],
    label: "Gym",
  },
  {
    id: "reading" as const,
    keywords: ["reading", "books", "library"],
    label: "Reading",
  },
  {
    id: "accounts" as const,
    keywords: ["accounts", "users", "admin", "control"],
    label: "Accounts",
  },
  {
    id: "inbox" as const,
    keywords: ["inbox", "feedback", "messages", "issues", "suggestions"],
    label: "Inbox",
  },
  {
    id: "peak-shorts" as const,
    keywords: [
      "peak",
      "shorts",
      "youtube",
      "channel",
      "upload",
      "ranking",
      "gta",
    ],
    label: "YouTube Channel",
  },
  {
    id: "settings" as const,
    keywords: ["settings", "preferences", "theme", "modules", "calendar connect"],
    label: "Settings",
  },
] as const;
