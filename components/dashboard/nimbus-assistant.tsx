"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  getToolName,
  isToolUIPart,
  type UIMessage,
} from "ai";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { PanelRightCloseIcon } from "@/components/icons/panel-right-close";
import { useNimbusToast } from "@/components/ui/nimbus-toast";
import {
  applyCalendarBatchProposal,
  applyCalendarProposal,
  applyClearCalendarProposal,
  applyDeleteProposal,
  applyNoteProposal,
  applyProjectProposal,
  applyRevertLastChange,
  applySectionRequestProposal,
  applyUniversityAssignmentProposal,
} from "@/lib/nimbus-assistant-apply";
import { buildNimbusOsContextPack } from "@/lib/nimbus-assistant-context";
import {
  filesToPendingImages,
  imageUrlsFromMessage,
  NIMBUS_CHAT_IMAGE_ACCEPT,
  NIMBUS_CHAT_MAX_IMAGES,
  pendingImagesToFileParts,
  revokePendingImages,
  type NimbusPendingImage,
} from "@/lib/nimbus-assistant-images";
import {
  presentAgendaSchema,
  proposeCalendarBatchSchema,
  proposeCalendarChangeSchema,
  proposeClearCalendarSchema,
  proposeDeleteSchema,
  proposeNoteChangeSchema,
  proposeProjectChangeSchema,
  proposeRevertLastChangeSchema,
  proposeSectionRequestSchema,
  proposeUniversityAssignmentSchema,
  type PresentAgenda,
  type ProposeCalendarBatch,
  type ProposeCalendarChange,
  type ProposeClearCalendar,
  type ProposeDelete,
  type ProposeNoteChange,
  type ProposeProjectChange,
  type ProposeRevertLastChange,
  type ProposeSectionRequest,
  type ProposeUniversityAssignment,
} from "@/lib/nimbus-assistant";
import { listActiveUniversityCourses } from "@/components/universe/galaxies/university/university-course-catalog";
import { useGmailBrief } from "./use-gmail-brief";
import {
  resolveNimbusAssistantMood,
  type NimbusAssistantMood,
} from "@/lib/nimbus-assistant-mood";
import { useDashboardNavigationStore } from "@/store/dashboard-navigation-store-provider";

import { NimbusPresenceAvatar } from "./nimbus-presence-avatar";
import {
  NimbusAgendaCard,
  NimbusProposalCard,
  type NimbusProposalKind,
  type ProposalCardState,
} from "./nimbus-proposal-card";
import {
  NimbusStreamingReply,
  NimbusUserBubble,
} from "./nimbus-streaming-reply";
import { useNimbusCalendar } from "./use-nimbus-calendar";
import { useNimbusNotes } from "./use-nimbus-notes";
import { useNimbusProjects } from "./use-nimbus-projects";
import { useNimbusWorkspace } from "./use-nimbus-workspace";
import styles from "./nimbus-assistant.module.css";

type ProposalState = Exclude<ProposalCardState, "drafting" | "tool-error">;

type NimbusAssistantProps = Readonly<{
  /** Admin craft: thinking orbs on long waits (brand face stays NimbusCharacter). */
  craftPresence?: boolean;
  onClose: () => void;
  ownerId: string;
}>;

const STARTER_PROMPTS = [
  "What’s on my calendar today?",
  "What should I focus on next?",
  "Capture a quick note for later",
  "I want a new section on my OS",
] as const;

function proposalStorageKey(ownerId: string) {
  return `mission-control.nimbus-assistant.proposals.v1:${ownerId}`;
}

function proposalKey(messageId: string, toolCallId: string) {
  return `${messageId}:${toolCallId}`;
}

function textFromMessage(message: UIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => ("text" in part ? part.text : ""))
    .join("")
    .trim();
}

