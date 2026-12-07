import { z } from "zod";
import {
  DecisionKeySchema,
  ProjectTypeSchema,
  RequirementStatusSchema,
  ScopeLedgerSchema,
  UserDraftSchema,
} from "../schemas";

export const DRAFT_STORAGE_KEY = "briefready:v2:draft";

export const CustomChecklistItemSchema = z.object({
  id: z.string(),
  group: z.enum(["deliverables", "responsibilities", "notIncluded", "toBeConfirmed"]),
  decision: DecisionKeySchema,
  label: z.string(),
  summary: z.string(),
  status: RequirementStatusSchema,
});

export const SignOffPreferencesSchema = z.object({
  includeExcluded: z.boolean().default(true),
  includeRevisions: z.boolean().default(false),
  revisionsCount: z.number().int().min(1).max(10).default(2),
  projectTitle: z.string().default(""),
});

export const StoredWorkspaceDraftSchema = z.object({
  version: z.literal(2),
  savedAt: z.string(),
  rawText: z.string(),
  analyzedRawText: z.string().nullable().default(null),
  projectTypeChoice: z.union([z.literal("auto"), ProjectTypeSchema]).default("auto"),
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
});

export type CustomChecklistItem = z.infer<typeof CustomChecklistItemSchema>;
export type SignOffPreferences = z.infer<typeof SignOffPreferencesSchema>;
export type StoredWorkspaceDraft = z.infer<typeof StoredWorkspaceDraftSchema>;

export interface LoadDraftResult {
  draft: StoredWorkspaceDraft | null;
  corruptRecovered: boolean;
}

export function loadSavedDraft(): LoadDraftResult {
  if (typeof window === "undefined") {
    return { draft: null, corruptRecovered: false };
  }

  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) {
      return { draft: null, corruptRecovered: false };
    }

    const parsedJson: unknown = JSON.parse(raw);
    const parsed = StoredWorkspaceDraftSchema.safeParse(parsedJson);
    if (!parsed.success) {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      return { draft: null, corruptRecovered: true };
    }

    return { draft: parsed.data, corruptRecovered: false };
  } catch {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors in restricted environments
    }
    return { draft: null, corruptRecovered: true };
  }
}

export function saveDraft(data: Omit<StoredWorkspaceDraft, "version" | "savedAt">): boolean {
  if (typeof window === "undefined") {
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
    window.localStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify(validated.data)
    );
    return true;
  } catch {
    return false;
  }
}

export function clearSavedDraft(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
