# ADR 030: Compliance & Standards Alignment Framework

> **RECONSTRUCTED DOCUMENT — not the original.**
> The original ADR-030 was authored 2026-10-22 in an isolated story worktree
> (`../adpa-story-1.2`, branch `feat/story-1.2`) that was torn down after the
> story merged, and was never pushed to the remote. This version was
> reconstructed on 2026-12-15 from the in-repo evidence trail:
> `docs/user-stories/epic-1-compliance-rule-calibration.md`,
> `.claude/skills/compliance-calibration/SKILL.md`,
> `docs/project-docs/Story-Execution-Register.md`, `docs/implementation-log.md`,
> `docs/07-architecture/EMPTY_TABLES_PURPOSE_AUDIT.md`, and verified code facts
> (`server/src/modules/compliance/`, `server/src/services/dracoService.ts`).
> Section numbering follows the anchors (§3, §4.1–§4.5) cited by those
> documents. If the original is ever recovered, it supersedes this file.

## 1. Status
**Accepted (2026-10-22)** — Story 1.2 was implemented and merged against this
ADR the same day (commit `9318d1ea`). This file is a 2026-12-15 reconstruction
of the original, which was lost before it could be committed (see header note).

## 2. Context

The compliance validation engine scores documents against rulesets (PMBOK,
BABOK, DMBOK — `server/src/modules/compliance/rulesets/`) and classifies each
rule result using thresholds. Today every rule effectively shares one hardcoded
threshold set: `complianceValidationEngine.ts:987` falls back to
`{ pass: 80, warning: 60, fail: 40 }` when a rule's `validationConfig.thresholds`
is absent. The consequences observed in practice:

- **Naturally noisy rules generate disproportionate false flags.** Rules whose
  real-world score distributions are wide or shifted relative to the shared
  80/60/40 cutoffs produce repeated `PARTIAL`/`NON_COMPLIANT` findings that do
  not reflect genuine compliance problems, eroding trust in the compliance
  feature and the DRACO review workflow built on top of it.
- **The data needed to calibrate exists structurally but not yet factually.**
  `compliance_rule_results` (per-rule pass/fail/partial detail, written by
  `complianceValidationEngine.ts:1209`) is wired, but the 2026-07-05
  post-cutover audit (`EMPTY_TABLES_PURPOSE_AUDIT.md`) found it held **zero
  rows** — matching the old Supabase source — and nothing since then has
  confirmed that real historical scores have accumulated.
- **The `agent-learning` TaskPolicy mechanism known from SocialEngage does not
  exist in ADPA's codebase.** Any future adaptive calibration must cross that
  boundary deliberately, not by import.

## 3. Evidence audit (data prerequisite)

Before any calibration logic consumes history, a **live row-count check** on
`compliance_rule_results` must confirm real data exists in the shape Stage 1
assumes. The zero-row finding dates to 2026-07-05; it has not been re-verified
since. This check is tracked as governance exercise **GOV-EX-001** in
`docs/project-docs/Audit-Register.md` and gates Story 1.3. Until it clears, no
calibration stage may be designed in detail, to avoid building against data
that may not exist in the assumed shape.

## 4. Decision

Compliance rule thresholds are calibrated per rule in two stages, each gated on
its own real prerequisite, with a cold-start-safe anti-corruption boundary
built first.

### 4.1 Stage 1 — offline statistical baselining

For each `ComplianceRule` with sufficient real history in
`compliance_rule_results`, compute an offline statistical baseline of that
rule's own score distribution and derive a threshold profile from it. Profiles
are one of `strict | standard | lenient` (`ComplianceThresholdProfile`); a
profile maps to concrete `thresholds.pass/warning/fail` values. Stage 1 is a
batch, offline concern — it never runs inside the validation request path.

### 4.2 Stage 2 — gated bandit calibration

Later, an `agent-learning` `TaskPolicy` bandit may adapt profiles, **gated on a
real ground-truth reward**. The candidate reward signal is DRACO override
behavior — but `draco_overrides` (`server/src/services/dracoService.ts:498`)
currently has **no `ruleId` column** (only `review_id`, `document_id`,
`user_id`, `reason`, `override_at`), so overrides cannot be attributed to
individual rules. Two resolution options exist:

1. Add a `rule_id` column to `draco_overrides` and backfill from review detail.
2. Attribute via the join path review → document → validated rules.

Neither is decided; Stage 2 is not a story until one is. Story 1.4 exists only
as a placeholder row in the epic for visibility.

### 4.3 Prerequisite gates

- Stage 1 (Story 1.3) is blocked on GOV-EX-001 (§3) confirming real data exists.
- Stage 2 (Story 1.4) is blocked on the `draco_overrides` rule-level attribution
  decision (§4.2).
- Acceptance criteria for blocked stories are not drafted in detail until their
  prerequisite clears.

### 4.4 Weight immutability

Calibration must **never** modify `ComplianceRule.weight`. Only
`thresholds.pass/warning/fail` may be calibrated. Rule weights encode
deliberate governance priority and stay static under this ADR.

### 4.5 Anti-corruption layer (built first)

`complianceValidationEngine.ts` must never import `agent-learning` (or any
future calibration internals) directly. All calibration lookups go through a
single `ComplianceCalibrationPolicyAdapter` with the interface:

```ts
export type ComplianceThresholdProfile = 'strict' | 'standard' | 'lenient'
export interface ComplianceCalibrationPolicyAdapter {
  resolveProfile(ruleId: string): Promise<ComplianceThresholdProfile>
}
```

The adapter must fall back to `'standard'` whenever the calibration backend is
unavailable or a rule is cold-start, and must never throw into the validation
pipeline — a calibration problem can never block a compliance run. The
cold-start implementation (`coldStartComplianceCalibrationAdapter`,
`server/src/modules/compliance/complianceCalibrationPolicyAdapter.ts`) returns
`'standard'` unconditionally and was delivered first (Story 1.2), so the
boundary exists before any real calibration logic does. Note the adapter is not
yet called by the engine — wiring it at the `complianceValidationEngine.ts:987`
thresholds fallback site is deliberately scoped as later work.

## 5. Consequences

- The validation pipeline is insulated from both the absence and the eventual
  arrival of adaptive calibration.
- Calibration rollouts are gated on evidence (real rows, decided attribution
  design) rather than optimism, at the cost of Stage 1/2 sitting blocked until
  cheap verification exercises run.
- The `'standard'` fallback means behavior is unchanged for every rule until
  real calibration lands — no regression risk from this ADR itself.

## 6. Related

- Epic/story trail: `docs/user-stories/epic-1-compliance-rule-calibration.md`
- Execution evidence: `docs/project-docs/Story-Execution-Register.md`,
  `docs/implementation-log.md`
- Component skill: `.claude/skills/compliance-calibration/SKILL.md`
- Data prerequisite evidence: `docs/07-architecture/EMPTY_TABLES_PURPOSE_AUDIT.md`
  (2026-07-05), GOV-EX-001 in `docs/project-docs/Audit-Register.md`