function parseProposal(
  kind: NimbusProposalKind,
  raw: unknown,
):
  | ProposeCalendarBatch
  | ProposeCalendarChange
  | ProposeClearCalendar
  | ProposeDelete
  | ProposeProjectChange
  | ProposeNoteChange
  | ProposeSectionRequest
  | ProposeRevertLastChange
  | ProposeUniversityAssignment
  | null {
  if (kind === "calendar-batch") {
    const parsed = proposeCalendarBatchSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  if (kind === "calendar") {
    const parsed = proposeCalendarChangeSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  if (kind === "clear-calendar") {
    const parsed = proposeClearCalendarSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  if (kind === "delete") {
    const parsed = proposeDeleteSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  if (kind === "project") {
    const parsed = proposeProjectChangeSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  if (kind === "section") {
    const parsed = proposeSectionRequestSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  if (kind === "revert") {
    const parsed = proposeRevertLastChangeSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  if (kind === "university") {
    const parsed = proposeUniversityAssignmentSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  const parsed = proposeNoteChangeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function extractProposalPayload(part: {
  input?: unknown;
  output?: unknown;
}): unknown {
  const output = part.output;
  if (typeof output === "object" && output !== null) {
    if ("proposal" in output) {
      return (output as { proposal: unknown }).proposal;
    }
    if ("events" in output && "summary" in output) {
      return output;
    }
    if ("items" in output && "summary" in output) {
      return output;
    }
    if ("action" in output && "summary" in output) {
      return output;
    }
    if ("sectionName" in output && "summary" in output) {
      return output;
    }
    if ("summary" in output && Object.keys(output).length <= 2) {
      return output;
    }
  }
  const input = part.input;
  if (typeof input === "object" && input !== null) {
    if (
      "events" in input ||
      "items" in input ||
      "action" in input ||
      "sectionName" in input ||
      ("summary" in input && !("title" in input))
    ) {
      return input;
    }
  }
  return null;
}

export function NimbusAssistant({
  craftPresence = false,
  onClose,
  ownerId,
}: NimbusAssistantProps) {
  const section = useDashboardNavigationStore((state) => state.section);
  const { records } = useNimbusCalendar();
  const { projects } = useNimbusProjects();
  const { notes } = useNimbusNotes();
  const { workspace } = useNimbusWorkspace();
  const { brief: emailBrief } = useGmailBrief();
  const universityCourses = useMemo(
    () =>
      listActiveUniversityCourses().map((course) => ({
        id: course.id,
        name: course.displayName || course.name,
      })),
    [],
  );
  const toast = useNimbusToast();
  const [input, setInput] = useState("");
  const [proposalStates, setProposalStates] = useState<
    Record<string, ProposalState>
  >({});
  const [applyErrors, setApplyErrors] = useState<Record<string, string>>({});
  const [introExiting, setIntroExiting] = useState(false);
  const [moodFlash, setMoodFlash] = useState<NimbusAssistantMood | null>(
    null,
  );
  const [pendingImages, setPendingImages] = useState<NimbusPendingImage[]>(
    [],
  );
  const [attachError, setAttachError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const moodFlashTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const dragDepthRef = useRef(0);
  const contextRef = useRef(
    buildNimbusOsContextPack({
      calendar: records,
      currentSection: section,
      emailBrief,
      notes,
      projects,
      universityCourses,
      workspace,
    }),
  );

  contextRef.current = buildNimbusOsContextPack({
    calendar: records,
    currentSection: section,
    emailBrief,
    notes,
    projects,
    universityCourses,
    workspace,
  });

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(proposalStorageKey(ownerId));
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null) return;
      setProposalStates(parsed as Record<string, ProposalState>);
    } catch {
      // Ignore storage failures.
    }
  }, [ownerId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        proposalStorageKey(ownerId),
        JSON.stringify(proposalStates),
      );
    } catch {
      // Ignore storage failures.
    }
  }, [ownerId, proposalStates]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/nimbus/chat",
        prepareSendMessagesRequest: ({ id, messages }) => ({
          body: {
            context: contextRef.current,
            id,
            messages,
          },
        }),
      }),
    [],
  );

  const { messages, sendMessage, status, error, clearError } = useChat({
    id: `nimbus-chat:${ownerId}`,
    transport,
  });

  const busy = status === "submitted" || status === "streaming";
  const hasConversation = messages.length > 0;
  const showIntro = !hasConversation && !introExiting;
  const lastMessage = messages[messages.length - 1];
  const waitingForAssistant =
    busy && (messages.length === 0 || lastMessage?.role === "user");

  const draftingTool = useMemo(() => {
    if (!lastMessage || lastMessage.role !== "assistant") return false;
    return lastMessage.parts.some((part) => {
      if (!isToolUIPart(part)) return false;
      return (
        part.state === "input-streaming" || part.state === "input-available"
      );
    });
  }, [lastMessage]);

  const flashMood = (mood: NimbusAssistantMood, ms: number) => {
    if (moodFlashTimerRef.current !== null) {
      window.clearTimeout(moodFlashTimerRef.current);
    }
    setMoodFlash(mood);
    moodFlashTimerRef.current = window.setTimeout(() => {
      setMoodFlash(null);
      moodFlashTimerRef.current = null;
    }, ms);
  };

  useEffect(() => {
    return () => {
      if (moodFlashTimerRef.current !== null) {
        window.clearTimeout(moodFlashTimerRef.current);
      }
      revokePendingImages(pendingImages);
    };
    // Only revoke on unmount; pendingImages tracked via closure at teardown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addImageFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    const { error, images } = await filesToPendingImages(
      files,
      pendingImages.length,
    );
    if (error) setAttachError(error);
    else setAttachError(null);
    if (images.length > 0) {
      setPendingImages((current) =>
        [...current, ...images].slice(0, NIMBUS_CHAT_MAX_IMAGES),
      );
    }
  };

  const removePendingImage = (id: string) => {
    setPendingImages((current) => {
      const target = current.find((image) => image.id === id);
      if (target) revokePendingImages([target]);
      return current.filter((image) => image.id !== id);
    });
    setAttachError(null);
  };

  const onDragEnter = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  };

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    if (busy) return;
    void addImageFiles(event.dataTransfer.files);
  };

  const onPaste = (event: ClipboardEvent<HTMLElement>) => {
    if (busy) return;
    const items = event.clipboardData?.items;
    if (!items || items.length === 0) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
      const file = item.getAsFile();
      if (file) files.push(file);
    }
    if (files.length === 0) return;
    event.preventDefault();
    void addImageFiles(files);
  };

  useEffect(() => {
    if (error) flashMood("surprised", 1_400);
    // flashMood is stable enough for this trigger
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  const mood = resolveNimbusAssistantMood({
    busy,
    draftingTool,
    flash: moodFlash,
    hasConversation,
    showIntro,
  });

  useEffect(() => {
    if (!hasConversation) {
      setIntroExiting(false);
    }
  }, [hasConversation]);

  const streamFollowKey = useMemo(() => {
    if (!lastMessage) return `${status}:0`;
    return `${status}:${lastMessage.id}:${textFromMessage(lastMessage).length}:${lastMessage.parts.length}`;
  }, [lastMessage, status]);

  const scrollToBottomIfStuck = () => {
    const node = scrollRef.current;
    if (!node || !stickToBottomRef.current) return;
    node.scrollTop = node.scrollHeight;
  };

  useEffect(() => {
    if (!hasConversation) return;
    scrollToBottomIfStuck();
  }, [hasConversation, streamFollowKey, waitingForAssistant]);

  useEffect(() => {
    if (!busy || !hasConversation) return;
    let frame = 0;
    const tick = () => {
      scrollToBottomIfStuck();
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [busy, hasConversation]);

  useEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.style.height = "0px";
    const next = Math.min(Math.max(node.scrollHeight, 38), 160);
    node.style.height = `${next}px`;
  }, [input]);

  const focusComposer = () => {
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  useEffect(() => {
    if (status === "ready") focusComposer();
  }, [status]);

  const submitText = (text: string, images: NimbusPendingImage[] = []) => {
    stickToBottomRef.current = true;
    const trimmed = text.trim();
    const hasImages = images.length > 0;
    if ((!trimmed && !hasImages) || busy) return;
    clearError();
    setInput("");
    setAttachError(null);
    if (!hasConversation) {
      setIntroExiting(true);
    }
    flashMood("listening", 420);
    if (hasImages) {
      void sendMessage({
        files: pendingImagesToFileParts(images),
        // No premade import prompt — image alone is enough; optional user text stays.
        text: trimmed,
      });
      revokePendingImages(images);
      setPendingImages([]);
      focusComposer();
      return;
    }
    void sendMessage({ text: trimmed });
    focusComposer();
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitText(input, pendingImages);
  };

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    submitText(input, pendingImages);
  };

  const canSend = !busy && (input.trim().length > 0 || pendingImages.length > 0);

  const setProposalState = (key: string, next: ProposalState) => {
    setProposalStates((current) => ({ ...current, [key]: next }));
  };

  const approveProposal = (
    key: string,
    kind: NimbusProposalKind,
    raw: unknown,
  ) => {
    void (async () => {
      flashMood("focused", 2_400);
      try {
        let result;
        if (kind === "calendar-batch") {
          result = applyCalendarBatchProposal(
            proposeCalendarBatchSchema.parse(raw),
          );
        } else if (kind === "calendar") {
          result = applyCalendarProposal(
            proposeCalendarChangeSchema.parse(raw),
          );
        } else if (kind === "clear-calendar") {
          result = applyClearCalendarProposal(
            proposeClearCalendarSchema.parse(raw),
          );
        } else if (kind === "delete") {
          result = applyDeleteProposal(proposeDeleteSchema.parse(raw));
        } else if (kind === "project") {
          result = applyProjectProposal(proposeProjectChangeSchema.parse(raw));
        } else if (kind === "section") {
          result = await applySectionRequestProposal(
            proposeSectionRequestSchema.parse(raw),
          );
        } else if (kind === "revert") {
          result = applyRevertLastChange(
            proposeRevertLastChangeSchema.parse(raw),
          );
        } else if (kind === "university") {
          result = await applyUniversityAssignmentProposal(
            proposeUniversityAssignmentSchema.parse(raw),
          );
        } else {
          result = applyNoteProposal(proposeNoteChangeSchema.parse(raw));
        }
        setProposalState(key, "applied");
        setApplyErrors((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
        flashMood("celebrating", 1_800);
        toast.push({
          detail: result.detail,
          title: result.title,
          tone: "success",
        });
      } catch (caught: unknown) {
        const message =
          caught instanceof Error ? caught.message : "Could not apply.";
        setProposalState(key, "error");
        setApplyErrors((current) => ({ ...current, [key]: message }));
        flashMood("surprised", 1_400);
        toast.push({
          detail: message,
          title: "Nimbus couldn’t apply that",
          tone: "danger",
        });
      }
    })();
  };

  const parseAgenda = (raw: unknown): PresentAgenda | null => {
    const parsed = presentAgendaSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  };

  const extractAgendaPayload = (part: {
    input?: unknown;
    output?: unknown;
  }): unknown => {
    const output = part.output;
    if (typeof output === "object" && output !== null) {
      if ("agenda" in output) return (output as { agenda: unknown }).agenda;
      if ("heading" in output && "items" in output) return output;
    }
    const input = part.input;
    if (
      typeof input === "object" &&
      input !== null &&
      "heading" in input &&
      "items" in input
    ) {
      return input;
    }
    return null;
  };

  const renderProposalParts = (message: UIMessage): ReactNode[] => {
    const nodes: ReactNode[] = [];
    message.parts.forEach((part, index) => {
      if (!isToolUIPart(part)) return;
      const toolName = getToolName(part);
      const toolCallId =
        "toolCallId" in part && typeof part.toolCallId === "string"
          ? part.toolCallId
          : `${message.id}-${index}`;
      const key = proposalKey(message.id, toolCallId);

      if (toolName === "presentAgenda") {
        if (
          part.state === "input-streaming" ||
          part.state === "input-available"
        ) {
          nodes.push(<NimbusAgendaCard agenda={null} drafting key={key} />);
          return;
        }
        if (part.state === "output-error") {
          const salvaged = parseAgenda(
            extractAgendaPayload({
              input: "input" in part ? part.input : undefined,
              output: "output" in part ? part.output : undefined,
            }),
          );
          if (salvaged) {
            nodes.push(<NimbusAgendaCard agenda={salvaged} key={key} />);
          }
          return;
        }
        if (part.state !== "output-available") return;
        const agenda = parseAgenda(
          extractAgendaPayload({
            input: "input" in part ? part.input : undefined,
            output: part.output,
          }),
        );
        if (agenda) {
          nodes.push(<NimbusAgendaCard agenda={agenda} key={key} />);
        }
        return;
      }

      if (
        toolName !== "proposeCalendarChange" &&
        toolName !== "proposeCalendarBatch" &&
        toolName !== "proposeClearCalendar" &&
        toolName !== "proposeDelete" &&
        toolName !== "proposeProjectChange" &&
        toolName !== "proposeNoteChange" &&
        toolName !== "proposeSectionRequest" &&
        toolName !== "proposeRevertLastChange" &&
        toolName !== "proposeUniversityAssignment"
      ) {
        return;
      }
      const kind: NimbusProposalKind =
        toolName === "proposeCalendarBatch"
          ? "calendar-batch"
          : toolName === "proposeCalendarChange"
            ? "calendar"
            : toolName === "proposeClearCalendar"
              ? "clear-calendar"
              : toolName === "proposeDelete"
                ? "delete"
                : toolName === "proposeProjectChange"
                  ? "project"
                  : toolName === "proposeSectionRequest"
                    ? "section"
                    : toolName === "proposeRevertLastChange"
                      ? "revert"
                      : toolName === "proposeUniversityAssignment"
                        ? "university"
                        : "note";

      if (
        part.state === "input-streaming" ||
        part.state === "input-available"
      ) {
        nodes.push(
          <NimbusProposalCard
            key={key}
            kind={kind}
            onApprove={() => undefined}
            onReject={() => undefined}
            proposal={null}
            state="drafting"
            summary="Drafting proposal…"
          />,
        );
        return;
      }

      if (part.state === "output-error") {
        const salvaged = parseProposal(
          kind,
          extractProposalPayload({
            input: "input" in part ? part.input : undefined,
            output: "output" in part ? part.output : undefined,
          }),
        );
        if (salvaged) {
          const state = proposalStates[key] ?? "pending";
          nodes.push(
            <NimbusProposalCard
              errorMessage={applyErrors[key]}
              key={key}
              kind={kind}
              onApprove={() => approveProposal(key, kind, salvaged)}
              onReject={() => setProposalState(key, "rejected")}
              proposal={salvaged}
              state={state}
              summary={salvaged.summary}
            />,
          );
          return;
        }
        nodes.push(
          <NimbusProposalCard
            errorMessage={
              "errorText" in part && typeof part.errorText === "string"
                ? part.errorText
                : "Proposal failed."
            }
            key={key}
            kind={kind}
            onApprove={() => undefined}
            onReject={() => undefined}
            proposal={null}
            state="tool-error"
            summary="Proposal failed"
          />,
        );
        return;
      }

      if (part.state !== "output-available") return;

      const proposal = parseProposal(
        kind,
        extractProposalPayload({
          input: "input" in part ? part.input : undefined,
          output: part.output,
        }),
      );
      if (!proposal) {
        nodes.push(
          <NimbusProposalCard
            errorMessage="Incomplete proposal payload."
            key={key}
            kind={kind}
            onApprove={() => undefined}
            onReject={() => undefined}
            proposal={null}
            state="tool-error"
            summary="Invalid proposal"
          />,
        );
        return;
      }
      const state = proposalStates[key] ?? "pending";
      nodes.push(
        <NimbusProposalCard
          errorMessage={applyErrors[key]}
          key={key}
          kind={kind}
          onApprove={() => approveProposal(key, kind, proposal)}
          onReject={() => setProposalState(key, "rejected")}
          proposal={proposal}
          state={state}
          summary={proposal.summary}
        />,
      );
    });
    return nodes;
  };

  return (
    <section
      aria-label="Nimbus"
      className={styles.panel}
      data-mode={showIntro ? "intro" : "chat"}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onPaste={onPaste}
    >
      <header
        className={styles.head}
        data-compact={showIntro ? "true" : undefined}
      >
        {!showIntro ? (
          <>
            <div className={styles.moodFace} data-mood={mood}>
              <NimbusPresenceAvatar
                craftPresence={craftPresence}
                height={36}
                mood={mood}
                showThinkingOrbs={craftPresence && busy}
              />
            </div>
            <div className={styles.titleBlock}>
              <h2 className={styles.title}>Nimbus</h2>
              <p className={styles.subtitle}>Your personal OS assistant</p>
            </div>
          </>
        ) : (
          <div className={styles.titleSpacer} />
        )}
        <button
          aria-label="Collapse Nimbus"
          className={`mc-press ${styles.collapseButton}`}
          onClick={onClose}
          type="button"
        >
          <PanelRightCloseIcon className="mc-animated-icon" size={16} />
        </button>
      </header>

      <div className={styles.stage}>
        <div
          aria-hidden={!showIntro}
          className={styles.intro}
          data-visible={showIntro ? "true" : "false"}
          inert={!showIntro ? true : undefined}
        >
          <div className={styles.moodFaceIntro} data-mood={mood}>
            <NimbusPresenceAvatar
              craftPresence={craftPresence}
              height={128}
              mood={mood}
              shadow
              showThinkingOrbs={craftPresence && busy}
            />
          </div>
          <p className={styles.introTitle}>Nimbus</p>
          <p className={styles.introLead}>Ready to respond</p>
          <div className={styles.starters}>
            {STARTER_PROMPTS.map((prompt) => (
              <button
                className={styles.starter}
                key={prompt}
                onClick={() => submitText(prompt)}
                type="button"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        <div
          aria-hidden={showIntro}
          className={`scroll-line ${styles.scroll}`}
          data-visible={showIntro ? "false" : "true"}
          onScroll={(event) => {
            const node = event.currentTarget;
            const distance =
              node.scrollHeight - node.scrollTop - node.clientHeight;
            stickToBottomRef.current = distance < 72;
          }}
          ref={scrollRef}
        >
          {messages.map((message, index) => {
            const text = textFromMessage(message);
            const isLast = index === messages.length - 1;
            const streamingThis =
              busy && isLast && message.role === "assistant";

            if (message.role === "user") {
              return (
                <div
                  className={styles.bubble}
                  data-role="user"
                  key={message.id}
                >
                  <NimbusUserBubble
                    imageUrls={imageUrlsFromMessage(message)}
                    text={text}
                  />
                </div>
              );
            }

            const proposals = renderProposalParts(message);
            return (
              <div
                className={styles.bubble}
                data-role="assistant"
                key={message.id}
              >
                {(text || streamingThis) ? (
                  <NimbusStreamingReply
                    isStreaming={streamingThis}
                    text={text}
                  />
                ) : null}
                {proposals}
              </div>
            );
          })}

          {waitingForAssistant ? (
            <div className={styles.bubble} data-role="assistant">
              <NimbusStreamingReply isStreaming text="" />
            </div>
          ) : null}

          {error ? (
            <p className={styles.statusLine}>
              {/free tier|restricted|no_providers|access to this model/i.test(
                error.message,
              )
                ? "Nimbus hiccuped on the model — try that again in a moment."
                : error.message || "Nimbus could not answer."}
            </p>
          ) : null}
        </div>
      </div>

      <form className={styles.composer} onSubmit={onSubmit}>
        <div
          className={styles.composerShell}
          data-dragging={dragging ? "true" : undefined}
        >
          {dragging ? (
            <div className={styles.dropHint}>Drop image to attach</div>
          ) : null}

          {pendingImages.length > 0 ? (
            <div className={styles.attachRow}>
              {pendingImages.map((image) => (
                <div className={styles.attachThumb} key={image.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img alt={image.name} src={image.previewUrl} />
                  <button
                    aria-label={`Remove ${image.name}`}
                    className={styles.attachRemove}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      removePendingImage(image.id);
                    }}
                    type="button"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          <div className={styles.composerRow}>
            <input
              accept={NIMBUS_CHAT_IMAGE_ACCEPT}
              className={styles.fileInput}
              disabled={busy}
              multiple
              onChange={(event) => {
                const files = event.target.files;
                if (files) void addImageFiles(files);
                event.target.value = "";
              }}
              ref={fileInputRef}
              type="file"
            />
            <button
              aria-label="Attach image"
              className={styles.attachButton}
              disabled={busy || pendingImages.length >= NIMBUS_CHAT_MAX_IMAGES}
              onClick={() => fileInputRef.current?.click()}
              type="button"
            >
              <svg
                aria-hidden
                fill="none"
                height={16}
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
                width={16}
              >
                <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </button>
            <textarea
              aria-label="Message Nimbus"
              className={styles.input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onComposerKeyDown}
              onPaste={onPaste}
              placeholder="Ask Nimbus…"
              ref={inputRef}
              rows={1}
              value={input}
            />
            <button
              className={styles.send}
              disabled={!canSend}
              type="submit"
            >
              Send
            </button>
          </div>

          {attachError ? (
            <p className={styles.attachError}>{attachError}</p>
          ) : null}
        </div>
      </form>
    </section>
  );
}
