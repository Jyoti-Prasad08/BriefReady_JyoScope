"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildBrief, type DeliverablesChecklist } from "@/lib/core/briefBuilder";
import { normalizeFieldEdit, TBC } from "@/lib/core/briefText";
import { decodeClientReplyFragment } from "@/lib/core/clientLink";
import { DEFAULT_LOCALE, isLocale, t, type Locale } from "@/lib/core/i18n";
import { applyOptionPick } from "@/lib/core/optionReply";
import { assertSafetyInvariants } from "@/lib/core/invariants";
import { resolveConflictAction } from "@/lib/core/ledger";
import {
  maskWithOffsetMap,
  parseNamesToHide,
  projectMaskedSpanToRaw,
  type OffsetSegment,
} from "@/lib/core/privacy";
import { DECISION_RUBRIC } from "@/lib/core/rubric";
import { analyzeDeterministic } from "@/lib/core/trackA";
import type { BlockedProposalEntry } from "@/lib/core/verifier";
import type { WhatsAppCleanResult } from "@/lib/core/whatsapp";
import { buildDemoBriefIndex } from "@/lib/demoWorkspace";
import { formatFallbackBadgeText, formatProviderLabel } from "@/lib/displayLabels";
import type {
  AudioTranscriptSegment,
  ImageRegion,
} from "@/lib/mediaAnchors";
import type {
  DecisionKey,
  DraftQuestion,
  RequirementStatus,
  ScopeLedger,
  UserDraft,
  VerifiedRequirement,
  WorkflowMode,
} from "@/lib/schemas";
import {
  clearSavedDraft,
  createBriefEntry,
  createEmptyWorkspaceDraft,
  createNewBrief,
  deleteBrief,
  getActiveBrief,
  importBriefIntoIndex,
  loadBriefIndex,
  loadPrivacyPrefs,
  renameBrief,
  saveBriefIndex,
  savePrivacyPrefs,
  serializeBriefExport,
  switchActiveBrief,
  updateActiveBriefSnapshot,
  type BriefIndex,
  type ClientRelayCredentials,
  type CustomChecklistItem,
  type SignOffPreferences,
  type StoredBriefEntry,
  type StoredWorkspaceDraft,
} from "@/lib/storage/drafts";
import { AuditTabs, type AuditTabId } from "./AuditTabs";
import {
  InputComposer,
  SAMPLE_PRESETS,
  type ProjectTypeChoice,
} from "./InputComposer";
import { copyWithFallback, ManualCopyModal } from "./ManualCopyModal";
import { QuoteAuditModal } from "./QuoteAuditModal";
import { ThemeToggle } from "./ThemeToggle";
import {
  ReplyLoopModal,
  type ReconcilePreviewPayload,
  type ReplyModalMode,
} from "./ReplyLoopModal";
import { VerbatimPane } from "./VerbatimPane";
import { WorkspaceTour } from "./WorkspaceTour";

type AnalysisMode =
  | "idle"
  | "trackA_only"
  | "hybrid_verified"
  | "deterministic_fallback";

interface WorkspaceSnapshot {
  rawText: string;
  analyzedRawText: string | null;
  projectTypeChoice: ProjectTypeChoice;
  workflowMode: WorkflowMode;
  simulateOutage: boolean;
  analysisMode: AnalysisMode;
  fallbackReason: string | null;
  promptInjectionDetected: boolean;
  ledger: ScopeLedger | null;
  apiLedger: ScopeLedger | null;
  draft: UserDraft | null;
  checkedChecklistIds: string[];
  removedChecklistIds: string[];
  customChecklistItems: CustomChecklistItem[];
  questionTone: "chat" | "email";
  signOffOptions: SignOffPreferences;
}

const DEFAULT_SIGNOFF_OPTIONS: SignOffPreferences = {
  includeExcluded: true,
  includeRevisions: false,
  revisionsCount: 2,
  projectTitle: "",
};

const MAX_UNDO_STEPS = 10;
const LOCALE_STORAGE_KEY = "briefready:v3:locale";
const TOUR_DISMISSED_KEY = "briefready:v3:tour_dismissed";
const NO_SAVE_SESSION_KEY = "briefready:v3:no_save_session";
const AI_PREVIEW_SESSION_KEY = "briefready:v3:ai_send_preview_confirmed";

function restoreRawPlaceholdersInSummary(
  summary: string,
  segments: OffsetSegment[],
  rawSource: string
): string {
  let out = summary;
  for (const seg of segments) {
    if (seg.isPii && seg.placeholder && out.includes(seg.placeholder)) {
      out = out.split(seg.placeholder).join(rawSource.slice(seg.rawStart, seg.rawEnd));
    }
  }
  return out;
}

function projectTurnRequirementsToRaw(
  requirements: VerifiedRequirement[],
  turnId: number,
  rawSource: string,
  segments: OffsetSegment[]
): VerifiedRequirement[] {
  return requirements.map((req) => {
    if (req.origin_turn_id !== turnId || !req.span) {
      return req;
    }
    const proj = projectMaskedSpanToRaw(
      segments,
      req.span.startChar,
      req.span.endChar
    );
    const rawSlice = rawSource.slice(proj.startChar, proj.endChar);
    const nextSummary = proj.touchesPii
      ? restoreRawPlaceholdersInSummary(req.summary, segments, rawSource)
      : req.summary;
    return {
      ...req,
      summary: nextSummary,
      evidence_quote: rawSlice,
      span: { startChar: proj.startChar, endChar: proj.endChar },
    };
  });
}

function projectInitialServerLedgerToRaw(
  serverLedger: ScopeLedger,
  rawText: string,
  maskedText: string,
  segments: OffsetSegment[]
): ScopeLedger {
  const projectedReqs = projectTurnRequirementsToRaw(
    serverLedger.requirements,
    0,
    rawText,
    segments
  );
  return {
    ...serverLedger,
    turns: serverLedger.turns.map((t) =>
      t.turn_id === 0
        ? { ...t, raw_source: rawText, masked_source: maskedText }
        : t
    ),
    requirements: projectedReqs,
  };
}

