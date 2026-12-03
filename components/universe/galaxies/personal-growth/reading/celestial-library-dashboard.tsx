"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import { NimbusModal } from "@/components/ui/nimbus-modal";
import { useNimbusToast } from "@/components/ui/nimbus-toast";
import {
  NimbusWorkspace,
  useArrivalWorkspace,
  WorkspaceGrid,
  WorkspacePanel,
} from "@/components/ui/nimbus-workspace";
import { PillSelect } from "@/components/ui/pill-select";
import {
  motionDistance,
  motionDurations,
  motionEase,
} from "@/lib/design/motion";

import {
  parseReadingShelfId,
  readingShelfForStatus,
  readingShelfLabels,
  readingStatusForShelf,
  type NewReadingBook,
  type NewReadingSession,
  type ReadingBook,
  type ReadingBookUpdate,
  type ReadingSession,
  type ReadingShelfId,
} from "./reading-record";
import { ReadingSessionTimer } from "./reading-session-timer";
import type { ReadingSummary } from "./reading-summary";
import styles from "./reading-library-dashboard.module.css";

type CelestialLibraryDashboardProps = Readonly<{
  books: readonly ReadingBook[];
  /** Quieter shelves, stronger “now reading”, interactive spine motion. */
  craftPreview?: boolean;
  isLoading: boolean;
  isVisible: boolean;
  onAddBook: (input: NewReadingBook) => Promise<void>;
  onAddSession: (input: NewReadingSession) => Promise<void>;
  onEditBook: (input: ReadingBookUpdate) => Promise<void>;
  onRemoveBook: (bookId: string) => Promise<void>;
  onRemoveSession: (sessionId: string) => Promise<void>;
  sessions: readonly ReadingSession[];
  storageError: string | null;
  summary: ReadingSummary;
}>;

const volumePalette = [
  "#5c2a3a",
  "#2a3d5c",
  "#2d4634",
  "#5a4020",
  "#3d2a55",
  "#4a2a2a",
  "#1f3f3c",
  "#4a3820",
] as const;

const shelfOrder = [
  "reading",
  "want-to-read",
  "completed",
] as const satisfies readonly ReadingShelfId[];

function todayAsInputValue() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours === 0 ? `${remainder}m` : `${hours}h ${remainder}m`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
  }).format(new Date(`${value}T12:00:00`));
}

function volumeAppearance(title: string) {
  let hash = 0;

  for (const character of title) {
    hash = Math.imul(hash, 31) + character.charCodeAt(0);
  }

  return {
    color: volumePalette[Math.abs(hash) % volumePalette.length],
    height: 7.2 + (Math.abs(hash) % 5) * 0.55,
  };
}

function bookProgress(book: ReadingBook) {
  if (book.totalPages <= 0) return 0;
  return Math.min(book.currentPage / book.totalPages, 1);
}

function toBookUpdate(
  book: ReadingBook,
  changes: Partial<
    Pick<
      ReadingBook,
      | "author"
      | "currentPage"
      | "finalReflection"
      | "rating"
      | "status"
      | "title"
      | "totalPages"
    >
  >,
): ReadingBookUpdate {
  return {
    author: changes.author ?? book.author,
    currentPage: changes.currentPage ?? book.currentPage,
    finalReflection: changes.finalReflection ?? book.finalReflection,
    id: book.id,
    rating: changes.rating === undefined ? book.rating : changes.rating,
    status: changes.status ?? book.status,
    title: changes.title ?? book.title,
    totalPages: changes.totalPages ?? book.totalPages,
  };
}

function bookStatusCaption(book: ReadingBook) {
  switch (book.status) {
    case "abandoned":
      return "Set aside";
    case "paused":
      return "Paused";
    case "completed":
    case "reading":
    case "want-to-read":
      return null;
    default: {
      const exhaustive: never = book.status;
      return exhaustive;
    }
  }
}

