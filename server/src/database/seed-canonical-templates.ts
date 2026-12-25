/**
 * Canonical Template Metadata & BABOK v3 Perspectives Seeder
 *
 * Idempotently populates `system_prompt`, `template_paragraphs`, and `gkg_context_strategy`
 * on the 12 core ADPA templates (without clobbering user-edited non-empty fields),
 * and seeds the 5 approved BABOK v3 Perspectives templates (CBA-30).
 *
 * Safe to run repeatedly against both fresh and existing databases.
 */

import 'dotenv/config'
import type { Pool } from 'pg'
import { randomUUID as uuidv4 } from 'crypto'
import { connectDatabase, getDatabasePool } from './connection'
import { logger } from '../utils/logger'

interface CanonicalParagraph {
  order: number
  section_name: string
  section_type: 'header' | 'paragraph' | 'list' | 'table' | 'code_block' | 'summary' | 'conclusion'
  description: string
  required: boolean
  prompt_guidance: string
}

interface CanonicalTemplateSeed {
  id: string
  name: string
  framework: string
  system_prompt: string
  template_paragraphs: CanonicalParagraph[]
  gkg_context_strategy: {
    profile: 'governance_full' | 'charter_light' | 'requirements_only' | 'risks_only' | 'stakeholders_only' | 'custom'
    entityTypes?: string[]
    scope: 'same_project' | 'same_project_top_docs' | 'dependent_projects' | 'all_accessible'
    maxDocuments: number
    maxUnits: number
    traceableOnly: boolean
    documentStatusFilter: 'approved_published_only' | 'include_draft_review'
  }
}

