# Audit Register — ADPA / SIDPA

> **RECONSTRUCTED DOCUMENT — not the original.**
> The original `Audit-Register.md` lived in the 2026-10-22 story session
> (`../adpa-story-1.2` worktree) and was never pushed. Reconstructed on
> 2026-12-15 from the references that survive in-repo
> (`Story-Execution-Register.md`, `docs/user-stories/epic-1-compliance-rule-calibration.md`,
> `.claude/skills/compliance-calibration/SKILL.md`). Only the Governance
> Exercises section's GOV-EX-001 entry is reconstructable with confidence; the
> Audit Findings section below marks what is known vs. lost. If the original is
> recovered, it supersedes this file.

Centralized register of audit findings and governance exercises — the tracking
home for work items that are real and must not be lost, but are not
code-shaped stories (and so do not belong in `Story-Execution-Register.md`).

## Audit Findings

| ID | Finding | Status |
|---|---|---|
| **AUDIT-001** | **Content of the original entry is not recoverable.** It is known only from one surviving reference: the `classify-audit-finding` TaskPolicy was derived from it as its first real case (`Story-Execution-Register.md`, "Why no TaskPolicy exists for this yet"). The finding's subject, severity, and resolution are recorded here as lost with the original file. | **Lost — content unknown** |

## Governance Exercises

Operational/data-verification exercises with no code deliverable — no contract,
no SKILL.md, no implementation. They are prerequisites to code-shaped work and
are tracked here rather than forced through `implement-story`'s RED→GREEN shape
(the category-of-one lesson from Story 1.1, 2026-10-22).

| ID | Exercise | Gates | Status |
|---|---|---|---|
| **GOV-EX-001** | **Live row-count check on `compliance_rule_results`.** Confirm real historical score data exists before any Stage 1 calibration is designed. Evidence basis: `EMPTY_TABLES_PURPOSE_AUDIT.md` (2026-07-05) found zero rows post-cutover; not re-verified since. | Story 1.3 (Stage 1 real calibration logic, `epic-1-compliance-rule-calibration.md`) | **Open** |

*Originally Story 1.1 of Epic 1; reclassified 2026-10-22 when the first real
`implement-story` run showed it had no code-shaped deliverable
(`Story-Execution-Register.md`, "First real finding").* The dependency of
Story 1.3 on its outcome is unchanged — only the tracking location moved.
