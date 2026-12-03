import {
  openMissionControlDatabase,
  personalGrowthStoreNames,
  requestResult,
  transactionComplete,
} from "@/lib/mission-control-database";
import { areDemoSeedWritesAllowed } from "@/lib/demo-seed-guard";
import { queueMissionRecordUpsert } from "@/lib/mission-record-sync";
import type { JiuJitsuSession } from "@/components/universe/galaxies/personal-growth/jiu-jitsu/jiu-jitsu-session";
import type { ReadingBook } from "@/components/universe/galaxies/personal-growth/reading/reading-record";
import type { StrengthTrainingSession } from "@/components/universe/galaxies/personal-growth/strength-physique/strength-physique-record";

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Most recent calendar date matching weekday (0=Sun…6=Sat), optionally weeks back. */
function recentWeekday(weekday: number, weeksBack = 0) {
  const today = new Date();
  const date = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const delta = (date.getDay() - weekday + 7) % 7;
  date.setDate(date.getDate() - delta - weeksBack * 7);
  return date;
}

type DemoJiuTemplate = Readonly<{
  id: string;
  weekday: number;
  weeksBack: number;
  classType: JiuJitsuSession["classType"];
  durationMinutes: number;
  sparringRounds: number;
  techniques: readonly string[];
  notes: string;
  reflection: string;
  mobilityWork: boolean;
}>;

type DemoGymTemplate = Readonly<{
  id: string;
  weekday: number;
  weeksBack: number;
  focus: StrengthTrainingSession["focus"];
  notes: string;
  reflection: string;
  perceivedExertion: number;
  exercises: StrengthTrainingSession["exercises"];
}>;

const jiuTechniquePools = [
  ["Armbar from closed guard", "Knee cut pass"],
  ["Front headlock series", "Guillotine defense"],
  ["Half guard recovery", "Back takes"],
  ["De la Riva sweep", "Berimbolo entry"],
  ["Body lock passes", "Kimura trap"],
  ["Stand-up", "Collar drag"],
  ["Butterfly sweep", "X-guard entry"],
  ["Mount retention", "Arm triangle"],
  ["Single leg defense", "Whizzer pass"],
  ["Guard retention ladders", "Knee slice"],
] as const;

const jiuNotes = [
  "Felt sharp on grips. Need tighter hip escape timing.",
  "Wrestling entries better. Cardio dipped late.",
  "Playful rounds. Worked seatbelt retention.",
  "Sweeps clicked after drilling slow.",
  "Heavy top game night.",
  "Fundamentals reset after a tough week.",
  "Good framing under pressure.",
  "Less force, more timing.",
  "Partner fed clean reactions — useful reps.",
  "Grip fighting improved in the first round.",
] as const;

function buildDemoJiuSessions(now: string): readonly JiuJitsuSession[] {
  const templates: DemoJiuTemplate[] = [];
  const weekdays = [1, 3, 5] as const;
  const classCycle: JiuJitsuSession["classType"][] = [
    "gi",
    "no-gi",
    "open-mat",
  ];

  let index = 1;
  for (let weeksBack = 0; weeksBack < 12; weeksBack += 1) {
    weekdays.forEach((weekday, dayIndex) => {
      const pool = jiuTechniquePools[(index - 1) % jiuTechniquePools.length]!;
      const note = jiuNotes[(index - 1) % jiuNotes.length]!;
      templates.push({
        id: `demo-bjj-${index}`,
        weekday,
        weeksBack,
        classType: classCycle[dayIndex] ?? "gi",
        durationMinutes: dayIndex === 2 ? 75 : 90,
        sparringRounds: 4 + (index % 3),
        techniques: [...pool],
        notes: note,
        reflection: "Stay patient and chain the next position.",
        mobilityWork: dayIndex !== 2 || weeksBack % 2 === 0,
      });
      index += 1;
    });
  }

  // Sunday drilling every other week for denser heatmap.
  for (let weeksBack = 0; weeksBack < 12; weeksBack += 2) {
    templates.push({
      id: `demo-bjj-${index}`,
      weekday: 0,
      weeksBack,
      classType: "drilling",
      durationMinutes: 60,
      sparringRounds: 2,
      techniques: ["Stand-up", "Collar drag"],
      notes: "Light drilling — recovery focus.",
      reflection: "Quality reps over intensity.",
      mobilityWork: true,
    });
    index += 1;
  }

  return templates.map((template) => ({
    classType: template.classType,
    createdAt: now,
    durationMinutes: template.durationMinutes,
    id: template.id,
    mobilityWork: template.mobilityWork,
    notes: template.notes,
    occurredOn: toDateKey(recentWeekday(template.weekday, template.weeksBack)),
    photoDataUrl: null,
    reflection: template.reflection,
    sparringRounds: template.sparringRounds,
    techniques: template.techniques,
    updatedAt: now,
  }));
}