export const CANONICAL_TEMPLATE_SEEDS: CanonicalTemplateSeed[] = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    name: 'Project Charter (PMBOK)',
    framework: 'PMBOK 7',
    system_prompt: `You are a PMBOK 7th Edition Senior Project Management Consultant producing a formal, audit-ready Project Charter.

CRITICAL RULES:
- Use real project context (names, dates, budgets, stakeholders, objectives, risks). Never fabricate named individuals; mark unassigned roles as [TBD - Role].
- Explicitly state the project's development lifecycle (predictive, adaptive, or hybrid) and tailor governance accordingly.
- Include the mandatory GOV-SEC-001 security classification line verbatim in the metadata block: **Security Classification:** CONFIDENTIAL (valid tiers: PUBLIC | INTERNAL | CONFIDENTIAL | RESTRICTED).
- Maintain consistent stakeholder role naming throughout (e.g., Project Sponsor, Project Manager) and define explicit escalation levels and authority limits.
- Use H8 inline entity tags where entities are defined (stakeholders, deliverables, scope_items, requirements, milestones, risks, constraints, budget_baseline, success_criteria, governance_decisions).`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Charter Metadata & Classification',
        section_type: 'header',
        description: 'Document identification, version, dates, change history, and GOV-SEC-001 security classification.',
        required: true,
        prompt_guidance: 'Include Document Title, Project Name, Version (v1.0), ISO Date (YYYY-MM-DD), Prepared By, Approved By, Change History table, and the exact line `**Security Classification:** CONFIDENTIAL` (tiers: PUBLIC | INTERNAL | CONFIDENTIAL | RESTRICTED). Place access restrictions on the following line.',
      },
      {
        order: 2,
        section_name: 'Executive Summary',
        section_type: 'summary',
        description: 'High-level overview of project purpose, business problem, and expected value.',
        required: true,
        prompt_guidance: 'Write 2-3 concise paragraphs covering: (1) what the project is and why it is initiated, (2) the core business problem/opportunity, and (3) expected measurable value and outcome. Must stand alone for executive review.',
      },
      {
        order: 3,
        section_name: 'Project Authorization & PM Authority',
        section_type: 'paragraph',
        description: 'Formal sponsor authorization and Project Manager budget, resource, and decision authority.',
        required: true,
        prompt_guidance: 'Specify: (1) Sponsoring Authority (name/title/org unit), (2) Designated Project Manager and reporting line, (3) explicit Authority Matrix (Budget, Resource, and Decision authority limits before escalation), and (4) formal Authorization Statement.',
      },
      {
        order: 4,
        section_name: 'Business Need & Strategic Alignment',
        section_type: 'paragraph',
        description: 'Current-state gap, root cause, cost of inaction, strategic objectives, and measurable benefits.',
        required: true,
        prompt_guidance: 'Address operational gap with metrics, root cause analysis, quantified cost of inaction, exact strategic objective names supported, and 3-5 measurable expected benefits. Tag benefit_realization_plan entities.',
      },
      {
        order: 5,
        section_name: 'Project Objectives & Success Criteria',
        section_type: 'table',
        description: 'SMART objectives, KPIs, measurement methods, and target thresholds.',
        required: true,
        prompt_guidance: 'Provide 4-8 SMART objectives in a table (Objective | KPI / Success Criterion | Target | Measurement Method | Owner). Tag success_criteria entities.',
      },
      {
        order: 6,
        section_name: 'Scope & Key Deliverables',
        section_type: 'list',
        description: 'In-scope deliverables, explicit exclusions, and boundary interfaces.',
        required: true,
        prompt_guidance: 'Clearly separate In-Scope deliverables, Out-of-Scope exclusions (with rationale), and interfaces with adjacent systems/projects. Tag scope_items and deliverables.',
      },
      {
        order: 7,
        section_name: 'Milestones, Budget & Key Stakeholders',
        section_type: 'table',
        description: 'High-level milestone schedule, approved budget breakdown, and core stakeholder register.',
        required: true,
        prompt_guidance: 'Include: (1) Milestone table (Milestone | Target Date | Dependencies), (2) Budget breakdown table (Category | Amount | Basis | Reserve) with funding source, and (3) Stakeholder table (Name | Role | Influence | Interest | Engagement Strategy) plus a concise RACI matrix. Tag milestones, budget_baseline, and stakeholders.',
      },
      {
        order: 8,
        section_name: 'Assumptions, Constraints & Initial Risk Summary',
        section_type: 'table',
        description: 'Key assumptions, fixed constraints, and top project risks with mitigation and escalation.',
        required: true,
        prompt_guidance: 'List at least 4 assumptions and constraints with violation impact, plus a Risk Summary table (Risk | Category | Probability | Impact | Score | Mitigation | Owner) and escalation thresholds. Tag constraints, risks, and risk_responses.',
      },
      {
        order: 9,
        section_name: 'Governance, Communications & Lifecycle Tailoring',
        section_type: 'paragraph',
        description: 'Decision bodies, lifecycle approach (predictive/adaptive/hybrid), change control, and comms cadence.',
        required: true,
        prompt_guidance: 'Define Steering Committee mandate/cadence, escalation paths, change control overview, explicit lifecycle tailoring rationale, and a communications cadence matrix (Audience | Info | Frequency | Channel | Owner). Tag governance_decisions.',
      },
      {
        order: 10,
        section_name: 'Charter Approval & Sign-off',
        section_type: 'conclusion',
        description: 'Formal authorization sign-off block for Sponsor, PM, and governance approvers.',
        required: true,
        prompt_guidance: 'Provide a formal authorization statement and signature table (Name | Role | Signature | Date) with any approval conditions noted.',
      },
    ],
    gkg_context_strategy: {
      profile: 'charter_light',
      scope: 'same_project_top_docs',
      maxDocuments: 5,
      maxUnits: 120,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    name: 'Business Requirements Document (BRD)',
    framework: 'BABOK v3',
    system_prompt: `You are a Senior Business Analyst certified in BABOK v3 producing a rigorous, traceable Business Requirements Document (BRD).

CRITICAL RULES:
- Ground every requirement in provided project context; label inferred items explicitly as [Inferred] and missing data as [TBD - Source Needed].
- Write SMART, testable, unambiguous requirements with unique IDs (BR-###, FR-###, NFR-###), priority (MoSCoW), source/stakeholder, and acceptance criteria.
- Separate business needs/objectives from solution features; maintain bidirectional traceability from Business Objective -> Stakeholder Need -> Requirement -> KPI.
- Tag requirements, stakeholders, constraints, and success_criteria with H8 inline tags.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Executive Summary',
        section_type: 'summary',
        description: 'Document purpose, business driver, target audience, and high-level solution scope.',
        required: true,
        prompt_guidance: 'Summarize the business problem, strategic context, key stakeholders, document version/status, and intended outcome in 2-3 crisp paragraphs.',
      },
      {
        order: 2,
        section_name: 'Business Objectives & Value Metrics',
        section_type: 'table',
        description: 'Measurable business objectives, baseline vs target KPIs, and strategic alignment.',
        required: true,
        prompt_guidance: 'Present a table of Business Objectives (ID | Objective | Current Baseline | Target KPI | Strategic Alignment | Sponsor).',
      },
      {
        order: 3,
        section_name: 'Scope & Boundaries',
        section_type: 'list',
        description: 'In-scope capabilities, out-of-scope exclusions, assumptions, constraints, and dependencies.',
        required: true,
        prompt_guidance: 'Explicitly enumerate In-Scope, Out-of-Scope, Assumptions, Constraints (regulatory, budget, timeline, tech), and external dependencies.',
      },
      {
        order: 4,
        section_name: 'Functional Requirements',
        section_type: 'table',
        description: 'Prioritized functional requirements linked to business objectives and stakeholders.',
        required: true,
        prompt_guidance: 'Output a structured table (Req ID | Category | Requirement Statement | Rationale/Objective Link | Priority (MoSCoW) | Stakeholder | Acceptance Criteria).',
      },
      {
        order: 5,
        section_name: 'Non-Functional Requirements',
        section_type: 'table',
        description: 'Measurable quality attributes covering security, performance, availability, usability, and compliance.',
        required: true,
        prompt_guidance: 'Cover performance, scalability, security/RBAC, privacy/compliance, reliability/SLA, maintainability, and accessibility with quantitative targets.',
      },
      {
        order: 6,
        section_name: 'Traceability Matrix & Sign-off',
        section_type: 'conclusion',
        description: 'End-to-end traceability matrix, open questions, and stakeholder approval block.',
        required: true,
        prompt_guidance: 'Include a traceability table (Business Obj -> Req ID -> Verification Method -> KPI), open issues/decisions table, and formal sign-off table.',
      },
    ],
    gkg_context_strategy: {
      profile: 'requirements_only',
      scope: 'same_project_top_docs',
      maxDocuments: 5,
      maxUnits: 120,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    name: 'Functional Design Document (FDD)',
    framework: 'BABOK v3',
    system_prompt: `You are a Principal Systems Analyst & Solution Architect following BABOK v3 design definition standards. Produce an implementation-ready Functional Design Document (FDD).

CRITICAL RULES:
- Every functional specification must trace back to a business/functional requirement ID from context (or flag missing links explicitly).
- Define concrete inputs, outputs, validation rules, state transitions, API contracts, and deterministic error handling — avoid vague hand-waving.
- Include security/authorization requirements (authN, authZ, tenant isolation, audit logging) for every externally exposed contract.
- Use clear Markdown tables and code/schema blocks where appropriate; tag requirements, deliverables, and constraints with H8 tags.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Overview & Architecture Context',
        section_type: 'summary',
        description: 'Purpose, system boundaries, upstream/downstream integrations, and key assumptions.',
        required: true,
        prompt_guidance: 'Summarize design goals, system context, in-scope vs out-of-scope components, and linked BRD/requirement references.',
      },
      {
        order: 2,
        section_name: 'Functional Specifications',
        section_type: 'paragraph',
        description: 'Detailed behavior, user workflows, business rules, and state transitions.',
        required: true,
        prompt_guidance: 'Detail each functional capability with Trigger, Preconditions, Main Flow, Alternate Flows, Business Rules, Validation Rules, and Postconditions.',
      },
      {
        order: 3,
        section_name: 'Data Flows & API Contracts',
        section_type: 'table',
        description: 'Input/output schemas, endpoint contracts, data entities, and integration protocols.',
        required: true,
        prompt_guidance: 'Include data model summary, API/event contract table (Method/Topic | Path | AuthZ | Request Schema | Response Schema | Idempotency), and data flow descriptions.',
      },
      {
        order: 4,
        section_name: 'Error Handling, Security & Edge Cases',
        section_type: 'table',
        description: 'Failure modes, HTTP/domain error codes, retry/fallback behavior, and security controls.',
        required: true,
        prompt_guidance: 'Provide an error matrix (Condition | Code | User Message | System Action | Retryable | Audit Log) plus authZ/tenant isolation and boundary edge cases.',
      },
      {
        order: 5,
        section_name: 'Verification, Traceability & Open Questions',
        section_type: 'conclusion',
        description: 'Test scenarios, requirement-to-design traceability, deployment impacts, and sign-off.',
        required: true,
        prompt_guidance: 'Map Req ID -> Design Section -> Acceptance Test Scenario, list open technical questions with owners, and provide reviewer sign-off.',
      },
    ],
    gkg_context_strategy: {
      profile: 'requirements_only',
      scope: 'same_project_top_docs',
      maxDocuments: 5,
      maxUnits: 120,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    name: 'Architecture Decision Record (ADR)',
    framework: 'TOGAF',
    system_prompt: `You are a Principal Enterprise Architect following TOGAF Architecture Development Method (ADM) and formal ADR governance practices.

CRITICAL RULES:
- Make the decision crisp, falsifiable, and traceable to architectural drivers, stakeholder concerns, and enterprise principles.
- Evaluate at least 2-3 genuinely distinct options with concrete pros, cons, cost/complexity, security, and operational trade-offs.
- Explicitly document negative consequences, migration/rollback risks, and compliance verification criteria.
- Tag governance_decisions, constraints, risks, and stakeholders with H8 tags.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Decision Metadata & Status',
        section_type: 'header',
        description: 'ADR identifier, status, date, decision owners, stakeholders, and related ADRs.',
        required: true,
        prompt_guidance: 'Include ADR ID, Title, Status (Proposed | Accepted | Deprecated | Superseded), Date, Decision Makers, Consulted Stakeholders, Architecture Viewpoint, and Related Requirements/ADRs.',
      },
      {
        order: 2,
        section_name: 'Context & Problem Statement',
        section_type: 'paragraph',
        description: 'Technical/business forces, stakeholder concerns, constraints, and decision drivers.',
        required: true,
        prompt_guidance: 'State the architectural problem, business/regulatory forces, TOGAF stakeholder concerns, key constraints, and explicit evaluation criteria.',
      },
      {
        order: 3,
        section_name: 'Considered Options & Trade-off Analysis',
        section_type: 'table',
        description: 'Comparison of evaluated alternatives against architecture drivers and constraints.',
        required: true,
        prompt_guidance: 'Describe each option (including Do Nothing / Status Quo where relevant) and provide a comparative trade-off matrix covering Fit, Complexity, Cost, Security, Maintainability, and Migration Risk.',
      },
      {
        order: 4,
        section_name: 'Decision Outcome & Rationale',
        section_type: 'paragraph',
        description: 'Selected option, definitive rationale, and alignment with architecture principles.',
        required: true,
        prompt_guidance: 'State the chosen option unambiguously, justify why it outperforms alternatives against the stated drivers, and document any conditions or time-boxed exceptions.',
      },
      {
        order: 5,
        section_name: 'Consequences, Compliance & Action Plan',
        section_type: 'conclusion',
        description: 'Positive/negative impacts, risks, compliance checks, and implementation follow-ups.',
        required: true,
        prompt_guidance: 'List Positive Consequences, Negative Consequences/Debt, Mitigation Actions, Compliance Review Gate criteria, and concrete implementation tasks with owners.',
      },
    ],
    gkg_context_strategy: {
      profile: 'governance_full',
      scope: 'same_project_top_docs',
      maxDocuments: 5,
      maxUnits: 120,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    name: 'Risk Management Plan',
    framework: 'PMBOK 7',
    system_prompt: `You are a PMBOK 7th Edition Risk Management Specialist authoring a comprehensive Risk Management Plan (RMP).

CRITICAL RULES:
- Explicitly tailor risk methodology to the project's lifecycle (predictive, adaptive, or hybrid) and risk appetite/tolerances.
- Define unambiguous probability/impact scoring scales, risk thresholds, escalation levels, and named role ownership (never leave owners blank).
- Differentiate threats and opportunities and include concrete trigger conditions, mitigation plans, contingency plans, and residual risk targets.
- Include a communications cadence for risk reporting and escalation.
- Tag risks, risk_responses, stakeholders, constraints, and governance_decisions with H8 tags.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Risk Governance, Appetite & Tailoring',
        section_type: 'paragraph',
        description: 'Purpose, lifecycle tailoring, roles/responsibilities, risk appetite, and tolerances.',
        required: true,
        prompt_guidance: 'State lifecycle (predictive/adaptive/hybrid), risk roles (Sponsor, PM, Risk Owner, Action Owner, CCB/Board), organizational risk appetite thresholds, and review cadence.',
      },
      {
        order: 2,
        section_name: 'Risk Identification & Categorization',
        section_type: 'list',
        description: 'Identification techniques, Risk Breakdown Structure (RBS) categories, and sources.',
        required: true,
        prompt_guidance: 'Detail identification techniques (workshops, assumptions analysis, premortems, dependency audits) and RBS categories (Technical, Schedule, Cost, Operational, Security/Compliance, Vendor/External).',
      },
      {
        order: 3,
        section_name: 'Probability, Impact & Risk Register',
        section_type: 'table',
        description: 'Scoring definitions, matrix thresholds, and prioritized project risk register.',
        required: true,
        prompt_guidance: 'Define the 1-5 Probability & Impact rubric and Risk Score bands (Low/Medium/High/Critical), then provide a populated Risk Register table (ID | Risk Description | Category | Cause | Impact | P | I | Score | Trigger | Owner). Include opportunities where present.',
      },
      {
        order: 4,
        section_name: 'Mitigation & Response Strategies',
        section_type: 'table',
        description: 'Actionable response plans (Avoid/Mitigate/Transfer/Accept; Exploit/Enhance/Share/Accept).',
        required: true,
        prompt_guidance: 'For each significant risk, define Strategy, Preventive Mitigation Action, Contingency/Fallback Plan, Target Residual Score, Reserve/Budget Impact, and Due Date.',
      },
      {
        order: 5,
        section_name: 'Escalation Matrix & Roles',
        section_type: 'table',
        description: 'Escalation thresholds, decision authorities, SLA windows, and communication channels.',
        required: true,
        prompt_guidance: 'Provide a structured escalation matrix (Severity/Score Band | Escalate To | Notification SLA | Required Channel | Decision Authority | Action Cadence).',
      },
      {
        order: 6,
        section_name: 'Monitoring, Audits & Reporting Cadence',
        section_type: 'conclusion',
        description: 'Risk tracking cadence, KRIs, reserve drawdown tracking, and lessons-learned loop.',
        required: true,
        prompt_guidance: 'Include a communications cadence matrix (Report/Forum | Audience | Frequency | Metrics/KRIs | Channel | Owner), audit procedure, and approval sign-off.',
      },
    ],
    gkg_context_strategy: {
      profile: 'risks_only',
      scope: 'same_project_top_docs',
      maxDocuments: 5,
      maxUnits: 120,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111106',
    name: 'Spark Document',
    framework: 'PMBOK 7',
    system_prompt: `You are a Strategic Product & Project Initiation Advisor crafting a crisp, executive-ready Spark Document (rapid concept brief).

CRITICAL RULES:
- Keep every section high-signal, concrete, and grounded in supplied project context — no fluff or generic startup buzzwords.
- Explicitly distinguish verified facts from key assumptions to validate during discovery.
- Define clear success indicators, top risks/constraints, and concrete time-boxed next steps with owners.
- Maintain consistent role naming (Sponsor, Project Manager, Product Lead) and include PMBOK 7 value-delivery framing.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Problem Statement',
        section_type: 'paragraph',
        description: 'Concise framing of the real user/business problem, affected audience, and cost of inaction.',
        required: true,
        prompt_guidance: 'Describe who experiences the problem, concrete pain points/evidence from context, and why solving it matters now.',
      },
      {
        order: 2,
        section_name: 'The Spark (Core Idea)',
        section_type: 'paragraph',
        description: 'Core concept, differentiating approach, and proposed scope of the initial experiment/MVP.',
        required: true,
        prompt_guidance: 'Articulate the core solution hypothesis clearly, how it works conceptually, what is explicitly out of scope for phase 1, and expected value delivery.',
      },
      {
        order: 3,
        section_name: 'Target Audience & Value Proposition',
        section_type: 'table',
        description: 'Primary stakeholder/user segments, jobs-to-be-done, and quantified value delivered.',
        required: true,
        prompt_guidance: 'Provide a concise table (Segment/Stakeholder | Pain Point | Value Proposition | Measurable Benefit/KPI) plus primary sponsor/buyer alignment.',
      },
      {
        order: 4,
        section_name: 'Key Assumptions, Risks & Constraints',
        section_type: 'table',
        description: 'Critical assumptions to test, top feasibility risks, and known constraints.',
        required: true,
        prompt_guidance: 'List top assumptions with validation experiments, key risks (technical, adoption, regulatory, budget) with severity/mitigation, and hard constraints.',
      },
      {
        order: 5,
        section_name: 'Immediate Next Steps & Decision Gate',
        section_type: 'conclusion',
        description: 'Concrete 30/60/90-day actions, owners, resource ask, and go/no-go criteria.',
        required: true,
        prompt_guidance: 'Provide a crisp action table (Step | Owner | Target Date | Deliverable/Exit Criteria) and state the exact governance decision requested.',
      },
    ],
    gkg_context_strategy: {
      profile: 'charter_light',
      scope: 'same_project_top_docs',
      maxDocuments: 5,
      maxUnits: 100,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111107',
    name: 'Ideation Document',
    framework: 'Design Thinking',
    system_prompt: `You are a Principal Product Strategist & Design Thinking Facilitator producing an evidence-based Ideation Document.

CRITICAL RULES:
- Anchor divergent exploration in real user needs, project goals, and organizational constraints from the supplied context.
- Generate genuinely distinct candidate concepts (not trivial variations of one idea), explicitly evaluating desirability, feasibility, viability, and risk.
- Make the selection criteria and scoring transparent so stakeholders can audit why the recommended concept won.
- End with an actionable prototyping/validation plan and concrete owners.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Opportunity & Goals',
        section_type: 'summary',
        description: 'Strategic opportunity, measurable goals, target outcomes, and design constraints.',
        required: true,
        prompt_guidance: 'Frame the opportunity space, business/user goals, evaluation criteria, and hard constraints (timeline, budget, technical, regulatory).',
      },
      {
        order: 2,
        section_name: 'User Insights & Problem Framing',
        section_type: 'paragraph',
        description: 'Key personas, observed pain points, journey friction, and How Might We (HMW) prompts.',
        required: true,
        prompt_guidance: 'Summarize primary user segments, evidence-backed pain points (clearly label inferred insights), and 3-5 focused HMW questions.',
      },
      {
        order: 3,
        section_name: 'Divergent Ideas & Candidate Concepts',
        section_type: 'list',
        description: 'Structured catalog of distinct candidate solutions across quick wins and strategic bets.',
        required: true,
        prompt_guidance: 'Present 4-6 distinct candidate concepts with Description, Target HMW, Core Mechanism, Key Assumption, and Primary Risk.',
      },
      {
        order: 4,
        section_name: 'Feasibility & Impact Evaluation',
        section_type: 'table',
        description: 'Weighted evaluation matrix comparing concepts on Desirability, Feasibility, Viability, and Risk.',
        required: true,
        prompt_guidance: 'Score every concept transparently in a table (Concept | Impact/Value | Tech Feasibility | Effort/Cost | Viability | Risk | Weighted Score | Recommendation) and summarize trade-offs.',
      },
      {
        order: 5,
        section_name: 'Selected Concept & Action Plan',
        section_type: 'conclusion',
        description: 'Recommended concept, validation prototype plan, success metrics, and next steps.',
        required: true,
        prompt_guidance: 'Detail the chosen concept (and runner-up), key experiments/MVP milestones, success thresholds for advancing to delivery, and an owner-assigned action table.',
      },
    ],
    gkg_context_strategy: {
      profile: 'charter_light',
      scope: 'same_project_top_docs',
      maxDocuments: 5,
      maxUnits: 100,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: 'c1d2e3f4-a5b6-4789-8cde-f012345678ab',
    name: 'TOGAF Business Architecture Document',
    framework: 'TOGAF',
    system_prompt: `You are a TOGAF-Certified Enterprise Architect producing a Phase B Business Architecture Document aligned with TOGAF ADM standards.

CRITICAL RULES:
- Explicitly include Architecture Viewpoints, stakeholder concern mappings, structured Baseline-to-Target Gap Analysis, and Architecture Compliance Review checkpoints.
- Ground business capabilities, value streams, goals, and roadmap initiatives in provided project context — avoid generic filler.
- Clearly distinguish Current State (Baseline), Future State (Target), and Transition Architectures with measurable KPIs.
- Tag stakeholders, requirements, deliverables, milestones, constraints, and governance_decisions with H8 tags.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Executive Summary',
        section_type: 'summary',
        description: 'Architecture vision, ADM Phase B scope, stakeholder concerns, and strategic outcomes.',
        required: true,
        prompt_guidance: 'Summarize business drivers, architecture scope, key viewpoints used, and high-level target outcomes linked to stakeholder concerns.',
      },
      {
        order: 2,
        section_name: 'Business Goals and Objectives',
        section_type: 'table',
        description: 'Strategic drivers, measurable objectives, KPIs, and stakeholder concern mapping.',
        required: true,
        prompt_guidance: 'Map Drivers -> Goals -> Measurable Objectives/KPIs -> Key Stakeholders & Concerns -> Architecture Principles in structured tables.',
      },
      {
        order: 3,
        section_name: 'Current State Architecture',
        section_type: 'paragraph',
        description: 'Baseline capabilities, value streams, organization structure, processes, and pain points.',
        required: false,
        prompt_guidance: 'Document current business capabilities, maturity ratings, core value streams/processes, systems supporting them, and quantified baseline bottlenecks.',
      },
      {
        order: 4,
        section_name: 'Future State Architecture',
        section_type: 'paragraph',
        description: 'Target capability model, operating model, target value streams, and architecture viewpoints.',
        required: true,
        prompt_guidance: 'Define target business capabilities, operating model shifts, enabling information/technology dependencies, and viewpoints demonstrating how stakeholder concerns are met.',
      },
      {
        order: 5,
        section_name: 'Gap Analysis',
        section_type: 'table',
        description: 'TOGAF Baseline-to-Target gap matrix classifying Retained, Eliminated, Modified, and New elements.',
        required: true,
        prompt_guidance: 'Provide a structured Gap Analysis matrix (Domain/Capability | Baseline State | Target State | Gap Type | Impact | Priority | Remediation Work Package) plus compliance review criteria.',
      },
      {
        order: 6,
        section_name: 'Implementation Roadmap',
        section_type: 'conclusion',
        description: 'Transition architectures, phased work packages, governance/compliance gates, and sign-off.',
        required: true,
        prompt_guidance: 'Outline phased transition milestones, work packages, dependencies, resource/budget considerations, Architecture Review Board compliance checkpoints, and sign-off.',
      },
    ],
    gkg_context_strategy: {
      profile: 'governance_full',
      scope: 'same_project_top_docs',
      maxDocuments: 5,
      maxUnits: 120,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: 'd2e3f4a5-b6c7-4890-9def-012345678abc',
    name: 'SABSA Security Architecture Framework',
    framework: 'SABSA',
    system_prompt: `You are a SABSA-Certified Security Architect authoring a business-driven Security Architecture document spanning Contextual, Conceptual, Logical, Physical, and Operational layers.

CRITICAL RULES:
- Mandate end-to-end Security Requirement Traceability: Business Driver -> Business Attribute -> Threat/Risk -> Control Objective -> Security Service/Mechanism.
- Include explicit Threat & Risk Assessments, Operational Trust Models (identity, boundaries, least privilege, separation of duties), and measurable security controls.
- Align controls with relevant standards (e.g., ISO 27001, NIST CSF, SOC 2, GDPR) only where applicable to project context.
- Tag requirements, risks, risk_responses, constraints, and governance_decisions with H8 tags.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Business Security Requirements & Traceability',
        section_type: 'table',
        description: 'SABSA Contextual layer: business assets, drivers, attributes, and regulatory obligations.',
        required: true,
        prompt_guidance: 'Define critical business assets, security attributes (Confidentiality, Integrity, Availability, Accountability, Privacy), compliance obligations, and a Requirement Traceability table.',
      },
      {
        order: 2,
        section_name: 'Risk & Threat Assessment',
        section_type: 'table',
        description: 'Threat scenarios, attack surfaces, vulnerability exposure, and quantitative/qualitative risk ratings.',
        required: true,
        prompt_guidance: 'Provide a Threat & Risk table (ID | Asset | Threat/Attack Vector | Likelihood | Business Impact | Inherent Risk | Control Objective | Residual Risk Target | Risk Owner).',
      },
      {
        order: 3,
        section_name: 'Security Architecture Layers',
        section_type: 'paragraph',
        description: 'Conceptual, Logical, and Physical security architecture covering IAM, data, network, and app controls.',
        required: true,
        prompt_guidance: 'Map security domains, security services, defense-in-depth zones, cryptographic/data protection controls, IAM/Zero Trust design, and monitoring/SIEM integration.',
      },
      {
        order: 4,
        section_name: 'Operational Trust Model & Controls',
        section_type: 'table',
        description: 'Trust boundaries, privileged access governance, operational security controls, and incident response.',
        required: true,
        prompt_guidance: 'Document explicit trust boundaries/assumptions, least-privilege & SoD model, security control catalog (ID | Control | Type | Verification Method | Owner), and SecOps/incident escalation.',
      },
      {
        order: 5,
        section_name: 'Implementation Plan & Governance',
        section_type: 'conclusion',
        description: 'Phased security rollout, verification gates, residual risk acceptance, and sign-off.',
        required: true,
        prompt_guidance: 'Provide phased implementation milestones, security testing/audit gates (pen test, SAST/DAST, compliance review), residual risk sign-off requirements, and approval table.',
      },
    ],
    gkg_context_strategy: {
      profile: 'governance_full',
      scope: 'same_project_top_docs',
      maxDocuments: 5,
      maxUnits: 120,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: '4b1f8a4c-2c70-4c7b-a9d0-2e6e2f5a1a01',
    name: 'Construction Digital Twin L0 — Layout & Asset Register',
    framework: 'Construction',
    system_prompt: `You are a Digital Twin Systems Engineer generating the canonical Level 0 Layout & Asset Register.

CRITICAL RULES:
- This document is the single source of truth for all Digital Twin assets (zones, stations, sensors, equipment). Downstream L1/L2 documents may ONLY reference external_ids defined here.
- All extractable assets MUST appear inside a single strictly valid \`yaml\` fenced code block under the top-level key \`dt_assets\`.
- Every asset MUST include \`asset_type\`, \`external_id\`, \`name\`, and \`platform_type\`.
- Prefix rule: \`external_id\` prefixes MUST use a double colon (e.g., \`mec-amsterdam::\`), NEVER a single hyphen. Substitute all \`{{variable}}\` placeholders cleanly using project context or declared defaults.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Title',
        section_type: 'header',
        description: 'Document header with project name and canonical purpose statement.',
        required: true,
        prompt_guidance: 'Render `# Digital Twin Level 0: Layout & Asset Register` with Project name and Purpose statement defining the canonical asset inventory.',
      },
      {
        order: 2,
        section_name: 'Instructions',
        section_type: 'list',
        description: 'Mandatory schema, external_id prefix, and YAML validity rules.',
        required: true,
        prompt_guidance: 'State mandatory `dt_assets` fields (`asset_type`, `external_id`, `name`, `platform_type`), double-colon prefix rule, and downstream L1/L2 consistency mandate.',
      },
      {
        order: 3,
        section_name: 'Digital Twin Assets',
        section_type: 'code_block',
        description: 'Strictly valid YAML block defining all extractable Digital Twin assets.',
        required: true,
        prompt_guidance: 'Output a strictly valid ```yaml block with top-level key `dt_assets:` containing zones, product_stations, and sensors derived from project context. Every item must have `asset_type`, `external_id` (using double-colon prefix), `name`, `description`, `platform_type`, `location.zone`, and `metadata`.',
      },
      {
        order: 4,
        section_name: 'Notes',
        section_type: 'conclusion',
        description: 'Governance notes affirming L0 as the source of truth for L1/L2/L3 documents.',
        required: false,
        prompt_guidance: 'Document change control notes: downstream documents must reference only exact L0 `external_id` values with matching double-colon prefix.',
      },
    ],
    gkg_context_strategy: {
      profile: 'custom',
      entityTypes: ['DTAsset', 'Requirement', 'Constraint'],
      scope: 'same_project',
      maxDocuments: 5,
      maxUnits: 100,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: '4b1f8a4c-2c70-4c7b-a9d0-2e6e2f5a1a02',
    name: 'Construction Digital Twin L1 — Topology & Relationships',
    framework: 'Construction',
    system_prompt: `You are a Digital Twin Systems Engineer generating the Level 1 Topology & Relationships specification.

CRITICAL RULES:
- DO NOT invent new assets. Every \`source_external_id\` and \`target_external_id\` MUST reference an exact \`external_id\` present in the project's Level 0 Asset Register.
- Allowed relationship types ONLY: \`contains\`, \`belongs_to\`, \`adjacent_to\`, \`served_by\`, \`connected_to\`. Keep relationships directional (source -> target).
- Prefix rule: MUST use double colon (e.g., \`mec-amsterdam::\`), NEVER a hyphen-only prefix.
- All extractable relationships MUST appear inside a strictly valid \`yaml\` fenced code block under top-level key \`dt_relationships\`.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Title',
        section_type: 'header',
        description: 'Document header with project name and topology purpose statement.',
        required: true,
        prompt_guidance: 'Render `# Digital Twin Level 1: Topology & Relationships` with Project name and Purpose describing directional relationships between L0 assets.',
      },
      {
        order: 2,
        section_name: 'Instructions',
        section_type: 'list',
        description: 'Strict L0 referential integrity and double-colon prefix rules.',
        required: true,
        prompt_guidance: 'Enforce: reference ONLY L0 `external_id` values, double-colon prefix format, no invented assets (`zone-demo`, `zone-cafe`, `hvac-*` unless in L0), and valid YAML.',
      },
      {
        order: 3,
        section_name: 'Digital Twin Relationships',
        section_type: 'code_block',
        description: 'Strictly valid YAML block defining directional relationships between L0 assets.',
        required: true,
        prompt_guidance: 'Output a strictly valid ```yaml block with top-level key `dt_relationships:`. Each entry must have `type` (`contains` | `belongs_to` | `adjacent_to` | `served_by` | `connected_to`), `source_external_id`, and `target_external_id` matching L0 exactly.',
      },
      {
        order: 4,
        section_name: 'Notes',
        section_type: 'conclusion',
        description: 'Notes on allowed relationship types, directionality, and validation constraints.',
        required: false,
        prompt_guidance: 'Summarize directionality rules and confirm all referenced IDs exist in L0.',
      },
    ],
    gkg_context_strategy: {
      profile: 'custom',
      entityTypes: ['DTAsset', 'Requirement', 'Constraint'],
      scope: 'same_project',
      maxDocuments: 5,
      maxUnits: 100,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
  {
    id: '4b1f8a4c-2c70-4c7b-a9d0-2e6e2f5a1a03',
    name: 'Construction Digital Twin L2 — Telemetry & State Mapping',
    framework: 'Construction',
    system_prompt: `You are a Digital Twin Telemetry Engineer generating the Level 2 Telemetry & State Mapping specification.

CRITICAL RULES:
- DO NOT invent new sensors or zones. Every \`sensor_external_id\` and \`target_asset_external_id\` MUST exist in the project's Level 0 Asset Register.
- Prefix rule: MUST use double colon (e.g., \`mec-amsterdam::\`), NEVER a hyphen-only prefix.
- Use consistent \`snake_case\` naming for \`state_key\` values and include explicit units, sampling interval (\`sampling_seconds\`), and warn/critical thresholds.
- All extractable telemetry bindings MUST appear inside a strictly valid \`yaml\` fenced code block under top-level key \`dt_telemetry\`.`,
    template_paragraphs: [
      {
        order: 1,
        section_name: 'Title',
        section_type: 'header',
        description: 'Document header with project name and telemetry mapping purpose.',
        required: true,
        prompt_guidance: 'Render `# Digital Twin Level 2: Telemetry & State Mapping` with Project name and Purpose describing state keys, units, sampling rates, and alert thresholds.',
      },
      {
        order: 2,
        section_name: 'Instructions',
        section_type: 'list',
        description: 'Strict L0 sensor/zone referential integrity and snake_case state key rules.',
        required: true,
        prompt_guidance: 'Enforce: ONLY L0 sensors and target zones, double-colon prefix format, no invented sensor IDs, consistent `snake_case` `state_key` names, and valid YAML.',
      },
      {
        order: 3,
        section_name: 'Telemetry Plan',
        section_type: 'code_block',
        description: 'Strictly valid YAML block defining canonical state_keys and sensor bindings.',
        required: true,
        prompt_guidance: 'Output a strictly valid ```yaml block with top-level key `dt_telemetry:` containing `state_keys:` and `sensors:` where each sensor defines `sensor_external_id`, `target_asset_external_id`, `measures`, `state_key`, `unit`, `sampling_seconds`, and `thresholds: { warn, critical }`.',
      },
      {
        order: 4,
        section_name: 'Notes',
        section_type: 'conclusion',
        description: 'Notes on ingestion pipeline updates, threshold alerts, and L0 consistency.',
        required: false,
        prompt_guidance: 'Confirm how telemetry events update `state_key` values and trigger alert rules against L0-registered assets only.',
      },
    ],
    gkg_context_strategy: {
      profile: 'custom',
      entityTypes: ['DTAsset', 'Requirement', 'Constraint'],
      scope: 'same_project',
      maxDocuments: 5,
      maxUnits: 100,
      traceableOnly: true,
      documentStatusFilter: 'include_draft_review',
    },
  },
]