export function CelestialLibraryDashboard({
  books,
  craftPreview = false,
  isLoading,
  isVisible,
  onAddBook,
  onAddSession,
  onEditBook,
  onRemoveBook,
  onRemoveSession,
  sessions,
  storageError,
  summary,
}: CelestialLibraryDashboardProps) {
  const toast = useNimbusToast();
  const [isOpen, setIsOpen] = useArrivalWorkspace(isVisible);
  const [isSaving, setIsSaving] = useState(false);
  const [isAddingBook, setIsAddingBook] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [checkInRevision, setCheckInRevision] = useState(0);
  const [prefillMinutes, setPrefillMinutes] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [newBookShelf, setNewBookShelf] =
    useState<ReadingShelfId>("want-to-read");
  const operationLockRef = useRef(false);

  const selectedBook = books.find((book) => book.id === selectedBookId) ?? null;
  const selectedSessions = useMemo(
    () =>
      selectedBook === null
        ? []
        : sessions.filter((session) => session.bookId === selectedBook.id),
    [selectedBook, sessions],
  );

  if (!isVisible) {
    return null;
  }

  const runOperation = async (
    operation: () => Promise<void>,
    successMessage: string,
    failureMessage: string,
  ) => {
    if (operationLockRef.current) {
      return false;
    }

    operationLockRef.current = true;
    setIsSaving(true);
    setFeedback("");

    try {
      await operation();
      setFeedback(successMessage);
      return true;
    } catch (error: unknown) {
      setFeedback(error instanceof Error ? error.message : failureMessage);
      return false;
    } finally {
      operationLockRef.current = false;
      setIsSaving(false);
    }
  };

  const handleAddBook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const shelf = parseReadingShelfId(String(data.get("shelf") ?? ""));

    if (shelf === null) {
      setFeedback("Choose a shelf for this book.");
      return;
    }
    const input: NewReadingBook = {
      author: String(data.get("author") ?? "").trim(),
      status: readingStatusForShelf(shelf),
      title: String(data.get("title") ?? "").trim(),
      totalPages: Number(data.get("totalPages")),
    };
    const didSave = await runOperation(
      () => onAddBook(input),
      "Book added to the library.",
      "The book could not be saved.",
    );

    if (didSave) {
      form.reset();
      setNewBookShelf("want-to-read");
      setIsAddingBook(false);
    }
  };

  const handleCheckIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (selectedBook === null) {
      return;
    }

    const data = new FormData(event.currentTarget);
    const page = Number(data.get("page"));
    const input: NewReadingSession = {
      bookId: selectedBook.id,
      durationMinutes: Math.max(
        0,
        Math.round(Number(data.get("durationMinutes") || 0)),
      ),
      endPage: page,
      occurredOn: todayAsInputValue(),
      reflection: String(data.get("reflection") ?? "").trim(),
      startPage: selectedBook.currentPage,
    };
    const didSave = await runOperation(
      () => onAddSession(input),
      "Reading recorded.",
      "This update could not be saved.",
    );

    if (didSave) {
      setCheckInRevision((current) => current + 1);
      setPrefillMinutes(null);
      toast.push({
        title: "Session saved",
        detail:
          input.durationMinutes > 0
            ? `${formatMinutes(input.durationMinutes)} · p. ${input.endPage}`
            : `Page ${input.endPage}`,
        tone: "success",
      });
    }
  };

  const handleMoveToShelf = async (
    book: ReadingBook,
    shelf: ReadingShelfId,
  ) => {
    const nextStatus = readingStatusForShelf(shelf);
    await runOperation(
      () =>
        onEditBook(
          toBookUpdate(book, {
            currentPage:
              nextStatus === "completed" ? book.totalPages : book.currentPage,
            status: nextStatus,
          }),
        ),
      `Moved to ${readingShelfLabels[shelf].toLowerCase()}.`,
      "The book could not be moved.",
    );
  };

  const handleRemoveBook = async (book: ReadingBook) => {
    const relatedSessionCount = sessions.filter(
      (session) => session.bookId === book.id,
    ).length;
    const sessionWarning =
      relatedSessionCount === 0
        ? ""
        : ` and ${relatedSessionCount} recorded ${
            relatedSessionCount === 1 ? "update" : "updates"
          }`;

    if (
      !window.confirm(
        `Delete "${book.title}"${sessionWarning}? This cannot be undone.`,
      )
    ) {
      return;
    }

    const didRemove = await runOperation(
      () => onRemoveBook(book.id),
      "Book removed from the library.",
      "The book could not be deleted.",
    );

    if (didRemove) {
      setSelectedBookId(null);
    }
  };

  const handleRemoveSession = async (session: ReadingSession) => {
    if (
      !window.confirm("Delete this recorded update? This cannot be undone.")
    ) {
      return;
    }

    await runOperation(
      () => onRemoveSession(session.id),
      "Update deleted.",
      "The update could not be deleted.",
    );
  };

  const currentBook = summary.currentBook;
  const selectedShelfLabel =
    selectedBook === null
      ? null
      : readingShelfLabels[readingShelfForStatus(selectedBook.status)];
  const shelves: Readonly<Record<ReadingShelfId, readonly ReadingBook[]>> = {
    completed: summary.completed,
    reading: summary.currentlyReading,
    "want-to-read": summary.wantToRead,
  };

  return (
    <NimbusWorkspace
      actions={
        selectedBook !== null ? (
          <button
            disabled={isSaving}
            onClick={() => setSelectedBookId(null)}
            type="button"
          >
            All shelves
          </button>
        ) : (
          <button
            disabled={isSaving}
            onClick={() => setIsAddingBook(true)}
            type="button"
          >
            Add a book
          </button>
        )
      }
      description={
        selectedBook === null
          ? currentBook === null
            ? craftPreview
              ? "Add a book you’re reading — keep it simple."
              : "See what you have finished, what you are reading, and what comes next."
            : `Now reading ${currentBook.title} · page ${currentBook.currentPage} of ${currentBook.totalPages}`
          : `${selectedBook.author || "Unknown author"} · page ${selectedBook.currentPage} of ${selectedBook.totalPages}`
      }
      eyebrow="Reading"
      isBusy={isLoading || isSaving}
      isOpen={isOpen}
      launcherLabel="Library"
      metrics={
        craftPreview
          ? [
              {
                id: "reading",
                label: "Now",
                value: summary.currentlyReading.length,
              },
              {
                id: "finished",
                label: "Done",
                tone: summary.completed.length > 0 ? "positive" : "neutral",
                value: summary.completed.length,
              },
              {
                id: "queue",
                label: "Up next",
                value: summary.wantToRead.length,
              },
              {
                id: "time",
                label: "This week",
                value: formatMinutes(summary.timeThisWeekMinutes),
              },
            ]
          : [
              {
                id: "reading",
                label: "Reading now",
                value: summary.currentlyReading.length,
              },
              {
                id: "finished",
                label: "Finished",
                tone: summary.completed.length > 0 ? "positive" : "neutral",
                value: summary.completed.length,
              },
              {
                id: "queue",
                label: "Up next",
                value: summary.wantToRead.length,
              },
              {
                id: "time",
                label: "Time this week",
                value: formatMinutes(summary.timeThisWeekMinutes),
              },
              {
                id: "pages",
                label: "Pages this week",
                value: summary.pagesThisWeek,
              },
            ]
      }
      onOpenChange={setIsOpen}
      status={
        selectedBook !== null && selectedShelfLabel
          ? selectedShelfLabel
          : currentBook === null
            ? craftPreview
              ? "Now reading"
              : "Your shelves"
            : `Reading ${currentBook.title}`
      }
      surfaceId="reading-library"
      title={
        selectedBook === null
          ? craftPreview
            ? "Now reading"
            : "Your shelves"
          : selectedBook.title
      }
    >
      <WorkspaceGrid
        className={
          craftPreview ? `${styles.root} ${styles.rootCraft}` : styles.root
        }
      >
        {selectedBook === null ? (
          shelfOrder.map((shelf) => (
            <LibraryShelf
              books={shelves[shelf]}
              isLoading={isLoading}
              key={shelf}
              onSelect={setSelectedBookId}
              selectedBookId={selectedBookId}
              shelf={shelf}
            />
          ))
        ) : (
          <LibraryBookDesk
            book={selectedBook}
            checkInRevision={checkInRevision}
            isSaving={isSaving}
            onCheckIn={handleCheckIn}
            onEditBook={onEditBook}
            onMoveToShelf={(shelf) =>
              void handleMoveToShelf(selectedBook, shelf)
            }
            onRemoveBook={() => void handleRemoveBook(selectedBook)}
            onRemoveSession={(session) => void handleRemoveSession(session)}
            onTimerFinish={setPrefillMinutes}
            prefillMinutes={prefillMinutes}
            sessions={selectedSessions}
          />
        )}

        <div className={styles.footer}>
          {storageError !== null ? (
            <p className={styles.error}>{storageError}</p>
          ) : null}
          <p aria-live="polite" className={styles.feedback}>
            {feedback}
          </p>
        </div>
      </WorkspaceGrid>

      <NimbusModal
        isOpen={selectedBook === null && isAddingBook}
        onClose={() => setIsAddingBook(false)}
        title="Add a book"
      >
        <form className={styles.addForm} onSubmit={handleAddBook}>
          <label className={styles.formLabel}>
            Title
            <input autoFocus name="title" required type="text" />
          </label>
          <label className={styles.formLabel}>
            Author
            <input name="author" type="text" />
          </label>
          <label className={styles.formLabel}>
            Pages
            <input min="1" name="totalPages" required type="number" />
          </label>
          <PillSelect
            label="Shelf"
            name="shelf"
            onChange={(value) => setNewBookShelf(value as ReadingShelfId)}
            options={shelfOrder.map((shelf) => ({
              label: readingShelfLabels[shelf],
              value: shelf,
            }))}
            value={newBookShelf}
          />
          <button className={styles.submit} disabled={isSaving} type="submit">
            Add to library
          </button>
        </form>
      </NimbusModal>
    </NimbusWorkspace>
  );
}