export function Workspace() {
  const [hydrated, setHydrated] = useState(false);
  const [corruptRecovered, setCorruptRecovered] = useState(false);
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);

  const [rawText, setRawText] = useState("");
  const [analyzedRawText, setAnalyzedRawText] = useState<string | null>(null);
  const [projectTypeChoice, setProjectTypeChoice] =
    useState<ProjectTypeChoice>("auto");
  const [workflowMode, setWorkflowMode] = useState<WorkflowMode>("new_project");
  const [simulateOutage, setSimulateOutage] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>("idle");
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [aiProvider, setAiProvider] = useState<"gemini" | "groq" | null>(null);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);
  const [promptInjectionDetected, setPromptInjectionDetected] = useState(false);
  const [blockedByCode, setBlockedByCode] = useState<BlockedProposalEntry[]>(
    []
  );

  const [ledger, setLedger] = useState<ScopeLedger | null>(null);
  const [apiLedger, setApiLedger] = useState<ScopeLedger | null>(null);
  const [draft, setDraft] = useState<UserDraft | null>(null);

  const [checkedChecklistIds, setCheckedChecklistIds] = useState<string[]>([]);
  const [removedChecklistIds, setRemovedChecklistIds] = useState<string[]>([]);
  const [customChecklistItems, setCustomChecklistItems] = useState<
    CustomChecklistItem[]
  >([]);
  const [questionTone, setQuestionTone] = useState<"chat" | "email">("chat");
  const [signOffOptions, setSignOffOptions] = useState<SignOffPreferences>(
    DEFAULT_SIGNOFF_OPTIONS
  );
  const [clientRelay, setClientRelay] = useState<ClientRelayCredentials | null>(
    null
  );

  const [activeTab, setActiveTab] = useState<AuditTabId>("audit");
  const [selectedRequirementId, setSelectedRequirementId] = useState<
    string | null
  >(null);
  const [mobileShowOriginal, setMobileShowOriginal] = useState(false);

  const [replyModalOpen, setReplyModalOpen] = useState(false);
  const [replyModalMode, setReplyModalMode] = useState<ReplyModalMode>("diff");
  const [prefilledReplyText, setPrefilledReplyText] = useState<string | null>(
    null
  );
  const [replyLoadedFromLink, setReplyLoadedFromLink] = useState(false);
  const [scopeLocked, setScopeLocked] = useState(false);
  const [demoFollowUpText, setDemoFollowUpText] = useState<string | null>(null);
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [manualCopyText, setManualCopyText] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<WorkspaceSnapshot[]>([]);

  const [briefIndex, setBriefIndex] = useState<BriefIndex | null>(null);
  const briefIndexRef = useRef<BriefIndex | null>(null);
  const [briefsDrawerOpen, setBriefsDrawerOpen] = useState(false);
  const [renamingBriefId, setRenamingBriefId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [demoToolsOpen, setDemoToolsOpen] = useState(false);
  const [mobileComposerExpanded, setMobileComposerExpanded] = useState(true);
  const [clearMediaToken, setClearMediaToken] = useState(0);

  const [dontSaveOnDevice, setDontSaveOnDevice] = useState(false);
  const [autoClearDays, setAutoClearDays] = useState<number | null>(null);
  const [expiredPurgedNotice, setExpiredPurgedNotice] = useState(false);
  const [namesToHideText, setNamesToHideText] = useState("");
  const [aiPreviewConfirmed, setAiPreviewConfirmed] = useState(false);
  const [pendingAiAnalyze, setPendingAiAnalyze] = useState<{
    targetRaw: string;
    effectiveOutage: boolean;
  } | null>(null);

  const [audioSegments, setAudioSegments] = useState<AudioTranscriptSegment[]>([]);
  const [imageRegions, setImageRegions] = useState<ImageRegion[]>([]);
  const [highlightedImageRegion, setHighlightedImageRegion] =
    useState<ImageRegion | null>(null);
  const [audioJumpRequest, setAudioJumpRequest] = useState<{
    startSec: number;
    nonce: number;
  } | null>(null);

  const analyzeSeqRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (retryAfterSeconds <= 0) return;
    const interval = window.setInterval(() => {
      setRetryAfterSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [retryAfterSeconds]);

  useEffect(() => {
    if (!demoToolsOpen || tourOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDemoToolsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [demoToolsOpen, tourOpen]);

  const applyDraftSnapshot = useCallback((d: StoredWorkspaceDraft) => {
    setRawText(d.rawText);
    setAnalyzedRawText(d.analyzedRawText);
    setProjectTypeChoice(d.projectTypeChoice);
    setWorkflowMode(d.workflowMode ?? d.ledger?.workflow_mode ?? "new_project");
    setSimulateOutage(d.simulateOutage);
    setAnalysisMode(d.analysisMode);
    setFallbackReason(d.fallbackReason);
    setRetryAfterSeconds(0);
    setPromptInjectionDetected(d.promptInjectionDetected);
    setLedger(d.ledger);
    setApiLedger(d.apiLedger ?? d.ledger);
    setDraft(d.draft);
    setQuestionTone(d.questionTone);
    setCheckedChecklistIds(d.checkedChecklistIds);
    setRemovedChecklistIds(d.removedChecklistIds);
    setCustomChecklistItems(d.customChecklistItems);
    setSignOffOptions(d.signOffOptions);
    setClientRelay(d.clientRelay ?? null);
    setSelectedRequirementId(null);
    setUndoStack([]);
    setBlockedByCode([]);
    setScopeLocked(Boolean(d.scopeLocked));
    setDemoFollowUpText(d.demoFollowUpText ?? null);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 2600);
  }, []);

  const consumeReplyHash = useCallback(
    (hash: string) => {
      if (!hash.startsWith("#reply=")) return;
      const decoded = decodeClientReplyFragment(hash);
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search
      );
      if (decoded.ok) {
        setPrefilledReplyText(decoded.replyCode);
        setReplyLoadedFromLink(true);
        setReplyModalMode("diff");
        setReplyModalOpen(true);
      } else {
        showToast(decoded.error);
      }
    },
    [showToast]
  );

  const ensureTourPreviewContent = useCallback(
    (
      currentRaw: string,
      currentType: ProjectTypeChoice,
      currentLedger: ScopeLedger | null
    ) => {
      if (currentLedger) return;
      const sample = SAMPLE_PRESETS[1];
      const targetRaw = currentRaw.trim() ? currentRaw : sample.text;
      const targetTypeChoice = currentRaw.trim()
        ? currentType
        : sample.projectType;
      const overrideType =
        targetTypeChoice === "auto" ? undefined : targetTypeChoice;

      const maskRes = maskWithOffsetMap(targetRaw);
      const localTrackA = analyzeDeterministic(targetRaw, {
        projectType: overrideType,
        maskedSource: maskRes.maskedText,
      });
      const maskedTrackA = analyzeDeterministic(maskRes.maskedText, {
        projectType: overrideType,
        maskedSource: maskRes.maskedText,
      });
      const localBuilt = buildBrief(localTrackA.ledger);
      assertSafetyInvariants(localTrackA.ledger, localBuilt.draft);

      const firstSpannedReq = localTrackA.ledger.requirements.find(
        (r) => r.span !== null
      );

      setRawText(targetRaw);
      setProjectTypeChoice(targetTypeChoice);
      setLedger(localTrackA.ledger);
      setApiLedger(maskedTrackA.ledger);
      setDraft(localBuilt.draft);
      setAnalyzedRawText(targetRaw);
      setAnalysisMode("deterministic_fallback");
      setFallbackReason("tour_preview");
      setPromptInjectionDetected(false);
      setBlockedByCode([]);
      setSelectedRequirementId(firstSpannedReq?.id ?? null);
      setCheckedChecklistIds([]);
      setRemovedChecklistIds([]);
      setClientRelay(null);
    },
    []
  );

  const handleTourStepChange = useCallback((nextStep: number) => {
    setTourStep(nextStep);
    if (nextStep === 0) {
      setMobileShowOriginal(true);
      setActiveTab("audit");
      setDemoToolsOpen(false);
    } else if (nextStep === 1) {
      setMobileShowOriginal(false);
      setActiveTab("brief");
      setDemoToolsOpen(false);
    } else if (nextStep === 4) {
      setMobileShowOriginal(false);
      setActiveTab("audit");
      setDemoToolsOpen(true);
    } else {
      setMobileShowOriginal(false);
      setActiveTab("audit");
      setDemoToolsOpen(false);
    }
  }, []);

  const handleStartTour = useCallback(() => {
    try {
      window.sessionStorage.removeItem(TOUR_DISMISSED_KEY);
    } catch {
      // Ignore storage errors
    }
    ensureTourPreviewContent(rawText, projectTypeChoice, ledger);
    handleTourStepChange(0);
    setTourOpen(true);
  }, [ensureTourPreviewContent, handleTourStepChange, ledger, projectTypeChoice, rawText]);

  const handleDismissTour = useCallback(() => {
    setTourOpen(false);
    setMobileShowOriginal(false);
    setDemoToolsOpen(false);
    try {
      window.sessionStorage.setItem(TOUR_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Rehydrate versioned multi-brief localStorage safely on mount + handle #reply= hash + ?tour=1
  useEffect(() => {
    const timer = window.setTimeout(() => {
      let noSaveSession = false;
      let previewDone = false;
      try {
        noSaveSession =
          window.sessionStorage.getItem(NO_SAVE_SESSION_KEY) === "1";
        previewDone =
          window.sessionStorage.getItem(AI_PREVIEW_SESSION_KEY) === "1";
      } catch {
        // Ignore storage errors
      }
      setDontSaveOnDevice(noSaveSession);
      setAiPreviewConfirmed(previewDone);

      const privacyPrefs = loadPrivacyPrefs();
      setAutoClearDays(privacyPrefs.autoClearDays);

      let activeIndex: BriefIndex;
      if (noSaveSession) {
        clearSavedDraft();
        const entry = createBriefEntry(createEmptyWorkspaceDraft(), "Brief 1");
        activeIndex = { version: 3, activeId: entry.id, briefs: [entry] };
      } else {
        const loaded = loadBriefIndex();
        if (loaded.corruptRecovered) {
          setCorruptRecovered(true);
        }
        if (loaded.expiredPurged) {
          setExpiredPurgedNotice(true);
        }
        activeIndex = loaded.index;
      }

      briefIndexRef.current = activeIndex;
      setBriefIndex(activeIndex);
      const active = getActiveBrief(activeIndex);
      applyDraftSnapshot(active.snapshot);
      try {
        const storedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
        if (isLocale(storedLocale)) {
          setLocale(storedLocale);
        }
      } catch {
        // Ignore storage errors
      }
      setHydrated(true);

      const params = new URLSearchParams(window.location.search);
      const wantsTour = params.get("tour") === "1";
      if (wantsTour) {
        params.delete("tour");
        const nextQuery = params.toString();
        const cleanUrl =
          window.location.pathname +
          (nextQuery ? `?${nextQuery}` : "") +
          window.location.hash;
        window.history.replaceState(null, "", cleanUrl);

        let dismissed = false;
        try {
          dismissed = window.sessionStorage.getItem(TOUR_DISMISSED_KEY) === "1";
        } catch {
          // Ignore storage errors
        }
        if (!dismissed) {
          ensureTourPreviewContent(
            active.snapshot.rawText,
            active.snapshot.projectTypeChoice,
            active.snapshot.ledger
          );
          setTourStep(0);
          setMobileShowOriginal(true);
          setActiveTab("audit");
          setTourOpen(true);
        }
      }

      if (window.location.hash.startsWith("#reply=")) {
        consumeReplyHash(window.location.hash);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [applyDraftSnapshot, consumeReplyHash, ensureTourPreviewContent]);

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash.startsWith("#reply=")) {
        consumeReplyHash(window.location.hash);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [consumeReplyHash]);

  // Persist active brief snapshot into versioned localStorage whenever workspace state changes
  useEffect(() => {
    if (!hydrated || !briefIndexRef.current) return;
    const nextIndex = updateActiveBriefSnapshot(briefIndexRef.current, {
      rawText,
      analyzedRawText,
      projectTypeChoice,
      workflowMode,
      simulateOutage,
      analysisMode,
      fallbackReason,
      promptInjectionDetected,
      ledger,
      apiLedger,
      draft,
      questionTone,
      checkedChecklistIds,
      removedChecklistIds,
      customChecklistItems,
      signOffOptions,
      clientRelay,
      scopeLocked,
      demoFollowUpText,
    });
    briefIndexRef.current = nextIndex;
    if (!dontSaveOnDevice) {
      saveBriefIndex(nextIndex);
    }
  }, [
    hydrated,
    dontSaveOnDevice,
    rawText,
    analyzedRawText,
    projectTypeChoice,
    workflowMode,
    simulateOutage,
    analysisMode,
    fallbackReason,
    promptInjectionDetected,
    ledger,
    apiLedger,
    draft,
    questionTone,
    checkedChecklistIds,
    removedChecklistIds,
    customChecklistItems,
    signOffOptions,
    clientRelay,
    scopeLocked,
    demoFollowUpText,
  ]);

  const currentSnapshot = useCallback(
    (): WorkspaceSnapshot => ({
      rawText,
      analyzedRawText,
      projectTypeChoice,
      workflowMode,
      simulateOutage,
      analysisMode,
      fallbackReason,
      promptInjectionDetected,
      ledger,
      apiLedger,
      draft,
      checkedChecklistIds,
      removedChecklistIds,
      customChecklistItems,
      questionTone,
      signOffOptions,
    }),
    [
      rawText,
      analyzedRawText,
      projectTypeChoice,
      workflowMode,
      simulateOutage,
      analysisMode,
      fallbackReason,
      promptInjectionDetected,
      ledger,
      apiLedger,
      draft,
      checkedChecklistIds,
      removedChecklistIds,
      customChecklistItems,
      questionTone,
      signOffOptions,
    ]
  );

  const pushUndo = useCallback(() => {
    const snap = currentSnapshot();
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), snap]);
  }, [currentSnapshot]);

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRawText(prev.rawText);
    setAnalyzedRawText(prev.analyzedRawText);
    setProjectTypeChoice(prev.projectTypeChoice);
    setWorkflowMode(prev.workflowMode);
    setSimulateOutage(prev.simulateOutage);
    setAnalysisMode(prev.analysisMode);
    setFallbackReason(prev.fallbackReason);
    setPromptInjectionDetected(prev.promptInjectionDetected);
    setLedger(prev.ledger);
    setApiLedger(prev.apiLedger);
    setDraft(prev.draft);
    setCheckedChecklistIds(prev.checkedChecklistIds);
    setRemovedChecklistIds(prev.removedChecklistIds);
    setCustomChecklistItems(prev.customChecklistItems);
    setQuestionTone(prev.questionTone);
    setSignOffOptions(prev.signOffOptions);
    setSelectedRequirementId(null);
    showToast("Reverted last change");
  };

  const handleChangeLocale = (nextLocale: Locale) => {
    setLocale(nextLocale);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale);
    } catch {
      // Ignore storage errors
    }
  };

  const handleClearSavedData = () => {
    clearSavedDraft();
    const fresh = dontSaveOnDevice
      ? {
          index: {
            version: 3 as const,
            activeId: "fresh_1",
            briefs: [createBriefEntry(createEmptyWorkspaceDraft(), "Brief 1", "fresh_1")],
          },
        }
      : loadBriefIndex();
    briefIndexRef.current = fresh.index;
    setBriefIndex(fresh.index);
    applyDraftSnapshot(getActiveBrief(fresh.index).snapshot);
    setCorruptRecovered(false);
    setExpiredPurgedNotice(false);
    setImportError(null);
    setMobileComposerExpanded(true);
    setClearMediaToken((n) => n + 1);
    setAudioSegments([]);
    setImageRegions([]);
    setHighlightedImageRegion(null);
    setAudioJumpRequest(null);
    showToast("Saved data cleared");
  };

  const commitBriefIndex = useCallback(
    (nextIndex: BriefIndex, applyActiveSnapshot: boolean) => {
      briefIndexRef.current = nextIndex;
      setBriefIndex(nextIndex);
      if (!dontSaveOnDevice) {
        saveBriefIndex(nextIndex);
      }
      if (applyActiveSnapshot) {
        applyDraftSnapshot(getActiveBrief(nextIndex).snapshot);
      }
    },
    [applyDraftSnapshot, dontSaveOnDevice]
  );

  const handleToggleDontSaveOnDevice = (next: boolean) => {
    setDontSaveOnDevice(next);
    try {
      if (next) {
        window.sessionStorage.setItem(NO_SAVE_SESSION_KEY, "1");
      } else {
        window.sessionStorage.removeItem(NO_SAVE_SESSION_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    if (next) {
      clearSavedDraft();
      showToast("Session-only privacy ON — saved data cleared from device");
    } else if (briefIndexRef.current) {
      saveBriefIndex(briefIndexRef.current);
      showToast("Local browser saving re-enabled");
    }
  };

  const handleChangeAutoClearDays = (days: number | null) => {
    setAutoClearDays(days);
    savePrivacyPrefs({ autoClearDays: days });
    showToast(
      days
        ? `Auto-clear set to ${days} day${days === 1 ? "" : "s"}`
        : "Auto-clear turned off"
    );
  };

  const handleCreateBrief = () => {
    if (!briefIndexRef.current) return;
    setImportError(null);
    const { index: nextIndex, created } = createNewBrief(briefIndexRef.current);
    commitBriefIndex(nextIndex, true);
    setRenamingBriefId(null);
    showToast(`Created ${created.title}`);
  };

  const handleOpenDemoWorkspace = () => {
    const demoIndex = buildDemoBriefIndex();
    setImportError(null);
    commitBriefIndex(demoIndex, true);
    setRenamingBriefId(null);
    setActiveTab("audit");
    setMobileComposerExpanded(false);
    setBriefsDrawerOpen(false);
    setDemoToolsOpen(false);
    showToast("Loaded 3 demo briefs");
  };

  const handleSwitchBrief = (id: string) => {
    if (!briefIndexRef.current || id === briefIndexRef.current.activeId) return;
    setImportError(null);
    const nextIndex = switchActiveBrief(briefIndexRef.current, id);
    commitBriefIndex(nextIndex, true);
    setRenamingBriefId(null);
    const target = nextIndex.briefs.find((b) => b.id === id);
    showToast(`Switched to ${target?.title ?? "brief"}`);
  };

  const handleConfirmRenameBrief = (id: string) => {
    if (!briefIndexRef.current || !renameValue.trim()) {
      setRenamingBriefId(null);
      return;
    }
    const nextIndex = renameBrief(briefIndexRef.current, id, renameValue);
    commitBriefIndex(nextIndex, false);
    setRenamingBriefId(null);
    showToast("Renamed brief");
  };

  const handleDeleteBrief = (id: string) => {
    if (!briefIndexRef.current) return;
    const deletingActive = briefIndexRef.current.activeId === id;
    const nextIndex = deleteBrief(briefIndexRef.current, id);
    commitBriefIndex(nextIndex, deletingActive);
    setRenamingBriefId(null);
    showToast("Deleted brief");
  };

  const handleExportBriefJson = (entry: StoredBriefEntry) => {
    const jsonText = serializeBriefExport(entry);
    const slug =
      entry.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "brief";
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `briefready-${slug}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported ${entry.title}`);
  };

  const handleImportBriefFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !briefIndexRef.current) return;
    try {
      const text = await file.text();
      const res = importBriefIntoIndex(briefIndexRef.current, text);
      if (!res.ok) {
        setImportError(res.error);
        showToast(res.error);
        return;
      }
      setImportError(null);
      commitBriefIndex(res.index, true);
      showToast(`Imported ${res.imported.title}`);
    } catch {
      const msg = "Could not read selected file. Current brief was not modified.";
      setImportError(msg);
      showToast(msg);
    }
  };

  // Recompute checklist & topBlockers deterministically from current ledger + draft
  const derivedBrief = useMemo(() => {
    if (!ledger) return null;
    return buildBrief(ledger, {
      existingDraft: draft ?? undefined,
      workflowMode,
      signOffOptions: {
        includeExcluded: signOffOptions.includeExcluded,
        includeRevisions: signOffOptions.includeRevisions,
        revisionsCount: signOffOptions.revisionsCount,
        projectTitle: signOffOptions.projectTitle,
      },
    });
  }, [ledger, draft, signOffOptions, workflowMode]);

  const checklist: DeliverablesChecklist | null =
    derivedBrief?.checklist ?? null;
  const topBlockers: DecisionKey[] = derivedBrief?.topBlockers ?? [];

  const handleChangeWorkflowMode = useCallback(
    (nextMode: WorkflowMode) => {
      setWorkflowMode(nextMode);
      if (ledger) {
        const nextLedger: ScopeLedger =
          nextMode === "new_project"
            ? { ...ledger, workflow_mode: undefined }
            : { ...ledger, workflow_mode: nextMode };
        const rebuilt = buildBrief(nextLedger, {
          existingDraft: draft ?? undefined,
          workflowMode: nextMode,
          signOffOptions: {
            includeExcluded: signOffOptions.includeExcluded,
            includeRevisions: signOffOptions.includeRevisions,
            revisionsCount: signOffOptions.revisionsCount,
            projectTitle: signOffOptions.projectTitle,
          },
        });
        assertSafetyInvariants(nextLedger, rebuilt.draft);
        setLedger(nextLedger);
        setDraft(rebuilt.draft);
      }
    },
    [draft, ledger, signOffOptions]
  );

  const runAnalyze = async (
    textOverride?: string,
    simulateOutageOverride?: boolean,
    skipAiPreview = false
  ) => {
    const targetRaw = textOverride ?? rawText;
    const effectiveOutage = simulateOutageOverride ?? simulateOutage;
    if (!targetRaw.trim() || targetRaw.length > 8000) return;

    if (ledger) {
      pushUndo();
    }

    const requestId = ++analyzeSeqRef.current;
    const overrideType =
      projectTypeChoice === "auto" ? undefined : projectTypeChoice;

    // 1. Instant <20ms browser Track A execution
    const namesToHide = parseNamesToHide(namesToHideText);
    const maskRes = maskWithOffsetMap(targetRaw, { namesToHide });
    const localTrackA = analyzeDeterministic(targetRaw, {
      projectType: overrideType,
      workflowMode,
      maskedSource: maskRes.maskedText,
    });
    const maskedTrackA = analyzeDeterministic(maskRes.maskedText, {
      projectType: overrideType,
      workflowMode,
      maskedSource: maskRes.maskedText,
    });
    const localBuilt = buildBrief(localTrackA.ledger, { workflowMode });
    assertSafetyInvariants(localTrackA.ledger, localBuilt.draft);

    setLedger(localTrackA.ledger);
    setApiLedger(maskedTrackA.ledger);
    setDraft(localBuilt.draft);
    setAnalyzedRawText(targetRaw);
    setAnalysisMode("trackA_only");
    setFallbackReason(null);
    setRetryAfterSeconds(0);
    setPromptInjectionDetected(false);
    setBlockedByCode([]);
    setSelectedRequirementId(null);
    setCheckedChecklistIds([]);
    setRemovedChecklistIds([]);
    setClientRelay(null);
    setMobileComposerExpanded(false);

    if (
      !effectiveOutage &&
      typeof navigator !== "undefined" &&
      navigator.onLine === false
    ) {
      setAnalysisMode("deterministic_fallback");
      setFallbackReason("offline");
      return;
    }

    if (!effectiveOutage && !aiPreviewConfirmed && !skipAiPreview) {
      setPendingAiAnalyze({ targetRaw, effectiveOutage });
      return;
    }

    // 2. Call /api/analyze with PII-masked text and merge verified hybrid result
    setIsAnalyzing(true);
    const analyzeController = new AbortController();
    const analyzeTimeoutId = window.setTimeout(
      () => analyzeController.abort(),
      29_000
    );
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: analyzeController.signal,
        body: JSON.stringify({
          maskedText: maskRes.maskedText,
          projectType: overrideType,
          workflowMode,
          simulateOutage: effectiveOutage,
        }),
      });

      if (requestId !== analyzeSeqRef.current) return;

      if (!response.ok) {
        setAnalysisMode("deterministic_fallback");
        setAiProvider(null);
        setFallbackReason(`http_${response.status}`);
        if (response.status === 429) {
          const rawRetry = response.headers.get("Retry-After");
          const parsedRetry = rawRetry ? Number.parseInt(rawRetry, 10) : NaN;
          setRetryAfterSeconds(
            Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : 15
          );
        }
        return;
      }

      const json = (await response.json()) as {
        mode: "hybrid_verified" | "deterministic_fallback";
        provider?: "gemini" | "groq" | null;
        fallbackReason?: string;
        ledger: ScopeLedger;
        promptInjectionDetected?: boolean;
        blocked_by_code?: BlockedProposalEntry[];
      };

      if (requestId !== analyzeSeqRef.current) return;

      const projectedLedger = projectInitialServerLedgerToRaw(
        json.ledger,
        targetRaw,
        maskRes.maskedText,
        maskRes.segments
      );
      const effectiveMode = projectedLedger.workflow_mode ?? workflowMode;
      const hybridBuilt = buildBrief(projectedLedger, {
        workflowMode: effectiveMode,
      });
      assertSafetyInvariants(projectedLedger, hybridBuilt.draft);

      setApiLedger(json.ledger);
      setLedger(projectedLedger);
      setDraft(hybridBuilt.draft);
      setAnalysisMode(json.mode);
      setAiProvider(json.mode === "hybrid_verified" ? (json.provider ?? null) : null);
      setFallbackReason(json.fallbackReason ?? null);
      if (
        json.mode === "deterministic_fallback" &&
        json.fallbackReason === "rate_limited_429"
      ) {
        const rawRetry = response.headers.get("Retry-After");
        const parsedRetry = rawRetry ? Number.parseInt(rawRetry, 10) : NaN;
        setRetryAfterSeconds(
          Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : 15
        );
      }
      setPromptInjectionDetected(Boolean(json.promptInjectionDetected));
      setBlockedByCode(json.blocked_by_code ?? []);
    } catch (err) {
      if (requestId !== analyzeSeqRef.current) return;
      setAnalysisMode("deterministic_fallback");
      setAiProvider(null);
      const isAbort = err instanceof Error && err.name === "AbortError";
      const isBrowserOffline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      setFallbackReason(
        isAbort ? "timeout" : isBrowserOffline ? "offline" : "network_error"
      );
    } finally {
      window.clearTimeout(analyzeTimeoutId);
      if (requestId === analyzeSeqRef.current) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleAnalyze = () => {
    void runAnalyze();
  };

  const handleTrimAndReAudit = () => {
    const trimmed = rawText.slice(0, 7500);
    setRawText(trimmed);
    void runAnalyze(trimmed);
  };

  const handleDisableOutageAndReAudit = () => {
    setSimulateOutage(false);
    void runAnalyze(undefined, false);
  };

  const handleEditBriefField = (decision: DecisionKey, value: string) => {
    if (!draft) return;
    const prevField = draft.fields[decision];
    const normalized = normalizeFieldEdit(value);
    if (!prevField?.edited && normalized.edited) {
      pushUndo();
    }
    const meta = DECISION_RUBRIC[decision];

    if (!normalized.edited && ledger) {
      const cleanedDraft: UserDraft = {
        ...draft,
        fields: {
          ...draft.fields,
          [decision]: {
            decision,
            label: prevField?.label ?? meta.label,
            value: TBC,
            status: prevField?.status ?? "Missing",
            edited: false,
            source_requirement_ids: prevField?.source_requirement_ids ?? [],
          },
        },
      };
      const rebuilt = buildBrief(ledger, {
        existingDraft: cleanedDraft,
        workflowMode,
      });
      assertSafetyInvariants(ledger, rebuilt.draft);
      setDraft(rebuilt.draft);
      return;
    }

    setDraft({
      ...draft,
      fields: {
        ...draft.fields,
        [decision]: {
          decision,
          label: prevField?.label ?? meta.label,
          value: normalized.edited ? value : TBC,
          status: normalized.edited
            ? prevField?.status === "Excluded"
              ? "Excluded"
              : "Confirmed"
            : (prevField?.status ?? "Missing"),
          edited: normalized.edited,
          source_requirement_ids: prevField?.source_requirement_ids ?? [],
        },
      },
    });
  };

  const handleResetBriefField = (decision: DecisionKey) => {
    if (!draft || !ledger) return;
    pushUndo();
    const cleanedDraft: UserDraft = {
      ...draft,
      fields: {
        ...draft.fields,
        [decision]: {
          ...(draft.fields[decision] ?? {
            decision,
            label: DECISION_RUBRIC[decision].label,
            value: "To be confirmed",
            status: "Missing",
            source_requirement_ids: [],
          }),
          edited: false,
        },
      },
    };
    const rebuilt = buildBrief(ledger, {
      existingDraft: cleanedDraft,
      workflowMode,
    });
    assertSafetyInvariants(ledger, rebuilt.draft);
    setDraft(rebuilt.draft);
    showToast(`Reset ${DECISION_RUBRIC[decision].label}`);
  };

  const handleResolveConflict = (
    actionId: string,
    choice: "keep_a" | "keep_b"
  ) => {
    if (!ledger) return;
    pushUndo();
    const resolved = resolveConflictAction(ledger, actionId, choice);
    if (!resolved.resolved) return;

    const apiResolved = apiLedger
      ? resolveConflictAction(apiLedger, actionId, choice).ledger
      : null;

    const rebuilt = buildBrief(resolved.ledger, {
      existingDraft: draft ?? undefined,
      workflowMode,
    });
    assertSafetyInvariants(resolved.ledger, rebuilt.draft);

    setLedger(resolved.ledger);
    if (apiResolved) setApiLedger(apiResolved);
    setDraft(rebuilt.draft);
    showToast(choice === "keep_a" ? "Kept Option A" : "Kept Option B");
  };

  const handleApplyReplyDiff = (payload: ReconcilePreviewPayload) => {
    if (!ledger || !apiLedger) return;
    pushUndo();

    const nextTurnId = payload.nextTurnId;
    const serverPreview = payload.previewLedger;

    // Preserve Turn 0 raw spans & text, and project Turn k spans back to rawReplyText
    const existingTurn0 = ledger.turns.find((t) => t.turn_id === 0);
    const turn0ReqById = new Map(
      ledger.requirements
        .filter((r) => r.origin_turn_id === 0)
        .map((r) => [r.id, r])
    );

    const projectedTurnReqs = projectTurnRequirementsToRaw(
      serverPreview.requirements,
      nextTurnId,
      payload.rawReplyText,
      payload.replySegments
    );

    // Handle PROTECTED_DIFF choices (Keep Edit vs Replace with Client Reply)
    const nextDraft = draft ? { ...draft, fields: { ...draft.fields } } : undefined;
    const replacedReqIds = new Set<string>();
    const keptEditReqIds = new Set<string>();

    for (const action of payload.diff) {
      if (action.action !== "PROTECTED_DIFF") continue;
      const choice =
        payload.protectedChoices[action.id] ?? "keep_edit";
      if (choice === "replace_with_incoming") {
        replacedReqIds.add(action.incoming_requirement_id);
        if (nextDraft && nextDraft.fields[action.decision]) {
          nextDraft.fields[action.decision] = {
            ...nextDraft.fields[action.decision]!,
            edited: false,
          };
        }
      } else {
        keptEditReqIds.add(action.incoming_requirement_id);
      }
    }

    const mergedReqs = projectedTurnReqs.map((r) => {
      if (r.origin_turn_id === 0) {
        const rawT0 = turn0ReqById.get(r.id);
        if (rawT0) {
          return {
            ...r,
            summary: rawT0.summary,
            evidence_quote: rawT0.evidence_quote,
            span: rawT0.span,
          };
        }
      }
      if (replacedReqIds.has(r.id)) {
        const restored =
          r.proposed_status === "Excluded" ? "Excluded" : "Confirmed";
        return { ...r, final_status: restored as RequirementStatus };
      }
      return r;
    });

    const updatedDiffActions = serverPreview.diff_actions.map((d) => {
      if (d.action !== "PROTECTED_DIFF") return d;
      const choice = payload.protectedChoices[d.id] ?? "keep_edit";
      return {
        ...d,
        requires_user_resolution: false,
        resolution: choice,
      };
    });

    const nextRawLedger: ScopeLedger = {
      ...serverPreview,
      turns: serverPreview.turns.map((t) => {
        if (t.turn_id === 0 && existingTurn0) return existingTurn0;
        if (t.turn_id === nextTurnId) {
          return {
            ...t,
            raw_source: payload.rawReplyText,
            masked_source: payload.maskedReplyText,
          };
        }
        return t;
      }),
      requirements: mergedReqs,
      diff_actions: updatedDiffActions,
    };

    const built = buildBrief(nextRawLedger, {
      existingDraft: nextDraft,
      workflowMode,
    });
    let finalFields = { ...built.draft.fields };
    const acceptedOptionDecisions = new Set<DecisionKey>();
    for (const pick of payload.optionPicks) {
      if (pick.other || !payload.acceptedOptionPicks[pick.code]) continue;
      finalFields = applyOptionPick(
        finalFields,
        pick,
        draft?.questions ?? built.draft.questions
      );
      acceptedOptionDecisions.add(pick.decision);
    }

    // Mark answered questions from PROMOTE/SUPERSEDE diff actions or accepted option picks
    const answeredSet = new Set([
      ...payload.diff
        .filter((d) => d.action === "PROMOTE" || d.action === "SUPERSEDE")
        .map((d) => d.decision),
      ...acceptedOptionDecisions,
    ]);
    const updatedQuestions = built.draft.questions.map((q) =>
      answeredSet.has(q.decision)
        ? { ...q, answered: true, answered_in_turn: nextTurnId }
        : q
    );
    const rebuiltWithOptions = buildBrief(nextRawLedger, {
      existingDraft: {
        ...built.draft,
        fields: finalFields,
        questions: updatedQuestions,
      },
      workflowMode,
    });
    const finalDraft: UserDraft = {
      ...rebuiltWithOptions.draft,
      questions: updatedQuestions,
    };

    assertSafetyInvariants(nextRawLedger, finalDraft);

    setLedger(nextRawLedger);
    setApiLedger({ ...serverPreview, diff_actions: updatedDiffActions });
    setDraft(finalDraft);
    setReplyModalOpen(false);
    showToast(`Applied Turn ${nextTurnId} reply updates`);
  };

  const handleToggleChecklist = (id: string) => {
    pushUndo();
    setCheckedChecklistIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAddChecklistItem = (
    group: "deliverables" | "responsibilities" | "notIncluded" | "toBeConfirmed",
    summary: string,
    decision: DecisionKey,
    status: RequirementStatus
  ) => {
    pushUndo();
    const item: CustomChecklistItem = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      group,
      decision,
      label: DECISION_RUBRIC[decision].label,
      summary,
      status,
    };
    setCustomChecklistItems((prev) => [...prev, item]);
  };

  const handleRemoveChecklistItem = (id: string, isCustom: boolean) => {
    pushUndo();
    if (isCustom) {
      setCustomChecklistItems((prev) => prev.filter((c) => c.id !== id));
    } else {
      setRemovedChecklistIds((prev) =>
        prev.includes(id) ? prev : [...prev, id]
      );
    }
  };

  const handleChangeQuestions = (next: DraftQuestion[]) => {
    if (!draft) return;
    pushUndo();
    setDraft({ ...draft, questions: next });
  };

  const handleCleanWhatsApp = (cleaned: WhatsAppCleanResult) => {
    showToast(
      `Cleaned WhatsApp export (${cleaned.keptMessageCount} kept, ${cleaned.quarantinedMessageCount} filtered out)`
    );
  };

  const handleCopy = (text: string) => {
    void copyWithFallback(
      text,
      () => showToast("Copied to clipboard"),
      (blockedText) => setManualCopyText(blockedText)
    );
  };

  const isStale =
    ledger !== null &&
    analyzedRawText !== null &&
    rawText !== analyzedRawText;

  const nextTurn = ledger
    ? Math.max(...ledger.turns.map((t) => t.turn_id), 0) + 1
    : 1;

  const activeBriefEntry = briefIndex
    ? (briefIndex.briefs.find((b) => b.id === briefIndex.activeId) ?? null)
    : null;

  const workflowStep: 1 | 2 | 3 = !ledger
    ? 1
    : activeTab === "signoff"
      ? 3
      : 2;

  return (
    <div className="bg-arch-grid min-h-screen text-[var(--ink-navy)]">
      {/* Top Bar */}
      <header className="glass-pill sticky top-0 z-30 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3FD8] text-sm font-bold text-white shadow-sm">
              BR
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl tracking-tight text-[var(--ink-navy)]">
                  {t(locale, "appTitle")}
                </h1>
                {analysisMode !== "idle" && (
                  <span
                    data-fallback-reason={
                      analysisMode === "deterministic_fallback"
                        ? (fallbackReason ?? "offline")
                        : undefined
                    }
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      analysisMode === "hybrid_verified"
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : analysisMode === "trackA_only"
                          ? "border-sky-300 bg-sky-50 text-sky-800"
                          : "border-amber-300 bg-amber-50 text-amber-900"
                    }`}
                  >
                    {analysisMode === "hybrid_verified"
                      ? `${t(locale, "hybridVerified")}${
                          aiProvider
                            ? ` · ${formatProviderLabel(aiProvider)}`
                            : ""
                        }`
                      : analysisMode === "trackA_only"
                        ? t(locale, "instantTrackA")
                        : formatFallbackBadgeText(
                            fallbackReason,
                            t(locale, "fallbackRules")
                          )}
                  </span>
                )}
                {isAnalyzing && (
                  <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                    {t(locale, "aiCheckRunning")}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                {t(locale, "appSubtitle")}
              </p>
            </div>
          </div>

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            aria-label="Import brief JSON file"
            onChange={handleImportBriefFile}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2">
            {ledger && (
              <>
                <button
                  type="button"
                  data-tour="reply-loop-diff"
                  onClick={() => {
                    setReplyModalMode("diff");
                    setReplyModalOpen(true);
                  }}
                  className="cta-blue-pill inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
                >
                  <span>{t(locale, "pasteClientReply")}</span>
                  <span className="rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    Turn {nextTurn}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (demoFollowUpText) {
                      setPrefilledReplyText(demoFollowUpText);
                    }
                    setReplyModalMode("creep");
                    setReplyModalOpen(true);
                  }}
                  className="glass-surface-solid inline-flex min-h-[44px] items-center rounded-full px-4 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                >
                  {t(locale, "scopeCreepCheck")}
                </button>
                <button
                  type="button"
                  data-tour="quote-draft-audit"
                  onClick={() => setQuoteModalOpen(true)}
                  className="glass-surface-solid inline-flex min-h-[44px] items-center rounded-full px-4 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                >
                  {t(locale, "checkMyQuoteDraft")}
                </button>
              </>
            )}

            <div className="relative">
              <button
                type="button"
                aria-expanded={briefsDrawerOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setBriefsDrawerOpen((v) => !v);
                  setDemoToolsOpen(false);
                  setImportError(null);
                }}
                className="glass-surface-solid min-h-[44px] rounded-full px-3.5 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
              >
                {t(locale, "briefs")} ({briefIndex?.briefs.length ?? 1})
              </button>

              {briefsDrawerOpen && briefIndex && (
                <div
                  role="dialog"
                  aria-label="Saved briefs"
                  className="glass-surface-solid fixed right-4 top-16 z-40 w-[340px] max-w-[calc(100vw-2rem)] space-y-3 p-3.5 shadow-2xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--glass-border-subtle)] pb-2">
                    <span className="text-xs font-semibold text-[var(--ink-navy)]">
                      Saved Briefs ({briefIndex.briefs.length})
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCreateBrief}
                        className="cta-blue-pill min-h-[34px] rounded-full px-3 text-[11px] font-semibold"
                      >
                        New Brief
                      </button>
                      <button
                        type="button"
                        onClick={() => importInputRef.current?.click()}
                        className="min-h-[34px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 text-[11px] font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                      >
                        Import JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => setBriefsDrawerOpen(false)}
                        className="min-h-[34px] rounded-full border border-[var(--glass-border-subtle)] px-2.5 text-[11px] font-medium text-[var(--ink-muted)]"
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  {importError && (
                    <p
                      role="alert"
                      className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] font-medium text-rose-900"
                    >
                      {importError}
                    </p>
                  )}

                  <ul className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
                    {briefIndex.briefs.map((entry) => {
                      const isActive = entry.id === briefIndex.activeId;
                      const isRenaming = renamingBriefId === entry.id;
                      return (
                        <li
                          key={entry.id}
                          className={`rounded-xl border p-2.5 text-xs ${
                            isActive
                              ? "border-[#2B4FE0] bg-[#2B4FE0]/10"
                              : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]"
                          }`}
                        >
                          {isRenaming ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                aria-label="Brief title"
                                className="min-h-[34px] flex-1 rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-2 text-xs text-[var(--ink-navy)]"
                              />
                              <button
                                type="button"
                                onClick={() => handleConfirmRenameBrief(entry.id)}
                                className="min-h-[34px] rounded-lg bg-[#2B4FE0] px-2.5 text-[11px] font-semibold text-white"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingBriefId(null)}
                                className="min-h-[34px] rounded-lg border border-[var(--glass-border-subtle)] px-2 text-[11px]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleSwitchBrief(entry.id)}
                                  className="flex-1 truncate text-left font-semibold text-[var(--ink-navy)] hover:underline"
                                >
                                  {entry.title}
                                </button>
                                {isActive && (
                                  <span className="shrink-0 rounded-full bg-[#2B4FE0] px-2 py-0.5 text-[10px] font-bold text-white">
                                    Active
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {!isActive && (
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchBrief(entry.id)}
                                    className="min-h-[30px] rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--ink-navy)]"
                                  >
                                    Switch
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingBriefId(entry.id);
                                    setRenameValue(entry.title);
                                  }}
                                  className="min-h-[30px] rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--ink-navy)]"
                                >
                                  Rename
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleExportBriefJson(entry)}
                                  className="min-h-[30px] rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--ink-navy)]"
                                >
                                  Export JSON
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBrief(entry.id)}
                                  className="min-h-[30px] rounded-lg border border-rose-300/80 bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--status-conflict-fg)]"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-expanded={demoToolsOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setDemoToolsOpen((v) => !v);
                  setBriefsDrawerOpen(false);
                }}
                className={`glass-surface-solid min-h-[44px] rounded-full px-3.5 text-xs font-semibold transition-colors ${
                  simulateOutage
                    ? "border-amber-400 text-[var(--status-unclear-fg)]"
                    : "text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                }`}
              >
                Demo / Tools{simulateOutage ? " (Offline)" : ""}
              </button>

              {demoToolsOpen && (
                <div
                  role="dialog"
                  aria-label="Demo and developer tools"
                  className="glass-surface-solid fixed right-4 top-16 z-40 w-[300px] max-w-[calc(100vw-2rem)] space-y-3 p-3.5 shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-[var(--glass-border-subtle)] pb-2">
                    <span className="text-xs font-semibold text-[var(--ink-navy)]">
                      Demo / Tools
                    </span>
                    <button
                      type="button"
                      onClick={() => setDemoToolsOpen(false)}
                      className="min-h-[34px] rounded-full border border-[var(--glass-border-subtle)] px-2.5 text-[11px] font-medium text-[var(--ink-muted)]"
                    >
                      Close
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={simulateOutage}
                      data-tour="outage-fallback"
                      onClick={() => setSimulateOutage(!simulateOutage)}
                      className={`inline-flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3 text-xs font-medium ${
                        simulateOutage
                          ? "border-amber-400 bg-[var(--status-unclear-bg)] text-[var(--status-unclear-fg)]"
                          : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-full ${
                            simulateOutage ? "bg-amber-500" : "bg-slate-300"
                          }`}
                        />
                        <span>{t(locale, "simulateOutage")}</span>
                      </span>
                      <span className="font-mono text-[10px] font-bold uppercase">
                        {simulateOutage ? "ON" : "OFF"}
                      </span>
                    </button>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Runs 100% locally on deterministic rules with zero network requests.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-[var(--glass-border-subtle)] pt-2.5">
                    <button
                      type="button"
                      onClick={handleOpenDemoWorkspace}
                      className="cta-blue-pill min-h-[40px] w-full rounded-xl px-3 text-xs font-semibold"
                    >
                      Open Demo Workspace (3 briefs)
                    </button>
                    {activeBriefEntry && (
                      <button
                        type="button"
                        onClick={() => {
                          handleExportBriefJson(activeBriefEntry);
                          setDemoToolsOpen(false);
                        }}
                        className="min-h-[40px] flex-1 rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                      >
                        Export JSON
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDemoToolsOpen(false);
                        importInputRef.current?.click();
                      }}
                      className="min-h-[40px] flex-1 rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                    >
                      Import JSON
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div
              role="group"
              aria-label="Language"
              className="glass-surface-solid inline-flex min-h-[44px] items-center rounded-full p-0.5 text-xs font-semibold"
            >
              <button
                type="button"
                aria-pressed={locale === "en"}
                onClick={() => handleChangeLocale("en")}
                className={`min-h-[36px] rounded-full px-2.5 transition-colors ${
                  locale === "en"
                    ? "bg-[#2B4FE0] text-white"
                    : "text-[var(--ink-navy)] hover:text-[var(--ink-blue)]"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                aria-pressed={locale === "hi"}
                onClick={() => handleChangeLocale("hi")}
                className={`min-h-[36px] rounded-full px-2.5 transition-colors ${
                  locale === "hi"
                    ? "bg-[#2B4FE0] text-white"
                    : "text-[var(--ink-navy)] hover:text-[var(--ink-blue)]"
                }`}
              >
                हिंदी/Hinglish
              </button>
            </div>

            <ThemeToggle />

            <button
              type="button"
              onClick={handleStartTour}
              className="glass-surface-solid min-h-[44px] rounded-full px-3.5 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
            >
              {t(locale, "tour60s")}
            </button>

            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="glass-surface-solid min-h-[44px] rounded-full px-3.5 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)] disabled:opacity-40"
            >
              {t(locale, "undo")} ({undoStack.length})
            </button>

            <button
              type="button"
              onClick={handleClearSavedData}
              className="min-h-[44px] rounded-full border border-rose-300/80 bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--status-conflict-fg)] hover:opacity-90"
            >
              {t(locale, "clearSavedData")}
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        {/* Compact 3-Step Workflow Cue Bar */}
        <nav
          aria-label="Scope workflow steps"
          className="print-hide mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]/80 px-3 py-2 text-xs"
        >
          <button
            type="button"
            onClick={() => {
              setMobileComposerExpanded(true);
              setMobileShowOriginal(false);
            }}
            className={`inline-flex min-h-[36px] items-center rounded-full px-3 font-semibold transition-colors ${
              workflowStep === 1
                ? "bg-[#2B4FE0] text-white"
                : "text-[var(--ink-navy)] hover:bg-[var(--ink-blue)]/10"
            }`}
          >
            1. Paste &amp; Audit
          </button>
          <span aria-hidden="true" className="text-[var(--ink-muted)]">
            →
          </span>
          <button
            type="button"
            disabled={!ledger}
            onClick={() => {
              setActiveTab("questions");
              setMobileShowOriginal(false);
            }}
            className={`inline-flex min-h-[36px] items-center rounded-full px-3 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              workflowStep === 2
                ? "bg-[#2B4FE0] text-white"
                : "text-[var(--ink-navy)] hover:bg-[var(--ink-blue)]/10"
            }`}
          >
            2. Ask Client
          </button>
          <span aria-hidden="true" className="text-[var(--ink-muted)]">
            →
          </span>
          <button
            type="button"
            disabled={!ledger}
            onClick={() => {
              setActiveTab("signoff");
              setMobileShowOriginal(false);
            }}
            className={`inline-flex min-h-[36px] items-center rounded-full px-3 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              workflowStep === 3
                ? "bg-[#2B4FE0] text-white"
                : "text-[var(--ink-navy)] hover:bg-[var(--ink-blue)]/10"
            }`}
          >
            3. Sign-Off
          </button>
        </nav>

        {/* Demo Briefs Switcher Strip (shown when demo workspace briefs are loaded) */}
        {briefIndex && briefIndex.briefs.some((b) => b.id.startsWith("demo_")) && (
          <div
            aria-label="Demo Workspace Briefs"
            className="print-hide mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#2B4FE0]/30 bg-[var(--bg-surface)]/85 px-3.5 py-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[var(--ink-blue)]">
                Demo briefs:
              </span>
              {briefIndex.briefs
                .filter((b) => b.id.startsWith("demo_"))
                .map((entry) => {
                  const isActive = entry.id === briefIndex.activeId;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleSwitchBrief(entry.id)}
                      className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                        isActive
                          ? "border-[#2B4FE0] bg-[#2B4FE0] text-white"
                          : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                      }`}
                    >
                      {entry.title}
                    </button>
                  );
                })}
            </div>
            {demoFollowUpText && (
              <button
                type="button"
                onClick={() => {
                  setPrefilledReplyText(demoFollowUpText);
                  setReplyModalMode("creep");
                  setReplyModalOpen(true);
                }}
                className="min-h-[36px] rounded-full border border-indigo-400 bg-indigo-50 px-3 text-xs font-semibold text-indigo-950 hover:bg-indigo-100"
              >
                Inspect Scope-Creep Follow-Up →
              </button>
            )}
          </div>
        )}

        {/* Client Answers Loaded From #reply= Link Banner */}
        {replyLoadedFromLink && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-xs text-sky-950"
          >
            <span>
              Client answers loaded from link — click Preview Diff
              {!ledger ? " (analyze your client brief first to open the diff modal)" : ""}
            </span>
            <div className="flex items-center gap-2">
              {ledger && !replyModalOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setReplyModalMode("diff");
                    setReplyModalOpen(true);
                  }}
                  className="min-h-[36px] rounded-lg bg-[#2B4FE0] px-3 text-xs font-semibold text-white"
                >
                  Open Reply Diff
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setReplyLoadedFromLink(false);
                  setPrefilledReplyText(null);
                }}
                className="min-h-[36px] rounded-lg border border-sky-300 bg-white px-3 font-medium text-sky-900"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Corrupt localStorage Recovery Notice */}
        {corruptRecovered && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
          >
            <span>
              Recovered cleanly from corrupted browser storage. Your workspace has been reset.
            </span>
            <button
              type="button"
              onClick={() => setCorruptRecovered(false)}
              className="min-h-[44px] rounded-lg border border-amber-300 bg-white px-3 font-medium text-amber-900"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Auto-Clear Expired Storage Notice */}
        {expiredPurgedNotice && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-xs text-sky-950"
          >
            <span>
              Saved briefs older than your auto-clear window were automatically cleared from this device.
            </span>
            <button
              type="button"
              onClick={() => setExpiredPurgedNotice(false)}
              className="min-h-[36px] rounded-lg border border-sky-300 bg-white px-3 font-medium text-sky-900"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Plain-Language Fallback Status & Recovery Actions (Instant local rule check stays visible) */}
        {ledger &&
          analysisMode === "deterministic_fallback" &&
          fallbackReason !== "tour_preview" &&
          fallbackReason !== "demo_workspace" &&
          fallbackReason !== "local_only" && (
            <div
              role="status"
              aria-label="Local rule check status"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-100"
            >
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {fallbackReason === "http_429" || fallbackReason === "rate_limited_429"
                    ? retryAfterSeconds > 0
                      ? `AI rate limit reached — instant local rule check is active. You can retry AI enrichment in ${retryAfterSeconds}s.`
                      : "AI rate limit reached — instant local rule check is active. Ready to retry AI enrichment."
                    : fallbackReason === "http_413"
                      ? "Message exceeded the 8,000-character AI limit after masking — showing your instant local rule check. Trim to fit or split into two turns via Paste Client Reply."
                      : fallbackReason === "timeout"
                        ? "AI verification timed out — showing your instant local rule check so nothing is blocked."
                        : fallbackReason === "offline" || fallbackReason === "network_error"
                          ? "Connection unavailable — showing your instant local rule check with zero network calls."
                          : fallbackReason === "simulated_outage"
                            ? "Simulated Outage is active — showing your 100% local rule check with zero bytes sent."
                            : fallbackReason === "missing_api_key"
                              ? "Server AI key is not configured — running instant local rule check."
                              : "AI check unavailable — showing your instant local rule check."}
                </p>
                <p className="text-[11px] opacity-85">
                  All verified quotes, checklist items, Priority Qs, and Sign-Off remain ready below.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {fallbackReason === "http_413" ? (
                  <button
                    type="button"
                    onClick={handleTrimAndReAudit}
                    disabled={isAnalyzing}
                    className="min-h-[36px] rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950 disabled:opacity-50"
                  >
                    Trim &amp; Re-Audit
                  </button>
                ) : fallbackReason === "simulated_outage" ? (
                  <button
                    type="button"
                    onClick={handleDisableOutageAndReAudit}
                    disabled={isAnalyzing}
                    className="min-h-[36px] rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950 disabled:opacity-50"
                  >
                    Turn Off Outage &amp; Re-Audit
                  </button>
                ) : fallbackReason !== "missing_api_key" ? (
                  <button
                    type="button"
                    onClick={handleAnalyze}
                    disabled={
                      isAnalyzing ||
                      retryAfterSeconds > 0 ||
                      !rawText.trim() ||
                      rawText.length > 8000
                    }
                    className="min-h-[36px] rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {retryAfterSeconds > 0
                      ? `Retry AI check (${retryAfterSeconds}s)`
                      : "Retry AI check"}
                  </button>
                ) : null}
              </div>
            </div>
          )}

        {/* Prompt Injection Guard Notice */}
        {promptInjectionDetected && (
          <div
            role="status"
            className="mb-4 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-xs text-orange-950"
          >
            <strong>Untrusted-Input Guard Triggered:</strong> Instruction-like text was detected inside the client message. The fail-closed firewall treated it strictly as untrusted data.
          </div>
        )}

        {/* Stale-Result Warning Banner */}
        {isStale && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-sm"
          >
            <span>
              <strong>{t(locale, "staleWarningTitle")}</strong>{" "}
              {t(locale, "staleWarningBody")}
            </span>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={isAnalyzing || rawText.length > 8000 || !rawText.trim()}
              className="min-h-[44px] rounded-lg bg-amber-900 px-4 text-xs font-semibold text-white hover:bg-amber-950"
            >
              {t(locale, "reAuditNow")}
            </button>
          </div>
        )}

        {/* Mobile Stacked View Toggle (< lg) */}
        <div className="mb-4 flex gap-2 lg:hidden" role="group" aria-label="Mobile pane toggle">
          <button
            type="button"
            onClick={() => setMobileShowOriginal(false)}
            aria-pressed={!mobileShowOriginal}
            className={`min-h-[44px] flex-1 rounded-full border text-xs font-semibold ${
              !mobileShowOriginal
                ? "border-[#2B4FE0] bg-[#2B4FE0] text-white"
                : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-navy)]"
            }`}
          >
            {t(locale, "auditAndBrief")}
          </button>
          <button
            type="button"
            onClick={() => setMobileShowOriginal(true)}
            aria-pressed={mobileShowOriginal}
            className={`min-h-[44px] flex-1 rounded-full border text-xs font-semibold ${
              mobileShowOriginal
                ? "border-[#2B4FE0] bg-[#2B4FE0] text-white"
                : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-navy)]"
            }`}
          >
            {t(locale, "viewOriginal")}
          </button>
        </div>

        {/* Desktop Split-Screen / Mobile Stacked Grid */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start print:block">
          {/* Left Pane: Collapsible Mobile Source Toggle + Input Composer + Verbatim Source */}
          <div
            className={`print-hide space-y-5 lg:col-span-5 ${
              mobileShowOriginal ? "block" : "block"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
              <button
                type="button"
                aria-expanded={mobileComposerExpanded}
                onClick={() => setMobileComposerExpanded((v) => !v)}
                className="glass-surface-solid inline-flex min-h-[44px] flex-1 items-center justify-between gap-2 rounded-xl px-3.5 text-xs font-semibold text-[var(--ink-navy)]"
              >
                <span>
                  {mobileComposerExpanded ? "▾" : "▸"} Source Message
                  {rawText.trim() ? ` (${rawText.length} chars)` : ""}
                </span>
                <span className="text-[var(--ink-blue)]">
                  {mobileComposerExpanded ? "Collapse" : "Edit"}
                </span>
              </button>
              {!mobileComposerExpanded && ledger && (
                <button
                  type="button"
                  disabled={!rawText.trim() || rawText.length > 8000 || isAnalyzing}
                  onClick={handleAnalyze}
                  className="cta-blue-pill min-h-[44px] rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
                >
                  {isAnalyzing ? t(locale, "auditing") : t(locale, "reAuditScope")}
                </button>
              )}
            </div>

            <div className={mobileComposerExpanded ? "block" : "hidden lg:block"}>
              <InputComposer
                rawText={rawText}
                onChangeRawText={setRawText}
                projectTypeChoice={projectTypeChoice}
                onChangeProjectType={setProjectTypeChoice}
                workflowMode={workflowMode}
                onChangeWorkflowMode={handleChangeWorkflowMode}
                simulateOutage={simulateOutage}
                onAnalyze={handleAnalyze}
                onCleanWhatsApp={handleCleanWhatsApp}
                isAnalyzing={isAnalyzing}
                hasResult={ledger !== null}
                clearMediaToken={clearMediaToken}
                namesToHideText={namesToHideText}
                onChangeNamesToHideText={setNamesToHideText}
                dontSaveOnDevice={dontSaveOnDevice}
                onToggleDontSaveOnDevice={handleToggleDontSaveOnDevice}
                autoClearDays={autoClearDays}
                onChangeAutoClearDays={handleChangeAutoClearDays}
                onAudioSegmentsReceived={setAudioSegments}
                onImageRegionsReceived={setImageRegions}
                highlightedImageRegion={highlightedImageRegion}
                audioJumpRequest={audioJumpRequest}
                locale={locale}
              />
            </div>

            <div className={mobileShowOriginal ? "block" : "hidden lg:block"}>
              <VerbatimPane
                ledger={ledger}
                selectedRequirementId={selectedRequirementId}
                onSelectRequirement={(id) => {
                  setSelectedRequirementId(id);
                }}
                audioSegments={audioSegments}
                imageRegions={imageRegions}
                onJumpToAudio={(startSec) =>
                  setAudioJumpRequest((prev) => ({
                    startSec,
                    nonce: (prev?.nonce ?? 0) + 1,
                  }))
                }
                onHighlightImageRegion={setHighlightedImageRegion}
              />
            </div>
          </div>

          {/* Right Pane: 5-Tab Audit Workbench */}
          <div
            className={`lg:col-span-7 ${
              mobileShowOriginal ? "hidden lg:block" : "block"
            }`}
          >
            <AuditTabs
              activeTab={activeTab}
              onChangeTab={setActiveTab}
              ledger={ledger}
              draft={draft}
              checklist={checklist}
              topBlockers={topBlockers}
              selectedRequirementId={selectedRequirementId}
              onSelectRequirement={(id) => {
                setSelectedRequirementId(id);
              }}
              onEditBriefField={handleEditBriefField}
              onResetBriefField={handleResetBriefField}
              onResolveConflict={handleResolveConflict}
              checkedChecklistIds={checkedChecklistIds}
              removedChecklistIds={removedChecklistIds}
              customChecklistItems={customChecklistItems}
              onToggleChecklist={handleToggleChecklist}
              onAddChecklistItem={handleAddChecklistItem}
              onRemoveChecklistItem={handleRemoveChecklistItem}
              questionTone={questionTone}
              onChangeQuestionTone={setQuestionTone}
              onChangeQuestions={handleChangeQuestions}
              signOffOptions={signOffOptions}
              onChangeSignOffOptions={setSignOffOptions}
              onCopy={handleCopy}
              blockedByCode={blockedByCode}
              usedAi={analysisMode === "hybrid_verified"}
              workflowMode={workflowMode}
              scopeLocked={scopeLocked}
              onToggleScopeLock={() => setScopeLocked((v) => !v)}
              onOpenScopeCreepCheck={() => {
                setScopeLocked(true);
                if (demoFollowUpText) {
                  setPrefilledReplyText(demoFollowUpText);
                }
                setReplyModalMode("creep");
                setReplyModalOpen(true);
              }}
              clientRelay={clientRelay}
              onUpdateClientRelay={setClientRelay}
              onOpenDemoWorkspace={handleOpenDemoWorkspace}
              locale={locale}
            />
          </div>
        </div>
      </main>

      {/* Modals & Toasts */}
      <ReplyLoopModal
        isOpen={replyModalOpen}
        initialMode={replyModalMode}
        apiLedger={apiLedger}
        lockedLedger={ledger}
        existingDraft={draft}
        questions={draft?.questions ?? []}
        simulateOutage={simulateOutage}
        prefilledReplyText={prefilledReplyText}
        loadedFromLink={replyLoadedFromLink}
        clientRelay={clientRelay}
        namesToHide={parseNamesToHide(namesToHideText)}
        onClearPrefill={() => {
          setPrefilledReplyText(null);
          setReplyLoadedFromLink(false);
        }}
        onClose={() => setReplyModalOpen(false)}
        onApply={handleApplyReplyDiff}
        onCopy={handleCopy}
      />

      <QuoteAuditModal
        isOpen={quoteModalOpen}
        ledger={ledger}
        onClose={() => setQuoteModalOpen(false)}
      />

      <ManualCopyModal
        text={manualCopyText}
        onClose={() => setManualCopyText(null)}
      />

      <WorkspaceTour
        isOpen={tourOpen}
        currentStep={tourStep}
        onStepChange={handleTourStepChange}
        onDismiss={handleDismissTour}
      />

      {/* Once-per-session "What will be sent to the AI" Masking Transparency Preview */}
      {pendingAiAnalyze && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="What will be sent to the AI"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-3">
              <div>
                <h2 className="text-base font-bold text-[var(--ink-navy)]">
                  What will be sent to the AI
                </h2>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  This preview appears once per session before sending masked text to Gemini. Phone numbers, emails, UPI IDs, URLs, and IDs are masked automatically.{" "}
                  <strong>Client names and street addresses are NOT masked automatically</strong> — add any names to hide below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingAiAnalyze(null);
                  setAnalysisMode("deterministic_fallback");
                  setFallbackReason("local_only");
                }}
                className="min-h-[36px] rounded-full border border-[var(--glass-border-subtle)] px-3 text-xs font-semibold text-[var(--ink-navy)]"
              >
                Close
              </button>
            </div>

            <div className="space-y-1.5 text-xs">
              <label
                htmlFor="ai-preview-names-to-hide"
                className="block font-semibold text-[var(--ink-navy)]"
              >
                Names to hide (optional, comma-separated):
              </label>
              <input
                id="ai-preview-names-to-hide"
                type="text"
                value={namesToHideText}
                onChange={(e) => setNamesToHideText(e.target.value)}
                placeholder="e.g. Rohan, Sharma Clinic"
                className="min-h-[40px] w-full rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--ink-navy)]"
              />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--ink-navy)]">
                Exact masked payload sent to Gemini:
              </p>
              <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono text-xs leading-relaxed text-[var(--ink-navy)]">
                {
                  maskWithOffsetMap(pendingAiAnalyze.targetRaw, {
                    namesToHide: parseNamesToHide(namesToHideText),
                  }).maskedText
                }
              </pre>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingAiAnalyze(null);
                  setAnalysisMode("deterministic_fallback");
                  setFallbackReason("local_only");
                }}
                className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] px-4 text-xs font-semibold text-[var(--ink-navy)]"
              >
                Keep Local Only (Don&apos;t Send)
              </button>
              <button
                type="button"
                onClick={() => {
                  const payload = pendingAiAnalyze;
                  setPendingAiAnalyze(null);
                  setAiPreviewConfirmed(true);
                  try {
                    window.sessionStorage.setItem(AI_PREVIEW_SESSION_KEY, "1");
                  } catch {
                    // Ignore storage errors
                  }
                  void runAnalyze(payload.targetRaw, payload.effectiveOutage, true);
                }}
                className="cta-blue-pill min-h-[44px] rounded-full px-5 text-xs font-semibold"
              >
                Send Masked Text to AI
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-full bg-[#1E3FD8] px-5 py-3 text-xs font-semibold text-white shadow-xl"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
