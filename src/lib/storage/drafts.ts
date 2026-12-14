import { z } from "zod";
import {
  DecisionKeySchema,
  ProjectTypeSchema,
  RequirementStatusSchema,
  ScopeLedgerSchema,
  UserDraftSchema,
  WorkflowModeSchema,
} from "../schemas";

export const DRAFT_STORAGE_KEY = "briefready:v2:draft";
export const BRIEF_INDEX_STORAGE_KEY = "briefready:v3:index";
export const PRIVACY_PREFS_STORAGE_KEY = "briefready:v3:privacy_prefs";

export const PrivacyPreferencesSchema = z.object({
  autoClearDays: z.number().int().min(1).max(365).nullable().default(null),
});

export type PrivacyPreferences = z.infer<typeof PrivacyPreferencesSchema>;

export const CustomChecklistItemSchema = z.object({
  id: z.string(),
  group: z.enum(["deliverables", "responsibilities", "notIncluded", "toBeConfirmed"]),
  decision: DecisionKeySchema,
  label: z.string(),
  summary: z.string(),
  status: RequirementStatusSchema,
});

export const MilestonePresetSchema = z.enum(["50_50", "40_30_30", "100"]);

export const ClientRelayCredentialsSchema = z.object({
  rid: z.string().min(1),
  rk: z.string().min(1),
});

export const SignOffPreferencesSchema = z.object({
  includeExcluded: z.boolean().default(true),
  includeRevisions: z.boolean().default(false),
  revisionsCount: z.number().int().min(1).max(10).default(2),
  projectTitle: z.string().default(""),
  milestonePreset: MilestonePresetSchema.optional(),
  paidMilestoneIds: z.array(z.string()).optional(),
  milestoneClientName: z.string().optional(),
  milestoneBuilderName: z.string().optional(),
  milestonePaymentNote: z.string().optional(),
});

export const StoredWorkspaceDraftSchema = z.object({
  version: z.literal(2),
  savedAt: z.string(),
  rawText: z.string(),
  analyzedRawText: z.string().nullable().default(null),
  projectTypeChoice: z.union([z.literal("auto"), ProjectTypeSchema]).default("auto"),
  workflowMode: WorkflowModeSchema.default("new_project"),
  simulateOutage: z.boolean().default(false),
  analysisMode: z
    .enum(["idle", "trackA_only", "hybrid_verified", "deterministic_fallback"])
    .default("idle"),
  fallbackReason: z.string().nullable().default(null),
  promptInjectionDetected: z.boolean().default(false),
  ledger: ScopeLedgerSchema.nullable().default(null),
  apiLedger: ScopeLedgerSchema.nullable().default(null),
  draft: UserDraftSchema.nullable().default(null),
  questionTone: z.enum(["chat", "email"]).default("chat"),
  checkedChecklistIds: z.array(z.string()).default([]),
  removedChecklistIds: z.array(z.string()).default([]),
  customChecklistItems: z.array(CustomChecklistItemSchema).default([]),
  signOffOptions: SignOffPreferencesSchema.default({
    includeExcluded: true,
    includeRevisions: false,
    revisionsCount: 2,
    projectTitle: "",
  }),
  clientRelay: ClientRelayCredentialsSchema.nullable().optional().default(null),
  scopeLocked: z.boolean().optional().default(false),
  demoFollowUpText: z.string().nullable().optional().default(null),
});

export const StoredBriefEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  updatedAt: z.string(),
  snapshot: StoredWorkspaceDraftSchema,
});

export const BriefIndexSchema = z.object({
  version: z.literal(3),
  activeId: z.string().min(1),
  briefs: z.array(StoredBriefEntrySchema).min(1),
});

export const BriefExportPayloadSchema = z.object({
  schema: z.literal("briefready-brief-v3"),
  exportedAt: z.string(),
  brief: StoredBriefEntrySchema,
});