function clampIndex(value: number, max: number) {
  if (max < 0) return 0;
  return Math.min(Math.max(value, 0), max);
}

function LibraryShelf({
  books,
  isLoading,
  onSelect,
  selectedBookId,
  shelf,
}: Readonly<{
  books: readonly ReadingBook[];
  isLoading: boolean;
  onSelect: (bookId: string) => void;
  selectedBookId: string | null;
  shelf: ReadingShelfId;
}>) {
  const shouldReduceMotion = useReducedMotion() === true;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [keyboardFocus, setKeyboardFocus] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => {
    return () => clearTimeout(leaveTimer.current);
  }, []);

  const activeIndex =
    keyboardFocus !== null ? keyboardFocus : hoverIndex;

  const spreadX = (index: number) => {
    if (
      shouldReduceMotion ||
      shelf === "reading" ||
      activeIndex === null ||
      index === activeIndex
    ) {
      return 0;
    }
    const distance = Math.abs(index - activeIndex);
    const amount = distance === 1 ? 12 : distance === 2 ? 5 : 0;
    return (index < activeIndex ? -amount : amount);
  };

  const handleShelfKey = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next = clampIndex(
        index + (event.key === "ArrowRight" ? 1 : -1),
        books.length - 1,
      );
      setFocusIndex(next);
      setKeyboardFocus(next);
      itemRefs.current[next]?.focus();
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next = event.key === "Home" ? 0 : books.length - 1;
      setFocusIndex(next);
      setKeyboardFocus(next);
      itemRefs.current[next]?.focus();
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const book = books[index];
      if (book) onSelect(book.id);
    }
  };

  return (
    <WorkspacePanel
      count={books.length}
      eyebrow="Shelf"
      span={shelf === "reading" ? 12 : 6}
      title={readingShelfLabels[shelf]}
    >
      {isLoading && books.length === 0 ? (
        <p className={styles.shelfEmpty}>Opening the library.</p>
      ) : books.length === 0 ? (
        <p className={styles.shelfEmpty}>
          {shelf === "reading"
            ? "No book open yet."
            : shelf === "want-to-read"
              ? "Nothing waiting on this shelf."
              : "Finished books will collect here."}
        </p>
      ) : (
        <ul
          aria-label={readingShelfLabels[shelf]}
          className={styles.shelfBooks}
          data-interactive={shelf === "reading" ? "volume" : "spine"}
        >
          {books.map((book, index) => {
            const isActive = activeIndex === index;
            return (
              <motion.li
                animate={
                  shouldReduceMotion
                    ? undefined
                    : {
                        opacity: 1,
                        x: spreadX(index),
                        y: isActive && shelf !== "reading" ? -8 : 0,
                      }
                }
                initial={
                  shouldReduceMotion
                    ? false
                    : { opacity: 0, y: motionDistance.enterY }
                }
                key={book.id}
                onPointerEnter={(event) => {
                  if (event.pointerType !== "mouse") return;
                  clearTimeout(leaveTimer.current);
                  setHoverIndex(index);
                }}
                onPointerLeave={(event) => {
                  if (event.pointerType !== "mouse") return;
                  clearTimeout(leaveTimer.current);
                  leaveTimer.current = setTimeout(() => {
                    setHoverIndex(null);
                  }, 80);
                }}
                style={{ zIndex: isActive ? 2 : 1 }}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : {
                        duration: motionDurations.hover,
                        ease: motionEase.out,
                      }
                }
              >
                {shelf === "reading" ? (
                  <ReadingVolume
                    book={book}
                    buttonRef={(element) => {
                      itemRefs.current[index] = element;
                    }}
                    onKeyDown={(event) => handleShelfKey(event, index)}
                    onSelect={onSelect}
                    selected={book.id === selectedBookId}
                    tabIndex={index === focusIndex ? 0 : -1}
                    onFocusVisible={() => {
                      setFocusIndex(index);
                      setKeyboardFocus(index);
                    }}
                    onBlurFocus={() => {
                      setKeyboardFocus((current) =>
                        current === index ? null : current,
                      );
                    }}
                  />
                ) : (
                  <BookSpine
                    book={book}
                    buttonRef={(element) => {
                      itemRefs.current[index] = element;
                    }}
                    lifted={isActive}
                    onKeyDown={(event) => handleShelfKey(event, index)}
                    onSelect={onSelect}
                    selected={book.id === selectedBookId}
                    tabIndex={index === focusIndex ? 0 : -1}
                    onFocusVisible={() => {
                      setFocusIndex(index);
                      setKeyboardFocus(index);
                    }}
                    onBlurFocus={() => {
                      setKeyboardFocus((current) =>
                        current === index ? null : current,
                      );
                    }}
                  />
                )}
              </motion.li>
            );
          })}
        </ul>
      )}
    </WorkspacePanel>
  );
}

