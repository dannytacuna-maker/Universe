import {
  openMissionControlDatabase,
  requestResult,
  transactionComplete,
  universityStoreNames,
} from "@/lib/mission-control-database";
import { areDemoSeedWritesAllowed } from "@/lib/demo-seed-guard";
import {
  notifyMissionDataChanged,
  queueMissionRecordDelete,
  queueMissionRecordUpsert,
} from "@/lib/mission-record-sync";

import {
  normalizeUniversityNoteKind,
  type NewUniversityAssignment,
  type NewUniversityGrade,
  type NewUniversityNote,
  type UniversityAssignment,
  type UniversityAssignmentUpdate,
  type UniversityData,
  type UniversityGrade,
  type UniversityNote,
  type UniversityNoteUpdate,
} from "./university-record";

export async function listUniversityData(): Promise<UniversityData> {
  const database = await openMissionControlDatabase();

  try {
    const transaction = database.transaction(
      Object.values(universityStoreNames),
      "readonly",
    );
    const [assignments, grades, notes] = await Promise.all([
      requestResult(
        transaction
          .objectStore(universityStoreNames.assignments)
          .getAll() as IDBRequest<UniversityAssignment[]>,
      ),
      requestResult(
        transaction
          .objectStore(universityStoreNames.grades)
          .getAll() as IDBRequest<UniversityGrade[]>,
      ),
      requestResult(
        transaction
          .objectStore(universityStoreNames.notes)
          .getAll() as IDBRequest<UniversityNote[]>,
      ),
    ]);

    return {
      assignments: assignments.toSorted((first, second) =>
        first.dueAt.localeCompare(second.dueAt),
      ),
      grades: grades.toSorted((first, second) =>
        second.occurredOn.localeCompare(first.occurredOn),
      ),
      notes: notes
        .map((note) => ({
          ...note,
          kind: normalizeUniversityNoteKind(note.kind),
          notedOn:
            typeof note.notedOn === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(note.notedOn)
              ? note.notedOn
              : null,
        }))
        .toSorted((first, second) =>
          second.updatedAt.localeCompare(first.updatedAt),
        ),
    };
  } finally {
    database.close();
  }
}

function validateAssignment(input: NewUniversityAssignment) {
  if (
    input.title.trim().length === 0 ||
    Number.isNaN(Date.parse(input.dueAt))
  ) {
    throw new Error("Name the assignment and choose a valid deadline.");
  }
}

export async function saveUniversityAssignment(input: NewUniversityAssignment) {
  validateAssignment(input);
  const now = new Date().toISOString();
  const assignment: UniversityAssignment = {
    ...input,
    createdAt: now,
    details: input.details.trim(),
    id: crypto.randomUUID(),
    title: input.title.trim(),
    updatedAt: now,
  };
  const database = await openMissionControlDatabase();

  try {
    const transaction = database.transaction(
      universityStoreNames.assignments,
      "readwrite",
    );
    transaction.objectStore(universityStoreNames.assignments).add(assignment);
    await transactionComplete(transaction);
    await queueMissionRecordUpsert(
      universityStoreNames.assignments,
      assignment,
    );
    return assignment;
  } finally {
    database.close();
  }
}

export async function updateUniversityAssignment(
  input: UniversityAssignmentUpdate,
) {
  validateAssignment(input);
  const database = await openMissionControlDatabase();

  try {
    const transaction = database.transaction(
      universityStoreNames.assignments,
      "readwrite",
    );
    const store = transaction.objectStore(universityStoreNames.assignments);
    const existing = await requestResult(
      store.get(input.id) as IDBRequest<UniversityAssignment | undefined>,
    );

    if (existing === undefined) {
      throw new Error("This assignment is no longer available.");
    }

    const updated: UniversityAssignment = {
      ...existing,
      ...input,
      details: input.details.trim(),
      title: input.title.trim(),
      updatedAt: new Date().toISOString(),
    };
    store.put(updated);
    await transactionComplete(transaction);
    await queueMissionRecordUpsert(universityStoreNames.assignments, updated);
    return updated;
  } finally {
    database.close();
  }
}