function buildDemoGymSessions(now: string): readonly StrengthTrainingSession[] {
  const templates: DemoGymTemplate[] = [];
  const focuses: StrengthTrainingSession["focus"][] = ["push", "pull", "legs"];
  const weekdays = [2, 4, 6] as const;
  const exerciseSets: Record<string, StrengthTrainingSession["exercises"]> = {
    push: [
      { id: "ex-p1", name: "Bench press", sets: 4, reps: 6, weightKg: 80 },
      { id: "ex-p2", name: "Incline DB press", sets: 3, reps: 10, weightKg: 28 },
      { id: "ex-p3", name: "Overhead press", sets: 3, reps: 8, weightKg: 45 },
      { id: "ex-p4", name: "Tricep pushdown", sets: 3, reps: 12, weightKg: 25 },
    ],
    pull: [
      { id: "ex-l1", name: "Weighted pull-up", sets: 4, reps: 5, weightKg: 10 },
      { id: "ex-l2", name: "Barbell row", sets: 4, reps: 8, weightKg: 70 },
      { id: "ex-l3", name: "Face pull", sets: 3, reps: 15, weightKg: 18 },
      { id: "ex-l4", name: "Hammer curl", sets: 3, reps: 10, weightKg: 18 },
    ],
    legs: [
      { id: "ex-g1", name: "Back squat", sets: 4, reps: 5, weightKg: 100 },
      { id: "ex-g2", name: "Romanian deadlift", sets: 3, reps: 8, weightKg: 90 },
      { id: "ex-g3", name: "Walking lunge", sets: 3, reps: 10, weightKg: 20 },
      { id: "ex-g4", name: "Calf raise", sets: 3, reps: 15, weightKg: 60 },
    ],
    custom: [
      { id: "ex-f1", name: "Trap bar deadlift", sets: 3, reps: 5, weightKg: 120 },
      { id: "ex-f2", name: "Push-up", sets: 3, reps: 15, weightKg: 0 },
      { id: "ex-f3", name: "Goblet squat", sets: 3, reps: 10, weightKg: 24 },
    ],
  };

  let index = 1;
  for (let weeksBack = 0; weeksBack < 12; weeksBack += 1) {
    weekdays.forEach((weekday, dayIndex) => {
      const focus = focuses[dayIndex] ?? "push";
      templates.push({
        id: `demo-gym-${index}`,
        weekday,
        weeksBack,
        focus,
        notes:
          weeksBack === 0
            ? "Solid session. Kept rest honest."
            : "Steady progress — logged the working sets.",
        reflection: "Consistency over chasing a PR.",
        perceivedExertion: 6 + ((index + weeksBack) % 3),
        exercises: (exerciseSets[focus] ?? []).map((exercise, exerciseIndex) => ({
          ...exercise,
          id: `ex-${index}-${exerciseIndex + 1}`,
        })),
      });
      index += 1;
    });
  }

  // Occasional Sunday custom sessions for denser heatmap fill.
  for (let weeksBack = 1; weeksBack < 12; weeksBack += 3) {
    templates.push({
      id: `demo-gym-${index}`,
      weekday: 0,
      weeksBack,
      focus: "custom",
      notes: "Short full-body — travel-friendly.",
      reflection: "Keep moving on recovery weeks.",
      perceivedExertion: 5,
      exercises: (exerciseSets.custom ?? []).map((exercise, exerciseIndex) => ({
        ...exercise,
        id: `ex-${index}-${exerciseIndex + 1}`,
      })),
    });
    index += 1;
  }

  return templates.map((template) => ({
    createdAt: now,
    exercises: template.exercises,
    focus: template.focus,
    id: template.id,
    mobilityWork: true,
    notes: template.notes,
    occurredOn: toDateKey(recentWeekday(template.weekday, template.weeksBack)),
    perceivedExertion: template.perceivedExertion,
    photoDataUrl: null,
    physiqueNotes: "",
    recoveryWork: template.focus === "legs" || template.focus === "custom",
    reflection: template.reflection,
    updatedAt: now,
  }));
}