function ReadingVolume({
  book,
  buttonRef,
  onBlurFocus,
  onFocusVisible,
  onKeyDown,
  onSelect,
  selected,
  tabIndex,
}: Readonly<{
  book: ReadingBook;
  buttonRef?: (element: HTMLButtonElement | null) => void;
  onBlurFocus?: () => void;
  onFocusVisible?: () => void;
  onKeyDown?: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  onSelect: (bookId: string) => void;
  selected: boolean;
  tabIndex?: number;
}>) {
  const appearance = volumeAppearance(book.title);
  const progress = bookProgress(book);
  const caption = bookStatusCaption(book);

  return (
    <button
      aria-current={selected ? "true" : undefined}
      aria-label={`${book.title} by ${book.author || "unknown author"}, page ${book.currentPage} of ${book.totalPages}`}
      className={styles.volume}
      onBlur={onBlurFocus}
      onClick={() => onSelect(book.id)}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) {
          onFocusVisible?.();
        }
      }}
      onKeyDown={onKeyDown}
      ref={buttonRef}
      style={{ "--volume-color": appearance.color } as CSSProperties}
      tabIndex={tabIndex}
      type="button"
    >
      <strong>{book.title}</strong>
      <span>{book.author || "Unknown author"}</span>
      {caption !== null ? <em>{caption}</em> : null}
      <i aria-hidden="true" className={styles.volumeProgress}>
        <b style={{ width: `${progress * 100}%` }} />
      </i>
      <small>
        {book.currentPage} / {book.totalPages}
      </small>
    </button>
  );
}

