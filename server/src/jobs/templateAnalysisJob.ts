/**
 * Template Analysis & Lifecycle Job
 * Automated Pillar 6 lifecycle jobs:
 *   - Weekly (Mondays at 2:00 AM): template improvement analysis, regression check, and health score calculation
 *   - Daily (3:00 AM): quality regression sweep
 */

import cron from 'node-cron'
import { templateImprovementService } from '../services/templateImprovementService'
import { qualityRegressionDetector } from '../modules/template-lifecycle/qualityRegressionDetector'
import { templateHealthService } from '../modules/template-lifecycle/templateHealthService'
import { logger } from '../utils/logger'

/**
 * Run quality regression detection across all active templates
 */
export async function runQualityRegressionSweep(): Promise<void> {
  const startTime = Date.now()
  logger.info('[TEMPLATE-ANALYSIS-JOB] Starting quality regression sweep')

  try {
    await qualityRegressionDetector.checkAllTemplates()
    logger.info('[TEMPLATE-ANALYSIS-JOB] Quality regression sweep complete', {
      duration: `${Date.now() - startTime}ms`,
    })
  } catch (error) {
    logger.error('[TEMPLATE-ANALYSIS-JOB] Quality regression sweep failed', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
  }
}

/**
 * Run health score calculation across all active templates (weekly)
 */
export async function runTemplateHealthJob(): Promise<void> {
  const startTime = Date.now()
  logger.info('[TEMPLATE-ANALYSIS-JOB] Starting template health score calculation')

  try {
    await templateHealthService.calculateAllHealthScores()
    logger.info('[TEMPLATE-ANALYSIS-JOB] Template health score calculation complete', {
      duration: `${Date.now() - startTime}ms`,
    })
  } catch (error) {
    logger.error('[TEMPLATE-ANALYSIS-JOB] Template health score calculation failed', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
  }
}

/**
 * Weekly job to analyze all active templates, check quality regressions, and refresh health metrics
 */
export async function runTemplateAnalysisJob(): Promise<void> {
  const startTime = Date.now()

  logger.info('[TEMPLATE-ANALYSIS-JOB] ========================================')
  logger.info('[TEMPLATE-ANALYSIS-JOB] Starting weekly template lifecycle job')
  logger.info('[TEMPLATE-ANALYSIS-JOB] ========================================')

  try {
    await templateImprovementService.analyzeAllTemplates()
  } catch (error) {
    logger.error('[TEMPLATE-ANALYSIS-JOB] Weekly improvement analysis failed', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
  }

  await runQualityRegressionSweep()
  await runTemplateHealthJob()

  const duration = Date.now() - startTime
  logger.info('[TEMPLATE-ANALYSIS-JOB] ========================================')
  logger.info('[TEMPLATE-ANALYSIS-JOB] Weekly template lifecycle job complete', {
    duration: `${duration}ms`,
    durationMinutes: Math.round(duration / 60000),
  })
  logger.info('[TEMPLATE-ANALYSIS-JOB] ========================================')
}

/**
 * Initialize template lifecycle cron jobs
 * - Weekly lifecycle analysis + health refresh: Mondays at 2:00 AM
 * - Daily regression sweep: Every day at 3:00 AM
 */
export function initializeTemplateAnalysisJob(): void {
  const weeklySchedule = '0 2 * * 1'
  const dailyRegressionSchedule = '0 3 * * *'

  cron.schedule(weeklySchedule, async () => {
    logger.info('[TEMPLATE-ANALYSIS-JOB] Cron trigger: Starting weekly template lifecycle job')
    await runTemplateAnalysisJob()
  })

  cron.schedule(dailyRegressionSchedule, async () => {
    logger.info('[TEMPLATE-ANALYSIS-JOB] Cron trigger: Starting daily quality regression sweep')
    await runQualityRegressionSweep()
  })

  logger.info('[TEMPLATE-ANALYSIS-JOB] Scheduled weekly lifecycle job: Mondays at 2:00 AM', {
    schedule: weeklySchedule,
  })
  logger.info('[TEMPLATE-ANALYSIS-JOB] Scheduled daily regression sweep: Daily at 3:00 AM', {
    schedule: dailyRegressionSchedule,
  })
}

// Export for manual triggering
export { templateImprovementService, qualityRegressionDetector, templateHealthService }
