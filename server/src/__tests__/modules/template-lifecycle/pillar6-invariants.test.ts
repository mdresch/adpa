/**
 * Pillar 6: Template Lifecycle Management - Behavioral Contract Guards
 *
 * Replaces legacy substring checks with behavioral tests against real services:
 * - REQ-005: Template Audit Lifecycle Triggers
 * - REQ-006: Quality Gate Regression Detection
 * - REQ-007: Recommendation Generation Quality (cold-start static + AI fallback)
 * - REQ-008: Recommendation Application Tracking (approve, reject, implement)
 * - REQ-009: System Prompt Optimization Loop (actionable recs + variable preservation)
 * - REQ-010: Template Quality Dashboard Data & Scheduled Jobs
 */

jest.mock('../../../database/connection', () => ({
  pool: {
    query: jest.fn(),
  },
  connectDatabase: jest.fn(),
  getDatabasePool: jest.fn(),
}))

jest.mock('../../../utils/redis', () => ({
  cache: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(true),
    del: jest.fn().mockResolvedValue(true),
  },
}))

jest.mock('../../../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
  childLogger: jest.fn(() => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  })),
}))

jest.mock('../../../services/aiService', () => ({
  aiService: {
    generateWithFallback: jest.fn(),
  },
}))

jest.mock('../../../middleware/analyticsMiddleware', () => ({
  trackActivity: {
    viewTemplate: jest.fn(),
    createTemplate: jest.fn(),
    updateTemplate: jest.fn(),
    deleteTemplate: jest.fn(),
  },
}))

jest.mock('../../../services/templateAnalyticsService', () => ({
  __esModule: true,
  default: {
    createVersion: jest.fn().mockResolvedValue(undefined),
    getVersionHistory: jest.fn().mockResolvedValue([]),
  },
}))

jest.mock('node-cron', () => ({
  schedule: jest.fn(),
}))

import * as fs from 'fs'
import * as path from 'path'
import { pool } from '../../../database/connection'
import { aiService } from '../../../services/aiService'
import { templateAuditService } from '../../../services/templateAuditService'
import { templateImprovementService } from '../../../services/templateImprovementService'
import { DocumentTemplateService } from '../../../modules/documentTemplates/service'
import { TemplateController } from '../../../modules/templates/TemplateController'
import { qualityRegressionDetector } from '../../../modules/template-lifecycle/qualityRegressionDetector'
import { templateHealthService } from '../../../modules/template-lifecycle/templateHealthService'
import { runTemplateAnalysisJob, initializeTemplateAnalysisJob } from '../../../jobs/templateAnalysisJob'
import cron from 'node-cron'

const mockPool = pool as jest.Mocked<typeof pool>
const mockAI = aiService as jest.Mocked<typeof aiService>