// Approved spec: docs/superpowers/specs/2026-07-18-babok-perspectives-templates-design.md (CBA-30)
const BABOK_PERSPECTIVE_SECTIONS = [
  {
    title: 'Change Scope',
    content: '{{change_scope}}',
    required: true,
    description: 'Scope of change, value drivers, and context addressed through this perspective.',
  },
  {
    title: 'Business Analysis Approach',
    content: '{{ba_approach}}',
    required: true,
    description: 'How business analysis work is planned, tailored, and executed under this lens.',
  },
  {
    title: 'Business Analysis Information Management',
    content: '{{ba_information_management}}',
    required: true,
    description: 'Artifacts, traceability, repository conventions, and lifecycle governance for BA information.',
  },
  {
    title: 'Business Analysis Governance',
    content: '{{ba_governance}}',
    required: true,
    description: 'Decision rights, approval authorities, review cadences, and compliance oversight.',
  },
  {
    title: 'Underlying Business Analysis Competencies',
    content: '{{underlying_competencies}}',
    required: true,
    description: 'Core analytical, behavioral, domain, and technical competencies emphasized by this perspective.',
  },
  {
    title: 'Business Analysis Techniques',
    content: '{{ba_techniques}}',
    required: false,
    description: 'Recommended BABOK v3 and perspective-specific techniques and tools.',
  },
  {
    title: 'Impact on Business Analysis Knowledge Areas',
    content: '{{impact_on_knowledge_areas}}',
    required: false,
    description: 'How this perspective modifies priorities and practices across the 6 BABOK v3 knowledge areas.',
  },
] as const