function BookSpine({
  book,
  buttonRef,
  lifted,
  onBlurFocus,
  onFocusVisible,
  onKeyDown,
  onSelect,
  selected,
  tabIndex,
}: Readonly<{
  book: ReadingBook;
  buttonRef?: (element: HTMLButtonElement | null) => void;
  lifted?: boolean;
  onBlurFocus?: () => void;
  onFocusVisible?: () => void;
  onKeyDown?: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  onSelect: (bookId: string) => void;
  selected: boolean;
  tabIndex?: number;
}>) {
  const appearance = volumeAppearance(book.title);
  const caption = bookStatusCaption(book);

  return (
    <button
      aria-current={selected ? "true" : undefined}
      aria-label={`${book.title} by ${book.author || "unknown author"}${caption === null ? "" : `, ${caption}`}`}
      className={styles.spine}
      data-lifted={lifted ? "true" : undefined}
      onBlur={onBlurFocus}
      onClick={() => onSelect(book.id)}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) {
          onFocusVisible?.();
        }
      }}
      onKeyDown={onKeyDown}
      ref={buttonRef}
      style={
        {
          "--spine-color": appearance.color,
          "--spine-height": `${appearance.height}rem`,
        } as CSSProperties
      }
      tabIndex={tabIndex}
      type="button"
    >
      <strong>{book.title}</strong>
      {caption !== null ? (
        <em className={styles.spineCaption}>{caption}</em>
      ) : null}
    </button>
  );
}