describe('Pillar 6: Template Lifecycle Management - Contract Guards', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    jest.clearAllMocks()
    mockPool.query.mockReset()
    mockPool.query.mockResolvedValue({ rows: [] } as any)
  })

  describe('REQ-005: Template Audit Lifecycle Triggers', () => {
    it('DocumentTemplateService.createTemplate triggers lifecycle audit with version 1', async () => {
      const service = new DocumentTemplateService()
      const pendingSpy = jest.spyOn(templateAuditService, 'createPendingAudit').mockResolvedValue('audit-create-1')
      const runSpy = jest.spyOn(templateAuditService, 'runAudit').mockResolvedValue(undefined)

      const createdRow = { id: 'tpl-1', name: 'Charter', framework: 'PMBOK 7', created_by: 'user-1' }
      mockPool.query.mockResolvedValueOnce({ rows: [createdRow] } as any)

      await service.createTemplate(
        {
          name: 'Charter',
          framework: 'PMBOK 7',
          content: { sections: [] },
          variables: [],
        },
        { id: 'user-1', email: 'u@test.com', role: 'user' }
      )
      await new Promise((r) => setImmediate(r))

      expect(pendingSpy).toHaveBeenCalledWith('tpl-1', 'lifecycle', 1)
      expect(runSpy).toHaveBeenCalledWith('audit-create-1', createdRow)
    })

    it('DocumentTemplateService.updateTemplate triggers lifecycle audit with incremented version', async () => {
      const service = new DocumentTemplateService()
      const pendingSpy = jest.spyOn(templateAuditService, 'createPendingAudit').mockResolvedValue('audit-upd-1')
      const runSpy = jest.spyOn(templateAuditService, 'runAudit').mockResolvedValue(undefined)

      const updatedRow = { id: 'tpl-1', name: 'Charter v2', framework: 'PMBOK 7', created_by: 'user-1' }
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ created_by: 'user-1', is_read_only: false, template_scope: 'user' }] } as any)
        .mockResolvedValueOnce({ rows: [updatedRow] } as any)
        .mockResolvedValueOnce({ rows: [{ count: '4' }] } as any)

      await service.updateTemplate(
        'tpl-1',
        { name: 'Charter v2' },
        { id: 'user-1', email: 'u@test.com', role: 'user' }
      )
      await new Promise((r) => setImmediate(r))

      expect(pendingSpy).toHaveBeenCalledWith('tpl-1', 'lifecycle', 5)
      expect(runSpy).toHaveBeenCalledWith('audit-upd-1', updatedRow)
    })

    it('TemplateController.create and update trigger lifecycle audits', async () => {
      const controller = new TemplateController()
      const pendingSpy = jest.spyOn(templateAuditService, 'createPendingAudit').mockResolvedValue('audit-ctrl-1')
      const runSpy = jest.spyOn(templateAuditService, 'runAudit').mockResolvedValue(undefined)

      const created = { id: 'tpl-ctrl', name: 'ADR', created_by: 'u1', template_scope: 'user', is_read_only: false }
      ;(controller as any).repository = {
        create: jest.fn().mockResolvedValue(created),
        findRawById: jest.fn().mockResolvedValue(created),
        update: jest.fn().mockResolvedValue({ ...created, system_prompt: 'Updated' }),
      }
      mockPool.query.mockResolvedValue({ rows: [{ company_id: null, count: '2' }] } as any)

      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as any

      await controller.create(
        { body: { name: 'ADR', framework: 'TOGAF', content: {} }, user: { id: 'u1', role: 'user' } } as any,
        res,
        jest.fn()
      )
      await new Promise((r) => setImmediate(r))
      expect(pendingSpy).toHaveBeenCalledWith('tpl-ctrl', 'lifecycle', 1)

      await controller.update(
        { params: { id: 'tpl-ctrl' }, body: { system_prompt: 'Updated' }, user: { id: 'u1', role: 'user' } } as any,
        res,
        jest.fn()
      )
      await new Promise((r) => setImmediate(r))
      expect(pendingSpy).toHaveBeenCalledWith('tpl-ctrl', 'lifecycle', 3)
      expect(runSpy).toHaveBeenCalledTimes(2)
    })

    it('TemplateAuditService.createPendingAudit inserts template_version and trigger_type', async () => {
      mockPool.query.mockResolvedValueOnce({ rows: [] } as any)
      const auditId = await templateAuditService.createPendingAudit('tpl-9', 'document_failure', 3)

      expect(typeof auditId).toBe('string')
      expect(mockPool.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO template_audits (id, template_id, template_version, status, trigger_type)'),
        [auditId, 'tpl-9', 3, 'document_failure']
      )
    })

    it('qualityAuditService closed-loop < 70 trigger uses valid ./templateAuditService import', () => {
      const qaPath = path.resolve(__dirname, '../../../services/qualityAuditService.ts')
      const content = fs.readFileSync(qaPath, 'utf8')
      const blockStart = content.indexOf('if (overallScore !== null && overallScore < 70)')
      expect(blockStart).toBeGreaterThan(-1)
      const block = content.slice(blockStart, blockStart + 1600)
      expect(block).toContain("require('./templateAuditService')")
      expect(block).not.toContain('require()')
      expect(block).toContain("'document_failure'")
    })
  })

  describe('REQ-006: Quality Gate Regression Detection', () => {
    it('detects >15% drop using valid baseline subquery, attaches failure context, and triggers regression audit', async () => {
      const pendingSpy = jest.spyOn(templateAuditService, 'createPendingAudit').mockResolvedValue('reg-audit-1')
      const runSpy = jest.spyOn(templateAuditService, 'runAudit').mockResolvedValue(undefined)

      const templateRow = { id: 'tpl-1', name: 'Risk Plan', framework: 'PMBOK 7' }
      const failureRows = [
        { document_id: 'doc-fail-1', overall_score: 62, issues: [{ description: 'Missing owners' }], recommendations: ['Add owners'] },
      ]

      mockPool.query
        .mockResolvedValueOnce({ rows: [{ avg_score: 90 }] } as any) // baseline
        .mockResolvedValueOnce({ rows: [{ avg_score: 70 }] } as any) // current (drop = 20 > 15)
        .mockResolvedValueOnce({ rows: [{ count: '0' }] } as any) // rate limit check
        .mockResolvedValueOnce({ rows: [templateRow] } as any) // template lookup
        .mockResolvedValueOnce({ rows: failureRows } as any) // failure context
        .mockResolvedValueOnce({ rows: [{ count: '1' }] } as any) // audit count -> version 2

      const result = await qualityRegressionDetector.checkRegression('tpl-1')

      expect(result).toEqual({
        templateId: 'tpl-1',
        baselineQuality: 90,
        currentQuality: 70,
        qualityDrop: 20,
        hasRegression: true,
        triggeredAudit: true,
        auditId: 'reg-audit-1',
      })

      // Ensure baseline query wraps ORDER BY ... LIMIT 10 in a valid PostgreSQL subquery
      const baselineSql = String(mockPool.query.mock.calls[0][0])
      expect(baselineSql).toMatch(/FROM\s*\(\s*SELECT\s+qa\.overall_score/i)
      expect(baselineSql).toContain('LIMIT 10')

      await new Promise((r) => setImmediate(r))
      expect(pendingSpy).toHaveBeenCalledWith('tpl-1', 'regression', 2)
      expect(runSpy).toHaveBeenCalledWith(
        'reg-audit-1',
        templateRow,
        expect.objectContaining({
          baselineQuality: 90,
          currentQuality: 70,
          qualityDrop: 20,
          recentFailures: [
            expect.objectContaining({ documentId: 'doc-fail-1', documentScore: 62 }),
          ],
        })
      )
    })

    it('does not trigger regression audit when drop is <= 15%', async () => {
      const pendingSpy = jest.spyOn(templateAuditService, 'createPendingAudit')
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ avg_score: 85 }] } as any)
        .mockResolvedValueOnce({ rows: [{ avg_score: 75 }] } as any)

      const result = await qualityRegressionDetector.checkRegression('tpl-1')

      expect(result.hasRegression).toBe(false)
      expect(result.triggeredAudit).toBe(false)
      expect(pendingSpy).not.toHaveBeenCalled()
    })

    it('rate-limits regression audits to max 1 per 12 hours per template', async () => {
      const pendingSpy = jest.spyOn(templateAuditService, 'createPendingAudit')
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ avg_score: 92 }] } as any)
        .mockResolvedValueOnce({ rows: [{ avg_score: 68 }] } as any)
        .mockResolvedValueOnce({ rows: [{ count: '1' }] } as any) // already audited within 12h

      const result = await qualityRegressionDetector.checkRegression('tpl-1')

      expect(result.hasRegression).toBe(true)
      expect(result.triggeredAudit).toBe(false)
      expect(pendingSpy).not.toHaveBeenCalled()
    })
  })

  describe('REQ-007: Recommendation Generation Quality', () => {
    it('falls back to cold-start static analysis when template has no recent quality audits', async () => {
      const staticSpy = jest.spyOn(templateImprovementService, 'analyzeTemplateStatic').mockResolvedValue(undefined)
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ id: 'tpl-cold', name: 'Cold Template', framework: 'PMBOK 7', content: {} }] } as any) // getTemplate
        .mockResolvedValueOnce({ rows: [] } as any) // no recent suggestion
        .mockResolvedValueOnce({ rows: [] } as any) // getAuditHistory -> empty

      await templateImprovementService.analyzeTemplateQuality('tpl-cold')

      expect(staticSpy).toHaveBeenCalledWith('tpl-cold')
    })

    it('uses preferred AI provider with fallback for audited templates', async () => {
      const template = {
        id: 'tpl-warm',
        name: 'Risk Plan',
        framework: 'PMBOK 7',
        content: { sections: [{ title: 'Risks', content: 'List risks' }] },
        system_prompt: 'You are a risk manager.',
        variables: [],
      }
      const auditHistory = Array.from({ length: 5 }, (_, idx) => ({
        overall_score: 72,
        completeness_score: 70,
        consistency_score: 75,
        professional_quality_score: 74,
        standards_compliance_score: 68,
        accuracy_score: 73,
        context_relevance_score: 72,
        issues: [{ severity: 'major', dimension: 'Standards Compliance', description: `Missing escalation ${idx}` }],
        recommendations: ['Add escalation matrix'],
        audited_at: new Date().toISOString(),
        audit_performed: true,
      }))

      mockAI.generateWithFallback.mockResolvedValueOnce({
        content: JSON.stringify({
          improvements: [
            {
              issue_addressed: 'Missing escalation matrix',
              proposed_change: 'Add a mandatory Escalation Matrix section with severity thresholds.',
              change_type: 'section_addition',
              section: 'Escalation',
              priority: 'high',
            },
          ],
        }),
        provider: 'google',
        model: 'gemini-2.5-flash',
        usage: { prompt_tokens: 100, completion_tokens: 80, total_tokens: 180 },
      } as any)

      mockPool.query
        .mockResolvedValueOnce({ rows: [template] } as any) // getTemplate
        .mockResolvedValueOnce({ rows: [] } as any) // recentSuggestion
        .mockResolvedValueOnce({ rows: auditHistory } as any) // getAuditHistory
        .mockResolvedValueOnce({ rows: [{ provider_type: 'google', default_model: 'gemini-2.5-flash' }] } as any) // preferred provider
        .mockResolvedValueOnce({ rows: [{ id: 'sugg-1' }] } as any) // saveImprovementSuggestions

      await templateImprovementService.analyzeTemplateQuality('tpl-warm')
      await new Promise((r) => setImmediate(r))

      expect(mockAI.generateWithFallback).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'google', model: 'gemini-2.5-flash' })
      )
    })
  })

  describe('REQ-008: Recommendation Application Tracking', () => {
    it('tracks approval metadata (reviewed_by, reviewed_at, status = approved)', async () => {
      await templateImprovementService.approveSuggestion('sugg-1', 'reviewer-1')

      expect(mockPool.query).toHaveBeenCalledWith(
        expect.stringContaining("status = 'approved', reviewed_by = $1, reviewed_at = NOW()"),
        ['reviewer-1', 'sugg-1']
      )
    })

    it('tracks rejection metadata including rejection_reason', async () => {
      await templateImprovementService.rejectSuggestion('sugg-2', 'reviewer-2', 'Conflicts with policy')

      expect(mockPool.query).toHaveBeenCalledWith(
        expect.stringContaining("status = 'rejected', reviewed_by = $1, reviewed_at = NOW(), rejection_reason = $2"),
        ['reviewer-2', 'Conflicts with policy', 'sugg-2']
      )
    })

    it('records template_versions with avg_quality_before when implementing suggestions', async () => {
      mockPool.query
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'sugg-3',
              template_id: 'tpl-1',
              status: 'approved',
              current_avg_quality: 68,
              suggested_improvements: [
                {
                  issue_addressed: 'Missing sign-off',
                  proposed_change: 'Add approval sign-off table.',
                  change_type: 'content_addition',
                  section: 'Approval',
                  priority: 'high',
                },
              ],
            },
          ],
        } as any) // getSuggestion
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'tpl-1',
              name: 'Charter',
              description: 'Charter desc',
              framework: 'PMBOK 7',
              category: 'Initiation',
              content: { markdown: '# Charter' },
              system_prompt: 'Follow PMBOK 7.',
            },
          ],
        } as any) // getTemplate
        .mockResolvedValueOnce({ rows: [{ version_number: '2' }] } as any) // getLatestTemplateVersion
        .mockResolvedValueOnce({ rows: [] } as any) // INSERT template_versions
        .mockResolvedValueOnce({ rows: [] } as any) // UPDATE templates
        .mockResolvedValueOnce({ rows: [] } as any) // UPDATE suggestion status

      await templateImprovementService.implementImprovements('sugg-3', 'admin-1')

      const versionInsert = mockPool.query.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT INTO template_versions')
      )
      expect(versionInsert).toBeDefined()
      expect(versionInsert?.[0]).toContain('avg_quality_before')
      expect(versionInsert?.[1]).toEqual(expect.arrayContaining(['tpl-1', 3, 68, 'sugg-3', 'admin-1']))
    })
  })

  describe('REQ-009: System Prompt Optimization Loop', () => {
    it('generates actionable prompt recommendations and filters out replacements that drop {{variables}}', async () => {
      mockPool.query
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'tpl-prompt',
              name: 'Charter',
              framework: 'PMBOK 7',
              system_prompt: 'Draft charter for {{project_name}}.',
              variables: [{ name: 'project_name', type: 'text', required: true }],
            },
          ],
        } as any) // getTemplate
        .mockResolvedValueOnce({ rows: [{ provider_type: 'google' }] } as any) // preferred provider
        .mockResolvedValueOnce({ rows: [{ id: 'sugg-prompt-1' }] } as any) // saveImprovementSuggestions

      mockAI.generateWithFallback.mockResolvedValueOnce({
        content: JSON.stringify({
          improvements: [
            {
              issue_addressed: 'Unsafe replacement dropping variable',
              proposed_change: 'Please replace prompt with a generic summary.',
              change_type: 'prompt_enhancement',
              section: 'system_prompt',
              priority: 'medium',
            },
            {
              issue_addressed: 'Vague persona',
              proposed_change: 'Keep {{project_name}} and specify Senior PMBOK 7 Consultant persona.',
              change_type: 'prompt_enhancement',
              section: 'system_prompt',
              priority: 'high',
            },
          ],
        }),
      } as any)

      await templateImprovementService.optimizeSystemPrompt('tpl-prompt', {
        governanceFindings: ['System prompt persona is too vague.'],
        challengerFindings: [],
      })

      const insertCall = mockPool.query.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT INTO template_improvement_suggestions')
      )
      expect(insertCall).toBeDefined()
      const savedJson = JSON.stringify(insertCall?.[1])
      expect(savedJson).toContain('Vague persona')
      expect(savedJson).not.toContain('Unsafe replacement dropping variable')
    })
  })

  describe('REQ-010: Template Quality Dashboard Data & Scheduled Lifecycle Jobs', () => {
    it('calculates weighted health score, flags critical (< 60), and upserts template_health_metrics', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ success_count: '2', total_count: '10' }] } as any) // successRate = 20
        .mockResolvedValueOnce({ rows: [{ avg_score: 50 }] } as any) // avgQuality = 50
        .mockResolvedValueOnce({ rows: [{ usage_count: 5 }] } as any) // usage
        .mockResolvedValueOnce({ rows: [{ count: '1' }] } as any) // audits
        .mockResolvedValueOnce({ rows: [{ count: '2' }] } as any) // improvements
        .mockResolvedValueOnce({ rows: [] } as any) // upsert

      const metrics = await templateHealthService.calculateHealthScore('tpl-low')

      expect(metrics.successRate).toBe(20)
      expect(metrics.avgQuality).toBe(50)
      expect(metrics.healthScore).toBeLessThan(60)
      expect(metrics.isCritical).toBe(true)

      const upsertCall = mockPool.query.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT INTO template_health_metrics')
      )
      expect(upsertCall).toBeDefined()
    })

    it('returns finite healthScore (never NaN) when pg returns string "0" counts and null avg_score', async () => {
      mockPool.query
        .mockResolvedValueOnce({ rows: [{ success_count: '0', total_count: '0' }] } as any)
        .mockResolvedValueOnce({ rows: [{ avg_score: null }] } as any)
        .mockResolvedValueOnce({ rows: [{ usage_count: '0' }] } as any)
        .mockResolvedValueOnce({ rows: [{ count: '0' }] } as any)
        .mockResolvedValueOnce({ rows: [{ count: '0' }] } as any)
        .mockResolvedValueOnce({ rows: [] } as any)

      const metrics = await templateHealthService.calculateHealthScore('tpl-empty')

      expect(metrics.successRate).toBe(0)
      expect(metrics.avgQuality).toBe(0)
      expect(metrics.healthScore).toBe(0)
      expect(Number.isFinite(metrics.healthScore)).toBe(true)
      expect(metrics.isCritical).toBe(true)
    })

    it('retrieves critical templates, quality trends, audit history, and improvement suggestions', async () => {
      mockPool.query
        .mockResolvedValueOnce({
          rows: [{ template_id: 'tpl-low', health_score: 35, success_rate: 20, avg_quality: 50, usage_count: 2, audit_count: 1, improvement_count: 1, calculated_at: new Date(), is_critical: true }],
        } as any)
        .mockResolvedValueOnce({
          rows: [{ date: '2026-12-20', avg_quality: 78.4, document_count: '3' }],
        } as any)
        .mockResolvedValueOnce({
          rows: [{ audit_id: 'a1', trigger_type: 'lifecycle', overall_score: 82, verdict: 'pass', created_at: new Date() }],
        } as any)
        .mockResolvedValueOnce({
          rows: [{ suggestion_id: 's1', priority: 'high', status: 'pending_review', expected_quality_gain: 12, created_at: new Date() }],
        } as any)

      const critical = await templateHealthService.getCriticalTemplates()
      const trends = await templateHealthService.getQualityTrends('tpl-1', 30)
      const audits = await templateHealthService.getAuditHistory('tpl-1', 10)
      const suggestions = await templateHealthService.getImprovementSuggestions('tpl-1', 10)

      expect(critical).toHaveLength(1)
      expect(critical[0].isCritical).toBe(true)
      expect(trends[0]).toEqual({ date: '2026-12-20', avgQuality: 78, documentCount: 3 })
      expect(audits[0].auditId).toBe('a1')
      expect(suggestions[0].suggestionId).toBe('s1')
    })

    it('runTemplateAnalysisJob orchestrates improvement analysis, regression sweep, and health refresh', async () => {
      const analyzeSpy = jest.spyOn(templateImprovementService, 'analyzeAllTemplates').mockResolvedValue(undefined)
      const regressionSpy = jest.spyOn(qualityRegressionDetector, 'checkAllTemplates').mockResolvedValue(undefined)
      const healthSpy = jest.spyOn(templateHealthService, 'calculateAllHealthScores').mockResolvedValue(undefined)

      await runTemplateAnalysisJob()

      expect(analyzeSpy).toHaveBeenCalledTimes(1)
      expect(regressionSpy).toHaveBeenCalledTimes(1)
      expect(healthSpy).toHaveBeenCalledTimes(1)

      initializeTemplateAnalysisJob()
      expect(cron.schedule).toHaveBeenCalledWith('0 2 * * 1', expect.any(Function))
      expect(cron.schedule).toHaveBeenCalledWith('0 3 * * *', expect.any(Function))
    })
  })
})
