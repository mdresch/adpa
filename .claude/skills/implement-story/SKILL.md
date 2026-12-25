# Skill: implement-story

> **RECONSTRUCTED DOCUMENT — not the original.**
> The original `.claude/skills/implement-story/SKILL.md` was authored in the
> 2026-10-22 story session and was never pushed; only its effects survive
> (Story 1.2's execution trail). Reconstructed on 2026-12-15 from
> `docs/project-docs/Story-Execution-Register.md`, `docs/implementation-log.md`,
> `.claude/skills/compliance-calibration/SKILL.md`, and
> `docs/user-stories/epic-1-compliance-rule-calibration.md`. If the original is
> recovered, it supersedes this file.

Execute one code-shaped user story end-to-end with full traceability: contract
written before implementation, every step's completion recorded as it happens,
nothing merged without validation. Methodology adapted from SocialEngage's
`implementation-methodology.md`; where the two projects' conventions differ,
**ADPA's real conventions win** (confirmed differences are noted inline below).

## Scope rule (apply before Step 0)

This skill is for **code-shape stories** — stories with a RED→GREEN
deliverable (contract test, implementation, component SKILL.md). If, on
actually running the loop, the story turns out to have no code deliverable
(operational/data-verification work), do **not** invent a lighter-weight story
variant for a category of one: reclassify it as a **Governance Exercise
(`GOV-EX-NNN`)** in `docs/project-docs/Audit-Register.md`, record the
reclassification, and move on. Precedent: Story 1.1 → GOV-EX-001 (2026-10-22).

## The steps (0–8)

### Step 0 — Worktree
Create an isolated worktree for the story: `../adpa-story-<id>` on branch
`feat/story-<id>`. **Base branch is `adpa-project-charter` (ADPA's default),
not `main`** — verified the hard way by a real failed attempt before the
correction (2026-10-22). Gotcha: `git worktree add` does not carry
`node_modules`; create the junction/link yourself before running tests.

### Step 1 — Spec pyramid read
Read the story's spec chain top-down: ADR → BRD → FDD → the epic/story file.
Do not proceed if any link in the chain is missing or stale — fix the chain
first (an unanchored story produces unfalsifiable work).

### Step 2 — Intent stated
State, in one or two sentences inside the story file, what this story is
actually for — the boundary or behavior change, not the mechanics. (Story 1.2's
statement: the anti-corruption boundary must exist before any real calibration
logic does.)

### Step 3 — Contract (RED)
Write the contract test **first**, before implementation. **ADPA's contract
location is `server/src/__tests__/modules/<module>/`** — not SocialEngage's
`contracts/epic-<N>/story-X.Y...` layout (confirmed against an existing test
file, e.g. `pillar4-invariants.test.ts`, before writing a new one). Check the
real convention every time; do not assume it carried over. Run it and watch it
fail for the right reason.

### Step 4 — Component SKILL.md
Create or update the component's skill at `.claude/skills/<component>/SKILL.md`
with its governing ADR/story, real contract file path, load-bearing constraints
(verified against code, not assumed), and real call-site relationships —
including what is deliberately *not* wired yet. Mark any constraint that came
from direct code inspection (file:line) so future readers can re-verify.

### Step 5 — Implement (GREEN)
Write the smallest implementation that satisfies the contract. Honor the
constraints recorded in Step 4 (e.g. never throw into the caller; safe
defaults). No scope beyond the story's acceptance criteria.

### Step 6 — Validate
Run the contract under the appropriate jest config. **Unit contracts run under
`jest.config.unit.js`** (no live-DB lifecycle management). Note any environment
friction actually encountered (e.g. the missing worktree `node_modules`) so the
next story doesn't rediscover it.

### Step 7 — Log
Append one entry to `docs/implementation-log.md` (append-only, never edited):
story/ADR, contract file and result, SKILL.md touched, files touched, commit
hash (backfilled after committing), and any real divergence found from assumed
conventions. Record the story's completed steps in
`docs/project-docs/Story-Execution-Register.md` as they actually completed —
evidence for a future step-confirmation TaskPolicy, not inference after the
fact.

### Step 8 — Merge
Merge the story branch back into `adpa-project-charter` (fast-forward when
history allows), tear down the worktree and story branch, and verify the
register/log entries landed in the merge.

## Policy-derivation discipline

Do not build a TaskPolicy (e.g. "did this story's steps actually complete
correctly?") until it has at least one real case to derive from — every real
policy so far followed a real case (`classify-audit-finding` ← AUDIT-001;
`validate-plan-dependency` ← four real sequencing corrections). A policy built
from zero cases invents its decision shape rather than deriving it. The
register exists so the first real story run produces exactly that case.