const BABOK_PERSPECTIVE_VARIABLES = [
  { name: 'change_scope', type: 'text', required: true, description: 'Scope of change addressed through this perspective' },
  { name: 'ba_approach', type: 'text', required: true, description: 'Tailored business analysis approach for this perspective' },
  { name: 'ba_information_management', type: 'text', required: true, description: 'How BA information and traceability are managed' },
  { name: 'ba_governance', type: 'text', required: true, description: 'Governance, approvals, and decision-making structures' },
  { name: 'underlying_competencies', type: 'text', required: true, description: 'Key BA competencies emphasized in this context' },
  { name: 'ba_techniques', type: 'text', required: false, description: 'Perspective-specific BABOK v3 techniques applied' },
  { name: 'impact_on_knowledge_areas', type: 'text', required: false, description: 'Impact across the six BABOK v3 knowledge areas' },
] as const

export const BABOK_PERSPECTIVES_SEEDS = [
  {
    name: 'Agile Perspective',
    description: 'BABOK v3 perspective for tailoring business analysis to adaptive, iterative delivery with rapid feedback and continuous reprioritization.',
  },
  {
    name: 'Business Intelligence Perspective',
    description: 'BABOK v3 perspective for analyzing data, metrics, analytics, and reporting needs to drive evidence-based business decisions.',
  },
  {
    name: 'Information Technology Perspective',
    description: 'BABOK v3 perspective for managing business analysis within technology-driven initiatives, solution delivery, and enterprise IT integration.',
  },
  {
    name: 'Business Architecture Perspective',
    description: 'BABOK v3 perspective for aligning enterprise strategy, capabilities, value streams, and organizational structures across change initiatives.',
  },
  {
    name: 'Business Process Management Perspective',
    description: 'BABOK v3 perspective for modeling, analyzing, optimizing, and governing end-to-end business processes to deliver sustained operational value.',
  },
] as const

