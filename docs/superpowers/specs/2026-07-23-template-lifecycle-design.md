# template-lifecycle Design Spec

**Date**: 2026-07-23
**Status**: Implemented (retroactively documented alongside ADR-018)
**Feature ID**: template-lifecycle
**Skill**: `.agents/skills/adpa-template-lifecycle-pillar6/SKILL.md`
**ADR**: `docs/07-architecture/ADR-018-template-lifecycle-and-governed-feature-management.md`

---

## Purpose

Pillar 6 governs ADPA document templates as continuously audited, versioned, and self-improving assets rather than static text blobs. Every create, core-field update, and low-quality document generation closes back into template audits, regression detection, actionable prompt/structure recommendations, and aggregated health scoring.

## Requirements

| ID | Requirement | Primary Implementation |
|----|-------------|------------------------|
| REQ-005 | Template create/update (`lifecycle`, incremented version) and document quality audit score `< 70` (`document_failure`) trigger background DRACO template audits recording `template_version`, `trigger_type`, and `created_at`. | `DocumentTemplateService`, `TemplateController`, `qualityAuditService.ts`, `templateAuditService.ts` |
| REQ-006 | Detect >15% average quality drop over 30 days against the baseline of the first 10 audited documents (using a valid subquery), attach recent failure context, and rate-limit regression audits to max 1 per 12 hours per template. | `server/src/modules/template-lifecycle/qualityRegressionDetector.ts` |
| REQ-007 | Generate structured improvement suggestions (`issue_addressed`, `proposed_change`, `change_type`, `section`, `priority`) using cold-start static analysis for templates with < 5 audited documents and preferred-provider AI with fallback for >= 5 documents. | `server/src/services/templateImprovementService.ts` |
| REQ-008 | Track recommendation approvals (`reviewed_by`, `reviewed_at`, `status`), rejections (`rejection_reason`), and implementations (template version update + `avg_quality_before` capture). | `server/src/services/templateImprovementService.ts` |
| REQ-009 | Generate actionable system prompt optimization recommendations from prompt-related audit findings, preserve existing `{{variable}}` tokens, and version changes in `template_versions`. | `server/src/services/templateImprovementService.ts` |
| REQ-010 | Maintain `template_health_metrics` aggregating success rate (40%), average quality (40%), normalized usage (10%), and normalized audit count (10%), updated on a weekly schedule with daily regression sweeps; flag critical templates (`health_score < 60`) for admin review. | `server/src/modules/template-lifecycle/templateHealthService.ts`, `server/src/jobs/templateAnalysisJob.ts` |

## Contract Guards

Behavioral unit tests live in `server/src/__tests__/modules/template-lifecycle/pillar6-invariants.test.ts` and are executed via `cd server && npm run test:features -- template-lifecycle`.