export async function deleteUniversityAssignment(id: string) {
  const database = await openMissionControlDatabase();

  try {
    const transaction = database.transaction(
      universityStoreNames.assignments,
      "readwrite",
    );
    transaction.objectStore(universityStoreNames.assignments).delete(id);
    await transactionComplete(transaction);
    await queueMissionRecordDelete(universityStoreNames.assignments, id);
  } finally {
    database.close();
  }
}

export async function saveUniversityGrade(input: NewUniversityGrade) {
  if (
    input.label.trim().length === 0 ||
    !Number.isFinite(input.score) ||
    !Number.isFinite(input.maximumScore) ||
    input.maximumScore <= 0 ||
    input.score < 0 ||
    input.score > input.maximumScore
  ) {
    throw new Error("Review the assessment name and score.");
  }

  const now = new Date().toISOString();
  const grade: UniversityGrade = {
    ...input,
    createdAt: now,
    id: crypto.randomUUID(),
    label: input.label.trim(),
    updatedAt: now,
  };
  const database = await openMissionControlDatabase();

  try {
    const transaction = database.transaction(
      universityStoreNames.grades,
      "readwrite",
    );
    transaction.objectStore(universityStoreNames.grades).add(grade);
    await transactionComplete(transaction);
    await queueMissionRecordUpsert(universityStoreNames.grades, grade);
    return grade;
  } finally {
    database.close();
  }
}

export async function deleteUniversityGrade(id: string) {
  const database = await openMissionControlDatabase();

  try {
    const transaction = database.transaction(
      universityStoreNames.grades,
      "readwrite",
    );
    transaction.objectStore(universityStoreNames.grades).delete(id);
    await transactionComplete(transaction);
    await queueMissionRecordDelete(universityStoreNames.grades, id);
  } finally {
    database.close();
  }
}

export async function saveUniversityNote(input: NewUniversityNote) {
  const content = input.content.trim();

  if (content.length === 0) {
    throw new Error("Write a note before saving.");
  }

  const now = new Date().toISOString();
  const notedOn =
    typeof input.notedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.notedOn)
      ? input.notedOn
      : null;
  const note: UniversityNote = {
    ...input,
    content,
    createdAt: now,
    id: crypto.randomUUID(),
    kind: normalizeUniversityNoteKind(input.kind),
    notedOn,
    updatedAt: now,
  };
  const database = await openMissionControlDatabase();

  try {
    const transaction = database.transaction(
      universityStoreNames.notes,
      "readwrite",
    );
    transaction.objectStore(universityStoreNames.notes).add(note);
    await transactionComplete(transaction);
    await queueMissionRecordUpsert(universityStoreNames.notes, note);
    return note;
  } finally {
    database.close();
  }
}

export async function updateUniversityNote(input: UniversityNoteUpdate) {
  const content = input.content.trim();
  if (content.length === 0) {
    throw new Error("Write a note before saving.");
  }

  const database = await openMissionControlDatabase();
  try {
    const readTx = database.transaction(universityStoreNames.notes, "readonly");
    const existing = await requestResult(
      readTx
        .objectStore(universityStoreNames.notes)
        .get(input.id) as IDBRequest<UniversityNote | undefined>,
    );
    await transactionComplete(readTx);

    if (existing === undefined) {
      throw new Error("That note could not be found.");
    }

    const notedOn =
      typeof input.notedOn === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(input.notedOn)
        ? input.notedOn
        : null;
    const note: UniversityNote = {
      ...existing,
      content,
      courseId: input.courseId,
      kind: normalizeUniversityNoteKind(input.kind),
      notedOn,
      updatedAt: new Date().toISOString(),
    };

    const writeTx = database.transaction(
      universityStoreNames.notes,
      "readwrite",
    );
    writeTx.objectStore(universityStoreNames.notes).put(note);
    await transactionComplete(writeTx);
    await queueMissionRecordUpsert(universityStoreNames.notes, note);
    return note;
  } finally {
    database.close();
  }
}