export type CustomChecklistItem = z.infer<typeof CustomChecklistItemSchema>;
export type ClientRelayCredentials = z.infer<typeof ClientRelayCredentialsSchema>;
export type SignOffPreferences = z.infer<typeof SignOffPreferencesSchema>;
export type StoredWorkspaceDraft = z.infer<typeof StoredWorkspaceDraftSchema>;
export type StoredBriefEntry = z.infer<typeof StoredBriefEntrySchema>;
export type BriefIndex = z.infer<typeof BriefIndexSchema>;
export type BriefExportPayload = z.infer<typeof BriefExportPayloadSchema>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LoadDraftResult {
  draft: StoredWorkspaceDraft | null;
  corruptRecovered: boolean;
}

export interface LoadBriefIndexResult {
  index: BriefIndex;
  corruptRecovered: boolean;
  migratedFromV2: boolean;
  expiredPurged: boolean;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function makeBriefId(): string {
  return `brief_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyWorkspaceDraft(): StoredWorkspaceDraft {
  return {
    version: 2,
    savedAt: new Date().toISOString(),
    rawText: "",
    analyzedRawText: null,
    projectTypeChoice: "auto",
    workflowMode: "new_project",
    simulateOutage: false,
    analysisMode: "idle",
    fallbackReason: null,
    promptInjectionDetected: false,
    ledger: null,
    apiLedger: null,
    draft: null,
    questionTone: "chat",
    checkedChecklistIds: [],
    removedChecklistIds: [],
    customChecklistItems: [],
    signOffOptions: {
      includeExcluded: true,
      includeRevisions: false,
      revisionsCount: 2,
      projectTitle: "",
    },
    clientRelay: null,
    scopeLocked: false,
    demoFollowUpText: null,
  };
}

export function deriveBriefTitle(snapshot: StoredWorkspaceDraft): string {
  const projectTitle = snapshot.signOffOptions.projectTitle?.trim();
  if (projectTitle) return projectTitle.slice(0, 60);

  const firstLine = snapshot.rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (firstLine) {
    return firstLine.length > 42 ? `${firstLine.slice(0, 42).trimEnd()}...` : firstLine;
  }
  return "Untitled Brief";
}

export function createBriefEntry(
  snapshot: StoredWorkspaceDraft = createEmptyWorkspaceDraft(),
  title?: string,
  id: string = makeBriefId()
): StoredBriefEntry {
  const now = new Date().toISOString();
  const cleanTitle = title?.trim() || deriveBriefTitle(snapshot);
  return {
    id,
    title: cleanTitle,
    updatedAt: snapshot.savedAt || now,
    snapshot,
  };
}

export function loadSavedDraft(storage: StorageLike | null = getDefaultStorage()): LoadDraftResult {
  if (!storage) {
    return { draft: null, corruptRecovered: false };
  }

  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) {
      return { draft: null, corruptRecovered: false };
    }

    const parsedJson: unknown = JSON.parse(raw);
    const parsed = StoredWorkspaceDraftSchema.safeParse(parsedJson);
    if (!parsed.success) {
      storage.removeItem(DRAFT_STORAGE_KEY);
      return { draft: null, corruptRecovered: true };
    }

    return { draft: parsed.data, corruptRecovered: false };
  } catch {
    try {
      storage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors in restricted environments
    }
    return { draft: null, corruptRecovered: true };
  }
}

export function saveDraft(
  data: Omit<StoredWorkspaceDraft, "version" | "savedAt">,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) {
    return false;
  }

  try {
    const payload: StoredWorkspaceDraft = {
      ...data,
      version: 2,
      savedAt: new Date().toISOString(),
    };
    const validated = StoredWorkspaceDraftSchema.safeParse(payload);
    if (!validated.success) {
      return false;
    }
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(validated.data));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedDraft(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(DRAFT_STORAGE_KEY);
    storage.removeItem(BRIEF_INDEX_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function saveBriefIndex(
  index: BriefIndex,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    const validated = BriefIndexSchema.safeParse(index);
    if (!validated.success) return false;
    storage.setItem(BRIEF_INDEX_STORAGE_KEY, JSON.stringify(validated.data));
    const active =
      validated.data.briefs.find((b) => b.id === validated.data.activeId) ??
      validated.data.briefs[0];
    if (active) {
      storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(active.snapshot));
    }
    return true;
  } catch {
    return false;
  }
}

export function loadPrivacyPrefs(
  storage: StorageLike | null = getDefaultStorage()
): PrivacyPreferences {
  if (!storage) return { autoClearDays: null };
  try {
    const raw = storage.getItem(PRIVACY_PREFS_STORAGE_KEY);
    if (!raw) return { autoClearDays: null };
    const parsed = PrivacyPreferencesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : { autoClearDays: null };
  } catch {
    return { autoClearDays: null };
  }
}

export function savePrivacyPrefs(
  prefs: PrivacyPreferences,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    const validated = PrivacyPreferencesSchema.safeParse(prefs);
    if (!validated.success) return false;
    storage.setItem(PRIVACY_PREFS_STORAGE_KEY, JSON.stringify(validated.data));
    return true;
  } catch {
    return false;
  }
}

function isTimestampExpired(
  isoString: string | undefined,
  autoClearDays: number | null,
  nowMs: number
): boolean {
  if (!autoClearDays || autoClearDays <= 0 || !isoString) return false;
  const parsed = Date.parse(isoString);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed > autoClearDays * 86_400_000;
}

/**
 * Loads the v3 multi-brief index, migrating any existing v2 single draft seamlessly
 * and enforcing optional N-day auto-clear expiration.
 */
export function loadBriefIndex(
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now()
): LoadBriefIndexResult {
  const makeFreshIndex = (): BriefIndex => {
    const entry = createBriefEntry(createEmptyWorkspaceDraft(), "Brief 1");
    return { version: 3, activeId: entry.id, briefs: [entry] };
  };

  if (!storage) {
    return {
      index: makeFreshIndex(),
      corruptRecovered: false,
      migratedFromV2: false,
      expiredPurged: false,
    };
  }

  const privacyPrefs = loadPrivacyPrefs(storage);
  let corruptRecovered = false;
  let expiredPurged = false;
  try {
    const rawIndex = storage.getItem(BRIEF_INDEX_STORAGE_KEY);
    if (rawIndex) {
      const parsedJson: unknown = JSON.parse(rawIndex);
      const parsed = BriefIndexSchema.safeParse(parsedJson);
      if (parsed.success) {
        const latestIso = parsed.data.briefs.reduce<string>(
          (latest, b) =>
            Date.parse(b.snapshot.savedAt || b.updatedAt) > Date.parse(latest)
              ? b.snapshot.savedAt || b.updatedAt
              : latest,
          parsed.data.briefs[0].snapshot.savedAt ||
            parsed.data.briefs[0].updatedAt
        );
        if (isTimestampExpired(latestIso, privacyPrefs.autoClearDays, nowMs)) {
          clearSavedDraft(storage);
          expiredPurged = true;
        } else {
          const hasActive = parsed.data.briefs.some(
            (b) => b.id === parsed.data.activeId
          );
          const normalized: BriefIndex = hasActive
            ? parsed.data
            : { ...parsed.data, activeId: parsed.data.briefs[0].id };
          return {
            index: normalized,
            corruptRecovered: false,
            migratedFromV2: false,
            expiredPurged: false,
          };
        }
      } else {
        storage.removeItem(BRIEF_INDEX_STORAGE_KEY);
        corruptRecovered = true;
      }
    }
  } catch {
    try {
      storage.removeItem(BRIEF_INDEX_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    corruptRecovered = true;
  }

  // Migrate from v2 single draft if present
  const legacy = loadSavedDraft(storage);
  if (legacy.corruptRecovered) {
    corruptRecovered = true;
  }
  if (legacy.draft) {
    if (
      isTimestampExpired(
        legacy.draft.savedAt,
        privacyPrefs.autoClearDays,
        nowMs
      )
    ) {
      clearSavedDraft(storage);
      expiredPurged = true;
    } else {
      const migratedEntry = createBriefEntry(legacy.draft);
      const migratedIndex: BriefIndex = {
        version: 3,
        activeId: migratedEntry.id,
        briefs: [migratedEntry],
      };
      saveBriefIndex(migratedIndex, storage);
      return {
        index: migratedIndex,
        corruptRecovered,
        migratedFromV2: true,
        expiredPurged: false,
      };
    }
  }

  const fresh = makeFreshIndex();
  if (!expiredPurged) {
    saveBriefIndex(fresh, storage);
  }
  return {
    index: fresh,
    corruptRecovered,
    migratedFromV2: false,
    expiredPurged,
  };
}

export function getActiveBrief(index: BriefIndex): StoredBriefEntry {
  return index.briefs.find((b) => b.id === index.activeId) ?? index.briefs[0];
}

export function updateActiveBriefSnapshot(
  index: BriefIndex,
  data: Omit<StoredWorkspaceDraft, "version" | "savedAt">
): BriefIndex {
  const now = new Date().toISOString();
  const snapshot: StoredWorkspaceDraft = {
    ...data,
    version: 2,
    savedAt: now,
  };
  return {
    ...index,
    briefs: index.briefs.map((entry) =>
      entry.id === index.activeId
        ? { ...entry, updatedAt: now, snapshot }
        : entry
    ),
  };
}

export function createNewBrief(
  index: BriefIndex,
  title?: string
): { index: BriefIndex; created: StoredBriefEntry } {
  const nextTitle = title?.trim() || `Brief ${index.briefs.length + 1}`;
  const created = createBriefEntry(createEmptyWorkspaceDraft(), nextTitle);
  return {
    created,
    index: {
      ...index,
      activeId: created.id,
      briefs: [...index.briefs, created],
    },
  };
}

export function switchActiveBrief(index: BriefIndex, id: string): BriefIndex {
  if (!index.briefs.some((b) => b.id === id)) {
    return index;
  }
  return { ...index, activeId: id };
}

export function renameBrief(index: BriefIndex, id: string, title: string): BriefIndex {
  const trimmed = title.trim();
  if (!trimmed) return index;
  const now = new Date().toISOString();
  return {
    ...index,
    briefs: index.briefs.map((b) =>
      b.id === id ? { ...b, title: trimmed.slice(0, 80), updatedAt: now } : b
    ),
  };
}

export function deleteBrief(index: BriefIndex, id: string): BriefIndex {
  const remaining = index.briefs.filter((b) => b.id !== id);
  if (remaining.length === 0) {
    const fallback = createBriefEntry(createEmptyWorkspaceDraft(), "Brief 1");
    return { version: 3, activeId: fallback.id, briefs: [fallback] };
  }
  const nextActiveId =
    index.activeId === id ? remaining[0].id : index.activeId;
  return {
    ...index,
    activeId: nextActiveId,
    briefs: remaining,
  };
}

export function serializeBriefExport(entry: StoredBriefEntry): string {
  const payload: BriefExportPayload = {
    schema: "briefready-brief-v3",
    exportedAt: new Date().toISOString(),
    brief: entry,
  };
  return JSON.stringify(payload, null, 2);
}

export type ParseImportedBriefResult =
  | { ok: true; entry: StoredBriefEntry }
  | { ok: false; error: string };

export function parseImportedBriefJson(rawJson: string): ParseImportedBriefResult {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "Invalid JSON file. Current brief was not modified." };
  }

  const envelope = BriefExportPayloadSchema.safeParse(parsedJson);
  if (envelope.success) {
    return { ok: true, entry: envelope.data.brief };
  }

  const singleEntry = StoredBriefEntrySchema.safeParse(parsedJson);
  if (singleEntry.success) {
    return { ok: true, entry: singleEntry.data };
  }

  return {
    ok: false,
    error: "File does not match BriefReady brief format. Current brief was not modified.",
  };
}

export type ImportBriefResult =
  | { ok: true; index: BriefIndex; imported: StoredBriefEntry }
  | { ok: false; error: string };

export function importBriefIntoIndex(
  index: BriefIndex,
  rawJson: string
): ImportBriefResult {
  const parsed = parseImportedBriefJson(rawJson);
  if (!parsed.ok) {
    return parsed;
  }

  const existingIds = new Set(index.briefs.map((b) => b.id));
  const uniqueId = existingIds.has(parsed.entry.id)
    ? makeBriefId()
    : parsed.entry.id;

  const imported: StoredBriefEntry = {
    ...parsed.entry,
    id: uniqueId,
    title: parsed.entry.title.trim() || deriveBriefTitle(parsed.entry.snapshot),
    updatedAt: new Date().toISOString(),
  };

  return {
    ok: true,
    imported,
    index: {
      ...index,
      activeId: imported.id,
      briefs: [...index.briefs, imported],
    },
  };
}