function LibraryBookDesk({
  book,
  checkInRevision,
  isSaving,
  onCheckIn,
  onEditBook,
  onMoveToShelf,
  onRemoveBook,
  onRemoveSession,
  onTimerFinish,
  prefillMinutes,
  sessions,
}: Readonly<{
  book: ReadingBook;
  checkInRevision: number;
  isSaving: boolean;
  onCheckIn: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  onEditBook: (input: ReadingBookUpdate) => Promise<void>;
  onMoveToShelf: (shelf: ReadingShelfId) => void;
  onRemoveBook: () => void;
  onRemoveSession: (session: ReadingSession) => void;
  onTimerFinish: (durationMinutes: number) => void;
  prefillMinutes: number | null;
  sessions: readonly ReadingSession[];
}>) {
  const toast = useNimbusToast();
  const currentShelf = readingShelfForStatus(book.status);
  const progress = bookProgress(book);
  const minutesInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (prefillMinutes === null || minutesInputRef.current === null) return;
    minutesInputRef.current.value = String(prefillMinutes);
    minutesInputRef.current.focus();
  }, [prefillMinutes, checkInRevision, book.id]);

  return (
    <>
      <WorkspacePanel
        actions={
          <div
            aria-label="Move book"
            className={styles.deskShelves}
            role="group"
          >
            {shelfOrder.map((shelf) => (
              <button
                aria-pressed={currentShelf === shelf}
                disabled={isSaving || currentShelf === shelf}
                key={shelf}
                onClick={() => onMoveToShelf(shelf)}
                type="button"
              >
                {readingShelfLabels[shelf]}
              </button>
            ))}
          </div>
        }
        eyebrow="Progress"
        span={12}
        title={`${book.currentPage} of ${book.totalPages} pages`}
      >
        <div className={styles.deskProgress}>
          <i aria-hidden="true" className={styles.deskProgressBar}>
            <b style={{ width: `${progress * 100}%` }} />
          </i>
          <strong>{Math.round(progress * 100)}%</strong>
        </div>
        <form
          className={styles.pagesEdit}
          onSubmit={(event) => {
            event.preventDefault();
            if (isSaving) return;
            const data = new FormData(event.currentTarget);
            const nextTotal = Number(data.get("totalPages"));
            const nextCurrent = Number(data.get("currentPage"));
            if (
              !Number.isFinite(nextTotal) ||
              !Number.isFinite(nextCurrent) ||
              nextTotal < 1
            ) {
              toast.push({
                title: "Check the page numbers",
                detail: "Total pages must be at least 1.",
                tone: "danger",
              });
              return;
            }
            void onEditBook(
              toBookUpdate(book, {
                currentPage: Math.max(0, Math.round(nextCurrent)),
                totalPages: Math.max(1, Math.round(nextTotal)),
              }),
            );
          }}
        >
          <label className={styles.formLabel}>
            Current page
            <input
              defaultValue={book.currentPage}
              key={`current:${book.id}:${book.currentPage}`}
              min={0}
              name="currentPage"
              step={1}
              type="number"
            />
          </label>
          <label className={styles.formLabel}>
            Total pages
            <input
              defaultValue={book.totalPages}
              key={`total:${book.id}:${book.totalPages}`}
              min={1}
              name="totalPages"
              required
              step={1}
              type="number"
            />
          </label>
          <button className={styles.submit} disabled={isSaving} type="submit">
            {isSaving ? "Saving" : "Update pages"}
          </button>
        </form>
      </WorkspacePanel>

      <WorkspacePanel eyebrow="Check in" span={5} title="Record reading">
        <ReadingSessionTimer
          bookId={book.id}
          disabled={isSaving}
          onFinish={onTimerFinish}
        />
        <form
          className={styles.checkIn}
          key={`${book.id}:${checkInRevision}:${book.currentPage}:${prefillMinutes ?? "none"}`}
          onSubmit={onCheckIn}
        >
          <label className={styles.formLabel}>
            Page
            <input
              defaultValue={
                book.currentPage > 0 ? book.currentPage : undefined
              }
              min={0}
              name="page"
              placeholder={
                book.totalPages > 0
                  ? `of ${book.totalPages}`
                  : "Current page"
              }
              required
              step={1}
              type="number"
            />
          </label>
          <label className={styles.formLabel}>
            Minutes
            <input
              defaultValue={prefillMinutes ?? undefined}
              min="0"
              name="durationMinutes"
              placeholder="0"
              ref={minutesInputRef}
              type="number"
            />
          </label>
          <label className={`${styles.formLabel} ${styles.wideField}`}>
            Note
            <textarea
              maxLength={1600}
              name="reflection"
              placeholder="What stayed with you?"
              rows={3}
            />
          </label>
          <button className={styles.submit} disabled={isSaving} type="submit">
            {isSaving ? "Saving" : "Record"}
          </button>
        </form>
        <button
          className={styles.removeBook}
          disabled={isSaving}
          onClick={onRemoveBook}
          type="button"
        >
          Remove from library
        </button>
      </WorkspacePanel>

      <WorkspacePanel
        count={sessions.length}
        eyebrow="Timeline"
        span={7}
        title="Recorded updates"
      >
        {sessions.length === 0 ? (
          <p className={styles.timelineEmpty}>
            Page, time, and notes from this book will collect here.
          </p>
        ) : (
          <ul className={styles.timelineList}>
            {sessions.map((session) => (
              <li key={session.id}>
                <time dateTime={session.occurredOn}>
                  {formatDate(session.occurredOn)}
                </time>
                <span>
                  {session.durationMinutes > 0
                    ? `${session.durationMinutes} min`
                    : "Note"}
                  {session.endPage !== session.startPage
                    ? ` · p. ${session.startPage}–${session.endPage}`
                    : ` · p. ${session.endPage}`}
                </span>
                {session.reflection.length > 0 ? (
                  <p>{session.reflection}</p>
                ) : null}
                <button
                  disabled={isSaving}
                  onClick={() => onRemoveSession(session)}
                  type="button"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </WorkspacePanel>
    </>
  );
}
