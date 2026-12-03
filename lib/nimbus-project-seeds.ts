import type { NimbusProject } from "@/lib/nimbus-projects";

function offsetProjectDateKey(daysFromToday: number) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + daysFromToday);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Shared demo board rows used for John Smith and pristine-seed isolation. */
export function demoJohnProjects(now: string): NimbusProject[] {
  return [
    {
      createdAt: now,
      description: "Checkout flow, invoices, and payouts in one board.",
      dueDateKey: offsetProjectDateKey(4),
      id: "seed-payments",
      imageDataUrl:
        "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=960&q=80",
      label: "Product",
      linkedCourseId: null,
      source: { kind: "manual" },
      stage: "in-progress",
      title: "Payments dashboard",
      updatedAt: now,
      urgent: true,
    },
    {
      createdAt: now,
      description: "Invoice templates, dunning flows, and plan change UX.",
      dueDateKey: offsetProjectDateKey(7),
      id: "demo-proj-billing",
      imageDataUrl:
        "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=960&q=80",
      label: "Revenue",
      linkedCourseId: null,
      source: { kind: "manual" },
      stage: "in-progress",
      title: "Billing revamp",
      updatedAt: now,
      urgent: false,
    },
    {
      createdAt: now,
      description: "Rewrite FAQs, screenshots, and guided tours for support.",
      dueDateKey: offsetProjectDateKey(10),
      id: "demo-proj-help",
      imageDataUrl:
        "https://images.unsplash.com/photo-1556761175-5973dc0f32e7?auto=format&fit=crop&w=960&q=80",
      label: "Support",
      linkedCourseId: null,
      source: { kind: "manual" },
      stage: "todo",
      title: "Help center refresh",
      updatedAt: now,
      urgent: false,
    },
    {
      createdAt: now,
      description: "Welcome sequences and role-based access kits.",
      dueDateKey: offsetProjectDateKey(14),
      id: "seed-onboarding",
      imageDataUrl:
        "https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=960&q=80",
      label: "People",
      linkedCourseId: null,
      source: { kind: "manual" },
      stage: "todo",
      title: "Staff onboarding emails",
      updatedAt: now,
      urgent: false,
    },
    {
      createdAt: now,
      description: "Final QA pass before shipping to production.",
      dueDateKey: offsetProjectDateKey(3),
      id: "seed-review",
      imageDataUrl:
        "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=960&q=80",
      label: "Release",
      linkedCourseId: null,
      source: { kind: "manual" },
      stage: "in-review",
      title: "Launch checklist",
      updatedAt: now,
      urgent: true,
    },
    {
      createdAt: now,
      description: "Token cleanup, component inventory, and Figma → code map.",
      dueDateKey: offsetProjectDateKey(18),
      id: "demo-proj-design-system",
      imageDataUrl:
        "https://images.unsplash.com/photo-1561070791-2526d30994b5?auto=format&fit=crop&w=960&q=80",
      label: "Design",
      linkedCourseId: null,
      source: { kind: "manual" },
      stage: "in-progress",
      title: "Design system polish",
      updatedAt: now,
      urgent: false,
    },
    {
      createdAt: now,
      description: "Soft-launch cohort invites, macros, and success playbook.",
      dueDateKey: offsetProjectDateKey(12),
      id: "demo-proj-northwind",
      imageDataUrl:
        "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=960&q=80",
      label: "Client",
      linkedCourseId: null,
      source: { kind: "manual" },
      stage: "todo",
      title: "Northwind soft launch",
      updatedAt: now,
      urgent: false,
    },
  ];
}

export const sharedSeedProjectIdPattern = /^(seed-|demo-proj-)/;

export function sharedSeedCatalogById(now = new Date().toISOString()) {
  return new Map(demoJohnProjects(now).map((project) => [project.id, project]));
}

export function isPristineSharedSeed(
  project: NimbusProject,
  catalog: ReadonlyMap<string, NimbusProject>,
) {
  const seed = catalog.get(project.id);
  if (!seed) return false;
  return (
    project.title === seed.title &&
    project.label === seed.label &&
    project.source.kind === "manual"
  );
}