export async function deleteUniversityNote(id: string) {
  const database = await openMissionControlDatabase();

  try {
    const transaction = database.transaction(
      universityStoreNames.notes,
      "readwrite",
    );
    transaction.objectStore(universityStoreNames.notes).delete(id);
    await transactionComplete(transaction);
    await queueMissionRecordDelete(universityStoreNames.notes, id);
  } finally {
    database.close();
  }
}

function offsetDateKey(daysFromToday: number) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + daysFromToday);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Demo Work project notes for John Smith — invented, not operator data. */
function buildDemoWorkNoteSeeds(): readonly NewUniversityNote[] {
  return [
    {
      content:
        "Northwind wants the onboarding walkthrough shipped before Friday. Capture edge cases for invite expiry.",
      courseId: "demo-product-launch",
      kind: "note",
      notedOn: offsetDateKey(-1),
    },
    {
      content:
        "Launch checklist: pricing page copy, changelog draft, support macros, and soft-launch cohort.",
      courseId: "demo-product-launch",
      kind: "assignment",
      notedOn: offsetDateKey(3),
    },
    {
      content:
        "Maya flagged the empty-state illustration. Swap to the quieter variant before design review.",
      courseId: "demo-client-success",
      kind: "note",
      notedOn: offsetDateKey(0),
    },
    {
      content:
        "QBR deck — retention up 4pts. Ask for case-study permission on the logistics win.",
      courseId: "demo-client-success",
      kind: "presentation",
      notedOn: offsetDateKey(5),
    },
    {
      content:
        "Priya interview scorecard: system design solid, product sense needs a take-home.",
      courseId: "demo-hiring",
      kind: "note",
      notedOn: offsetDateKey(-2),
    },
    {
      content:
        "Open roles: senior frontend, solutions engineer. Post LinkedIn draft for review.",
      courseId: "demo-hiring",
      kind: "assignment",
      notedOn: offsetDateKey(2),
    },
    {
      content:
        "Monday ops ritual: triage inbox, ship checklist, calendar hygiene, standup prompts.",
      courseId: "demo-ops-rituals",
      kind: "note",
      notedOn: offsetDateKey(-7),
    },
    {
      content:
        "Friday reset: archive stale threads, update runway doc, prep next-week focus.",
      courseId: "demo-ops-rituals",
      kind: "note",
      notedOn: offsetDateKey(4),
    },
    {
      content:
        "Billing revamp: finalize invoice PDF template and dunning email copy.",
      courseId: "demo-product-launch",
      kind: "assignment",
      notedOn: offsetDateKey(7),
    },
    {
      content:
        "Help center refresh — draft the top 12 FAQs before the support handoff.",
      courseId: "demo-client-success",
      kind: "assignment",
      notedOn: offsetDateKey(9),
    },
    {
      content:
        "Payments dashboard critique with Maya — walk through empty states and error copy.",
      courseId: "demo-product-launch",
      kind: "presentation",
      notedOn: offsetDateKey(1),
    },
    {
      content:
        "Hiring panel debrief: calibrate bar for solutions engineer take-home.",
      courseId: "demo-hiring",
      kind: "presentation",
      notedOn: offsetDateKey(8),
    },
    {
      content:
        "Soft-launch cohort invite list: 40 logos, exclude churned pilots.",
      courseId: "demo-product-launch",
      kind: "note",
      notedOn: offsetDateKey(-3),
    },
    {
      content:
        "Runway doc update: burn, hiring plan, and Q1 hire freeze scenarios.",
      courseId: "demo-ops-rituals",
      kind: "assignment",
      notedOn: offsetDateKey(11),
    },
  ];
}

export function isDemoWorkContaminationNote(note: Readonly<{
  courseId: string;
  id: string;
}>) {
  return (
    note.id.startsWith("demo-work-") || note.courseId.startsWith("demo-")
  );
}

/**
 * Real accounts once inherited John Smith Work seeds. Strip them so Projects
 * does not fill “To do” with fake Operations cards.
 */
