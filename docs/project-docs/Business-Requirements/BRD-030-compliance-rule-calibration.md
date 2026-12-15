# BRD-030: Compliance Rule Threshold Calibration

> **RECONSTRUCTED DOCUMENT — not the original.**
> The original BRD-030 was authored 2026-10-22 alongside ADR-030 in the
> `../adpa-story-1.2` worktree and was never pushed. Reconstructed on
> 2026-12-15 from the in-repo evidence trail (see ADR-030's header note for the
> full list). If the original is recovered, it supersedes this file.
> **Sources:** [ADR-030](../../07-architecture/ADR-030-compliance-and-standards-alignment-framework.md),
> `docs/user-stories/epic-1-compliance-rule-calibration.md`.

## 1. Problem statement

Compliance validation classifies every rule result with a shared default
threshold set (`pass: 80, warning: 60, fail: 40`,
`complianceValidationEngine.ts:987`). Rules whose real score distributions
differ from that assumption — naturally noisy rules in particular — generate
disproportionate false flags (`PARTIAL`/`NON_COMPLIANT` findings that do not
reflect genuine compliance problems). This erodes trust in the compliance
feature and pollutes the DRACO review workflow downstream of it.

## 2. Objectives

| # | Objective | Success signal |
|---|---|---|
| O1 | Each rule's thresholds reflect its own observed score behavior, not a global default | Flag rate per rule converges toward its true violation rate |
| O2 | Calibration is evidence-gated, never speculative | No calibration stage starts before its prerequisite (ADR-030 §3/§4.2) clears |
| O3 | The validation pipeline can never be broken or blocked by calibration | Compliance runs succeed regardless of calibration state (ADR-030 §4.5) |
| O4 | Rule weights remain governed, not optimized | `ComplianceRule.weight` is never modified by calibration (ADR-030 §4.4) |

## 3. Stakeholders

- **Compliance feature users** — receive fewer false flags; no behavior change
  until real calibration lands (cold-start fallback is `'standard'`).
- **DRACO reviewers** — override data becomes a candidate calibration reward
  signal, but only after rule-level attribution is designed (ADR-030 §4.2).
- **Platform/governance owners** — gain a precedent for evidence-gated,
  anti-corruption-layered feature delivery (Story 1.2 ran the full
  `implement-story` loop; see `Story-Execution-Register.md`).

## 4. Scope

**In scope**

- Per-rule threshold profiles (`strict | standard | lenient`) calibrated from
  real `compliance_rule_results` history (Stage 1, ADR-030 §4.1).
- The adapter boundary and its cold-start implementation (ADR-030 §4.5,
  delivered as Story 1.2).
- The data-prerequisite verification exercise (GOV-EX-001,
  `Audit-Register.md`).

**Out of scope**

- Calibration of `ComplianceRule.weight` (never, per ADR-030 §4.4).
- Adaptive/bandit calibration until `draco_overrides` gains rule-level
  attribution and the design is decided (Stage 2, ADR-030 §4.2).
- Any change to validation semantics beyond threshold resolution.

## 5. Requirements → stories

| Requirement | Story | Status |
|---|---|---|
| The anti-corruption boundary exists before any calibration logic | 1.2 — cold-start-only adapter | Built (commit `9318d1ea`) |
| Data prerequisite verified before Stage 1 design | 1.1 — reclassified as GOV-EX-001 | Tracked in `Audit-Register.md` |
| Real per-rule baselining from history | 1.3 — Stage 1 | Blocked on GOV-EX-001 |
| Attributed, ground-truth-gated adaptive calibration | 1.4 — Stage 2 | Placeholder; blocked on ADR-030 §4.2 decision |

## 6. Constraints

- **Evidence discipline:** acceptance criteria for blocked stories are not
  drafted in detail until their prerequisite clears (no designing against
  assumed data).
- **Non-commercial / internal-only status** of ADPA applies to any
  standards-aligned outputs produced by calibrated validation (README,
  "Intellectual Property & Standards Compliance").
- **Methodology provenance:** the story-execution methodology is adapted from
  SocialEngage's `implementation-methodology.md`; ADPA's own conventions
  (test layout, base branch) take precedence where they differ
  (`Story-Execution-Register.md`).