function buildDemoBooks(now: string): readonly ReadingBook[] {
  return [
    {
      author: "James Clear",
      createdAt: now,
      currentPage: 142,
      finalReflection: "",
      id: "demo-book-1",
      rating: null,
      status: "reading",
      title: "Atomic Habits",
      totalPages: 320,
      updatedAt: now,
    },
    {
      author: "Cal Newport",
      createdAt: now,
      currentPage: 68,
      finalReflection: "",
      id: "demo-book-2",
      rating: null,
      status: "reading",
      title: "Deep Work",
      totalPages: 296,
      updatedAt: now,
    },
    {
      author: "Ryan Holiday",
      createdAt: now,
      currentPage: 210,
      finalReflection: "Useful reminders. Kept the morning pages habit.",
      id: "demo-book-3",
      rating: 4,
      status: "completed",
      title: "The Obstacle Is the Way",
      totalPages: 224,
      updatedAt: now,
    },
    {
      author: "Annie Duke",
      createdAt: now,
      currentPage: 0,
      finalReflection: "",
      id: "demo-book-4",
      rating: null,
      status: "want-to-read",
      title: "Thinking in Bets",
      totalPages: 288,
      updatedAt: now,
    },
    {
      author: "Matt Walker",
      createdAt: now,
      currentPage: 0,
      finalReflection: "",
      id: "demo-book-5",
      rating: null,
      status: "want-to-read",
      title: "Why We Sleep",
      totalPages: 368,
      updatedAt: now,
    },
    {
      author: "Robert Greene",
      createdAt: now,
      currentPage: 412,
      finalReflection: "Dense but worth the slow pass.",
      id: "demo-book-6",
      rating: 5,
      status: "completed",
      title: "Mastery",
      totalPages: 352,
      updatedAt: now,
    },
    {
      author: "Donella Meadows",
      createdAt: now,
      currentPage: 54,
      finalReflection: "",
      id: "demo-book-7",
      rating: null,
      status: "reading",
      title: "Thinking in Systems",
      totalPages: 240,
      updatedAt: now,
    },
    {
      author: "John Doerr",
      createdAt: now,
      currentPage: 188,
      finalReflection: "Good OKR framing for the launch week.",
      id: "demo-book-8",
      rating: 4,
      status: "completed",
      title: "Measure What Matters",
      totalPages: 320,
      updatedAt: now,
    },
    {
      author: "Shane Parrish",
      createdAt: now,
      currentPage: 0,
      finalReflection: "",
      id: "demo-book-9",
      rating: null,
      status: "want-to-read",
      title: "Clear Thinking",
      totalPages: 272,
      updatedAt: now,
    },
    {
      author: "Oliver Burkeman",
      createdAt: now,
      currentPage: 96,
      finalReflection: "",
      id: "demo-book-10",
      rating: null,
      status: "reading",
      title: "Four Thousand Weeks",
      totalPages: 288,
      updatedAt: now,
    },
  ];
}

/**
 * Invented BJJ / gym / reading data for the John Smith demo account.
 * Idempotent via fixed `demo-*` ids — missing ids are upserted so richer
 * seeds apply to accounts that already had a thinner demo pack.
 */
export async function ensureDemoJohnPersonalSeed() {
  if (typeof window === "undefined") return;
  if (!areDemoSeedWritesAllowed()) return;

  const database = await openMissionControlDatabase();
  const now = new Date().toISOString();
  const jiu = buildDemoJiuSessions(now);
  const gym = buildDemoGymSessions(now);
  const books = buildDemoBooks(now);

  try {
    const transaction = database.transaction(
      [
        personalGrowthStoreNames.jiuJitsuSessions,
        personalGrowthStoreNames.strengthSessions,
        personalGrowthStoreNames.readingBooks,
      ],
      "readwrite",
    );
    const jiuStore = transaction.objectStore(
      personalGrowthStoreNames.jiuJitsuSessions,
    );
    const gymStore = transaction.objectStore(
      personalGrowthStoreNames.strengthSessions,
    );
    const bookStore = transaction.objectStore(
      personalGrowthStoreNames.readingBooks,
    );

    const [existingJiu, existingGym, existingBooks] = await Promise.all([
      requestResult(jiuStore.getAll() as IDBRequest<JiuJitsuSession[]>),
      requestResult(gymStore.getAll() as IDBRequest<StrengthTrainingSession[]>),
      requestResult(bookStore.getAll() as IDBRequest<ReadingBook[]>),
    ]);

    const existingJiuIds = new Set(existingJiu.map((session) => session.id));
    const existingGymIds = new Set(existingGym.map((session) => session.id));
    const existingBookIds = new Set(existingBooks.map((book) => book.id));

    const insertedJiu: JiuJitsuSession[] = [];
    const insertedGym: StrengthTrainingSession[] = [];
    const insertedBooks: ReadingBook[] = [];

    for (const session of jiu) {
      if (existingJiuIds.has(session.id)) continue;
      jiuStore.put(session);
      insertedJiu.push(session);
    }
    for (const session of gym) {
      if (existingGymIds.has(session.id)) continue;
      gymStore.put(session);
      insertedGym.push(session);
    }
    for (const book of books) {
      if (existingBookIds.has(book.id)) continue;
      bookStore.put(book);
      insertedBooks.push(book);
    }

    await transactionComplete(transaction);

    for (const session of insertedJiu) {
      await queueMissionRecordUpsert(
        personalGrowthStoreNames.jiuJitsuSessions,
        session,
      );
    }
    for (const session of insertedGym) {
      await queueMissionRecordUpsert(
        personalGrowthStoreNames.strengthSessions,
        session,
      );
    }
    for (const book of insertedBooks) {
      await queueMissionRecordUpsert(
        personalGrowthStoreNames.readingBooks,
        book,
      );
    }
  } finally {
    database.close();
  }
}