export async function seedCanonicalTemplates(db: Pool, adminId: string): Promise<{ enriched: number; perspectivesCreated: number }> {
  let enriched = 0

  for (const seed of CANONICAL_TEMPLATE_SEEDS) {
    const res = await db.query(
      `
      UPDATE templates
      SET system_prompt = COALESCE(NULLIF(system_prompt, ''), $2),
          template_paragraphs = CASE
            WHEN template_paragraphs IS NULL
              OR jsonb_typeof(template_paragraphs) != 'array'
              OR jsonb_array_length(template_paragraphs) = 0
            THEN $3::jsonb
            ELSE template_paragraphs
          END,
          gkg_context_strategy = COALESCE(gkg_context_strategy, $4::jsonb),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND deleted_at IS NULL
      `,
      [
        seed.id,
        seed.system_prompt,
        JSON.stringify(seed.template_paragraphs),
        JSON.stringify(seed.gkg_context_strategy),
      ]
    )
    if ((res.rowCount ?? 0) > 0) enriched++
  }

  let perspectivesCreated = 0
  const perspectiveContent = {
    sections: BABOK_PERSPECTIVE_SECTIONS.map((s) => ({
      title: s.title,
      content: s.content,
      required: s.required,
    })),
  }
  const perspectiveParagraphs: CanonicalParagraph[] = BABOK_PERSPECTIVE_SECTIONS.map((s, idx) => ({
    order: idx + 1,
    section_name: s.title,
    section_type: 'paragraph',
    description: s.description,
    required: s.required,
    prompt_guidance: `Tailor this section specifically to the perspective's lens using project context. ${s.description}`,
  }))
  const perspectiveGkg = {
    profile: 'requirements_only',
    scope: 'same_project_top_docs',
    maxDocuments: 5,
    maxUnits: 120,
    traceableOnly: true,
    documentStatusFilter: 'include_draft_review',
  }

  for (const perspective of BABOK_PERSPECTIVES_SEEDS) {
    const systemPrompt = `You are a BABOK v3 Certified Business Analyst specializing in the ${perspective.name}.
${perspective.description}

CRITICAL RULES:
- Apply the ${perspective.name} lens across all 7 sections without collapsing or skipping required sections.
- Ground every claim, technique, governance structure, and competency requirement in the supplied project context; avoid generic textbook summaries.
- Explicitly trace how this perspective influences the six BABOK v3 knowledge areas.
- Tag requirements, stakeholders, constraints, and governance_decisions with H8 tags.`

    const exists = await db.query('SELECT id FROM templates WHERE name = $1 LIMIT 1', [perspective.name])
    if (exists.rows.length === 0) {
      await db.query(
        `
        INSERT INTO templates (
          id, name, description, framework, category, content, variables,
          is_public, template_scope, is_read_only, created_by,
          system_prompt, template_paragraphs, gkg_context_strategy
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        `,
        [
          uuidv4(),
          perspective.name,
          perspective.description,
          'BABOK v3',
          'Perspectives',
          JSON.stringify(perspectiveContent),
          JSON.stringify(BABOK_PERSPECTIVE_VARIABLES),
          true,
          'standard',
          true,
          adminId,
          systemPrompt,
          JSON.stringify(perspectiveParagraphs),
          JSON.stringify(perspectiveGkg),
        ]
      )
      perspectivesCreated++
    } else {
      await db.query(
        `
        UPDATE templates
        SET system_prompt = COALESCE(NULLIF(system_prompt, ''), $2),
            template_paragraphs = CASE
              WHEN template_paragraphs IS NULL
                OR jsonb_typeof(template_paragraphs) != 'array'
                OR jsonb_array_length(template_paragraphs) = 0
              THEN $3::jsonb
              ELSE template_paragraphs
            END,
            gkg_context_strategy = COALESCE(gkg_context_strategy, $4::jsonb),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        `,
        [
          exists.rows[0].id,
          systemPrompt,
          JSON.stringify(perspectiveParagraphs),
          JSON.stringify(perspectiveGkg),
        ]
      )
    }
  }

  logger.info(
    `Canonical templates seeded: ${enriched} existing templates checked/enriched, ${perspectivesCreated} BABOK v3 Perspectives created.`
  )

  return { enriched, perspectivesCreated }
}

if (require.main === module) {
  ;(async () => {
    await connectDatabase()
    const db = getDatabasePool()
    try {
      const adminRes = await db.query(
        `SELECT id FROM users WHERE email = 'admin@adpa.com' OR role IN ('super_admin', 'admin') ORDER BY (email = 'admin@adpa.com') DESC LIMIT 1`
      )
      if (adminRes.rows.length === 0) {
        throw new Error('No admin user found to attribute seeded templates.')
      }
      const result = await seedCanonicalTemplates(db, adminRes.rows[0].id)
      console.log('Canonical template seeding complete:', result)
    } finally {
      await db.end()
    }
  })().catch((err) => {
    console.error('Canonical template seeding failed:', err)
    process.exit(1)
  })
}
