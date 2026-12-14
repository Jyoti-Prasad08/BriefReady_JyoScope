import { z } from "zod";

export const DecisionKeySchema = z.enum([
  "deliverable",
  "pages_scope",
  "features",
  "exclusions",
  "deadline",
  "budget",
  "content",
  "assets_design",
  "responsibilities",
  "platform_tech",
  "hosting_deploy",
  "terms_acceptance",
]);

export const RequirementStatusSchema = z.enum([
  "Confirmed",
  "Excluded",
  "Unclear",
  "Needs Review",
  "Conflict Locked",
  "Missing",
]);

export const ProjectTypeSchema = z.enum(["website", "app", "design", "general"]);

export const WorkflowModeSchema = z.enum([
  "new_project",
  "revision_feedback",
  "internal_task",
]);

export const ProposedRequirementSchema = z.object({
  decision: DecisionKeySchema,
  slot_key: z.string(),
  proposed_status: z.enum(["Confirmed", "Excluded", "Unclear", "Missing"]),
  facet: z
    .enum(["requirement", "responsibility", "acceptance", "constraint"])
    .default("requirement"),
  summary: z.string(),
  evidence_quote: z.string().nullable(),
  contradicts_slot_key: z.string().nullable().default(null),
});

export const GeminiExtractionSchema = z.object({
  project_type: ProjectTypeSchema,
  requirements: z.array(ProposedRequirementSchema).max(30),
});

export const VerificationSpanSchema = z.object({
  startChar: z.number().int(),
  endChar: z.number().int(),
});

export const VerifiedRequirementSchema = ProposedRequirementSchema.extend({
  id: z.string(),
  origin_turn_id: z.number().int(),
  superseded_by_turn: z.number().int().nullable().default(null),
  final_status: RequirementStatusSchema,
  source: z.enum(["trackA", "hybrid_verified", "client_reply", "user"]),
  verification_status: z.enum([
    "verified_exact",
    "verified_normalized",
    "unverified_flagged",
    "not_applicable",
  ]),
  span: VerificationSpanSchema.nullable(),
  verifierTrace: z.array(z.string()),
});

export const DiffActionTypeSchema = z.enum([
  "PROMOTE",
  "SUPERSEDE",
  "CONFLICT_LOCK",
  "PROTECTED_DIFF",
]);

export const DiffActionSchema = z.object({
  id: z.string(),
  action: DiffActionTypeSchema,
  decision: DecisionKeySchema,
  slot_key: z.string(),
  existing_requirement_id: z.string().nullable().default(null),
  incoming_requirement_id: z.string(),
  turn_id: z.number().int(),
  requires_user_resolution: z.boolean(),
  resolution: z
    .enum(["pending", "keep_a", "keep_b", "keep_edit", "replace_with_incoming", "applied"])
    .default("pending"),
  note: z.string().nullable().default(null),
});

export const LedgerTurnSchema = z.object({
  turn_id: z.number().int(),
  raw_source: z.string(),
  masked_source: z.string(),
  created_at: z.string().optional(),
});

export const ScopeLedgerSchema = z.object({
  id: z.string(),
  project_type: ProjectTypeSchema,
  secondary_types: z.array(ProjectTypeSchema).optional(),
  workflow_mode: WorkflowModeSchema.optional(),
  turns: z.array(LedgerTurnSchema),
  requirements: z.array(VerifiedRequirementSchema),
  diff_actions: z.array(DiffActionSchema).default([]),
});

export const DraftFieldSchema = z.object({
  decision: DecisionKeySchema,
  label: z.string(),
  value: z.string(),
  status: RequirementStatusSchema,
  edited: z.boolean().default(false),
  source_requirement_ids: z.array(z.string()).default([]),
});

export const OptionLetterSchema = z.enum(["A", "B", "C", "D"]);
export const OptionFamilySchema = z.enum([
  "style",
  "tone",
  "speed",
  "budget_approx",
  "pages_approx",
]);

export const QuestionOptionSchema = z.object({
  letter: OptionLetterSchema,
  text: z.string(),
});

export const DraftQuestionSchema = z.object({
  id: z.string(),
  decision: DecisionKeySchema,
  question: z.string(),
  vague_quote: z.string().nullable().default(null),
  answered: z.boolean().default(false),
  answered_in_turn: z.number().int().nullable().default(null),
  options: z.array(QuestionOptionSchema).optional(),
  option_family: OptionFamilySchema.optional(),
});

export const UserDraftSchema = z.object({
  ledger_id: z.string(),
  project_type: ProjectTypeSchema,
  secondary_types: z.array(ProjectTypeSchema).optional(),
  workflow_mode: WorkflowModeSchema.optional(),
  fields: z.partialRecord(DecisionKeySchema, DraftFieldSchema),
  questions: z.array(DraftQuestionSchema).max(12),
  sign_off_text: z.string(),
  updated_at_turn: z.number().int(),
});

export type DecisionKey = z.infer<typeof DecisionKeySchema>;
export type RequirementStatus = z.infer<typeof RequirementStatusSchema>;
export type ProjectType = z.infer<typeof ProjectTypeSchema>;
export type WorkflowMode = z.infer<typeof WorkflowModeSchema>;
export type ProposedRequirement = z.infer<typeof ProposedRequirementSchema>;
export type GeminiExtraction = z.infer<typeof GeminiExtractionSchema>;
export type VerificationSpan = z.infer<typeof VerificationSpanSchema>;
export type VerifiedRequirement = z.infer<typeof VerifiedRequirementSchema>;
export type DiffActionType = z.infer<typeof DiffActionTypeSchema>;
export type DiffAction = z.infer<typeof DiffActionSchema>;
export type LedgerTurn = z.infer<typeof LedgerTurnSchema>;
export type ScopeLedger = z.infer<typeof ScopeLedgerSchema>;
export type DraftField = z.infer<typeof DraftFieldSchema>;
export type OptionLetter = z.infer<typeof OptionLetterSchema>;
export type OptionFamily = z.infer<typeof OptionFamilySchema>;
export type QuestionOption = z.infer<typeof QuestionOptionSchema>;
export type DraftQuestion = z.infer<typeof DraftQuestionSchema>;
export type UserDraft = z.infer<typeof UserDraftSchema>;