export async function purgeDemoWorkNotes(): Promise<UniversityData> {
  const current = await listUniversityData();
  const contaminated = current.notes.filter(isDemoWorkContaminationNote);
  if (contaminated.length === 0) return current;

  const database = await openMissionControlDatabase();
  try {
    const transaction = database.transaction(
      universityStoreNames.notes,
      "readwrite",
    );
    const store = transaction.objectStore(universityStoreNames.notes);
    for (const note of contaminated) {
      store.delete(note.id);
    }
    await transactionComplete(transaction);
  } finally {
    database.close();
  }

  for (const note of contaminated) {
    await queueMissionRecordDelete(universityStoreNames.notes, note.id);
  }

  notifyMissionDataChanged();
  return listUniversityData();
}

/**
 * Demo John only. Insert-only — never overwrite or delete an existing note.
 * Call from the demo boot path, not on every university load/sync.
 */
export async function ensureDemoWorkNotes(): Promise<UniversityData> {
  if (!areDemoSeedWritesAllowed()) {
    return listUniversityData();
  }
  const current = await listUniversityData();
  const now = new Date().toISOString();
  const seeds = buildDemoWorkNoteSeeds();
  const byId = new Map(current.notes.map((note) => [note.id, note]));
  const toWrite = seeds.flatMap((input, index) => {
    const id = `demo-work-${index + 1}`;
    if (byId.has(id)) return [];
    return [
      {
        content: input.content.trim(),
        courseId: input.courseId,
        createdAt: now,
        id,
        kind: normalizeUniversityNoteKind(input.kind),
        notedOn: input.notedOn,
        updatedAt: now,
      } satisfies UniversityNote,
    ];
  });

  if (toWrite.length === 0) return current;

  const database = await openMissionControlDatabase();
  try {
    const transaction = database.transaction(
      universityStoreNames.notes,
      "readwrite",
    );
    const store = transaction.objectStore(universityStoreNames.notes);
    for (const note of toWrite) {
      store.put(note);
    }
    await transactionComplete(transaction);
  } finally {
    database.close();
  }

  for (const note of toWrite) {
    await queueMissionRecordUpsert(universityStoreNames.notes, note);
  }

  return listUniversityData();
}

/**
 * Clears legacy Canvas import rows. University is notes-only now —
 * no Canvas assignment/grade/news seeding.
 */
export async function ensureUniversityCanvasSeed(): Promise<UniversityData> {
  const deleted: Array<
    Readonly<{
      collection:
        | typeof universityStoreNames.assignments
        | typeof universityStoreNames.grades
        | typeof universityStoreNames.notes;
      id: string;
    }>
  > = [];
  const database = await openMissionControlDatabase();

  try {
    const transaction = database.transaction(
      Object.values(universityStoreNames),
      "readwrite",
    );
    const assignmentStore = transaction.objectStore(
      universityStoreNames.assignments,
    );
    const gradeStore = transaction.objectStore(universityStoreNames.grades);
    const noteStore = transaction.objectStore(universityStoreNames.notes);

    const [assignments, grades, notes] = await Promise.all([
      requestResult(
        assignmentStore.getAll() as IDBRequest<UniversityAssignment[]>,
      ),
      requestResult(gradeStore.getAll() as IDBRequest<UniversityGrade[]>),
      requestResult(noteStore.getAll() as IDBRequest<UniversityNote[]>),
    ]);

    for (const assignment of assignments) {
      if (!assignment.id.startsWith("canvas-")) continue;
      assignmentStore.delete(assignment.id);
      deleted.push({
        collection: universityStoreNames.assignments,
        id: assignment.id,
      });
    }

    for (const grade of grades) {
      if (!grade.id.startsWith("canvas-")) continue;
      gradeStore.delete(grade.id);
      deleted.push({
        collection: universityStoreNames.grades,
        id: grade.id,
      });
    }

    for (const note of notes) {
      if (!note.id.startsWith("canvas-")) continue;
      noteStore.delete(note.id);
      deleted.push({
        collection: universityStoreNames.notes,
        id: note.id,
      });
    }

    await transactionComplete(transaction);
  } finally {
    database.close();
  }

  for (const item of deleted) {
    await queueMissionRecordDelete(item.collection, item.id);
  }

  return listUniversityData();
}
