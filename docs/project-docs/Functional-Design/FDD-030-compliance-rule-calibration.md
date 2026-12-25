# FDD-030: Compliance Rule Threshold Calibration — Functional Design

> **RECONSTRUCTED DOCUMENT — not the original.**
> The original FDD-030 was authored 2026-10-22 alongside ADR-030 in the
> `../adpa-story-1.2` worktree and was never pushed. Reconstructed on
> 2026-12-15 from the in-repo evidence trail and the shipped Story 1.2 code
> (see ADR-030's header note for the full list). If the original is recovered,
> it supersedes this file.
> **Sources:** [ADR-030](../../07-architecture/ADR-030-compliance-and-standards-alignment-framework.md),
> [BRD-030](../Business-Requirements/BRD-030-compliance-rule-calibration.md),
> `server/src/modules/compliance/complianceCalibrationPolicyAdapter.ts` (shipped).

## 1. Overview

Functional design for calibrating `ComplianceRule` threshold profiles per
ADR-030. Stage 1's design is intentionally not detailed here — it is blocked on
GOV-EX-001 confirming real `compliance_rule_results` data exists (ADR-030 §3,
§4.3). What is specified: the adapter boundary (built), its contract (tested),
and the constraints every future stage inherits.

## 2. Adapter boundary (built — Story 1.2)

**Module:** `server/src/modules/compliance/complianceCalibrationPolicyAdapter.ts`

```ts
export type ComplianceThresholdProfile = 'strict' | 'standard' | 'lenient'

export interface ComplianceCalibrationPolicyAdapter {
  resolveProfile(ruleId: string): Promise<ComplianceThresholdProfile>
}
```

**Cold-start implementation:** `coldStartComplianceCalibrationAdapter` —
deterministically returns `'standard'` for every input, unconditionally.
Internal failure containment is built into the contract: the adapter never
rejects; any future real implementation must swallow internal errors and
resolve to the safe default (ADR-030 §4.5).

**Contract:** `server/src/__tests__/modules/compliance/complianceCalibrationPolicyAdapter.test.ts`
— 4 cases (AC0 unconditional `'standard'`; AC0b input-shape independence
including empty/oversized rule ids; AC1 regression guard on the engine's
imports; AC2 never-throw behavior). Runs under `jest.config.unit.js` (no live
DB required).

## 3. Call site (future wiring — deliberately not done in Story 1.2)

The engine resolves thresholds at `complianceValidationEngine.ts:987`:

```ts
const thresholds = rule.validationConfig.thresholds || { pass: 80, warning: 60, fail: 40 };
```

Wiring the adapter in means resolving the rule's profile here (falling back to
the hardcoded defaults when the profile is `'standard'` or resolution fails),
scoped as a later story. Until then the adapter is standalone; AC1's contract
test guards that the engine has no direct `agent-learning` import (note: the
current guard matches only literal `agent-learning`/`agent_learning` module
specifiers — broadening it to any import path containing `agent[-_]learning`
is a known hardening item for the wiring story).

## 4. Stage 1 design (placeholder — blocked on GOV-EX-001)

Offline batch job reading `compliance_rule_results` history, computing per-rule
score distributions, and emitting threshold profiles. Not designed in detail
until the row-count verification (GOV-EX-001, `Audit-Register.md`) confirms the
data exists in the assumed shape (ADR-030 §4.3).

## 5. Stage 2 design (placeholder — blocked on attribution decision)

An `agent-learning` `TaskPolicy` bandit adapting profiles from ground-truth
rewards. Blocked on the `draco_overrides` rule-level attribution decision
(ADR-030 §4.2): `dracoService.ts:498` inserts without any `rule_id` column
today. Neither resolution option is decided; no design is drafted.

## 6. Load-bearing constraints (inherited from ADR-030)

1. **Never calibrate `ComplianceRule.weight`** — only `thresholds.pass/warning/fail`
   (§4.4).
2. **Engine stays unaware of calibration internals** — all lookups via the
   adapter (§4.5).
3. **Never throw into the validation pipeline** — resolve `'standard'` on any
   internal failure or cold-start rule (§4.5).
4. **No stage starts ahead of its own real prerequisite** (§4.3).
