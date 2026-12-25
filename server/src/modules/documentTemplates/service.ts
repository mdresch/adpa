/**
 * Document Templates Service
 * Business logic for document template management
 */

import { pool } from '../../database/connection'
import { cache } from '../../utils/redis'
import { logger } from '../../utils/logger'
import { randomUUID as uuidv4 } from 'crypto'
import { templateAuditService } from '../../services/templateAuditService'
import type {
  DocumentTemplate,
  CreateTemplateRequest,
  UpdateTemplateRequest,
  CloneTemplateRequest,
  TemplateListQuery,
  TemplateListResponse,
  AuthenticatedUser,
  GkgContextStrategy
} from './types'

export class DocumentTemplateService {
  private isAdminUser(user: AuthenticatedUser): boolean {
    const role = user.role?.toLowerCase()
    return role === 'admin' || role === 'super_admin'
  }

  private isSuperAdminUser(user: AuthenticatedUser): boolean {
    return user.role?.toLowerCase() === 'super_admin'
  }

  private canReadCachedTemplate(template: any, user: AuthenticatedUser): boolean {
    if (this.isAdminUser(user)) return true
    if (template?.is_public === true) return true
    if (template?.template_scope === 'standard') return true
    return template?.created_by === user.id
  }

  private parseCachedTemplate(cached: unknown): DocumentTemplate | null {
    if (!cached) return null
    if (typeof cached === 'string') {
      try {
        return JSON.parse(cached) as DocumentTemplate
      } catch {
        return null
      }
    }
    return cached as DocumentTemplate
  }

  /**
   * Get paginated list of templates
   */
  async getTemplates(query: TemplateListQuery, user: AuthenticatedUser): Promise<TemplateListResponse> {
    const { page = 1, limit = 100, framework, category, search, is_public } = query
    const offset = (Number(page) - 1) * Number(limit)

    logger.info(`📊 getTemplates called: page=${page}, limit=${limit}, framework=${framework || 'none'}, user=${user.email}`)

    let sqlQuery = `
      SELECT t.*, u.name as created_by_name
      FROM templates t
      LEFT JOIN users u ON t.created_by = u.id
      WHERE (t.is_public = true OR t.created_by = $1)
        AND t.deleted_at IS NULL
    `

    const params: any[] = [user.id]
    let paramCount = 1

    if (framework) {
      paramCount++
      sqlQuery += ` AND t.framework = $${paramCount}`
      params.push(framework)
    }

    if (category) {
      paramCount++
      sqlQuery += ` AND t.category = $${paramCount}`
      params.push(category)
    }

    if (search) {
      paramCount++
      sqlQuery += ` AND (t.name ILIKE $${paramCount} OR t.description ILIKE $${paramCount})`
      params.push(`%${search}%`)
    }

    if (is_public !== undefined) {
      paramCount++
      sqlQuery += ` AND t.is_public = $${paramCount}`
      params.push(is_public)
    }

    sqlQuery += ` ORDER BY t.created_at DESC LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}`
    params.push(limit, offset)

    const result = await pool.query(sqlQuery, params)

    logger.info(`📋 Found ${result.rows.length} templates in query result`)

    // Count total matching templates
    let countQuery = "SELECT COUNT(*) FROM templates t WHERE (t.is_public = true OR t.created_by = $1) AND t.deleted_at IS NULL"
    const countParams: Array<string | boolean> = [user.id]
    let countParamCount = 1

    if (framework) {
      countParamCount++
      countQuery += ` AND t.framework = $${countParamCount}`
      countParams.push(framework)
    }

    if (category) {
      countParamCount++
      countQuery += ` AND t.category = $${countParamCount}`
      countParams.push(category)
    }

    if (search) {
      countParamCount++
      countQuery += ` AND (t.name ILIKE $${countParamCount} OR t.description ILIKE $${countParamCount})`
      countParams.push(`%${search}%`)
    }

    if (is_public !== undefined) {
      countParamCount++
      countQuery += ` AND t.is_public = $${countParamCount}`
      countParams.push(is_public)
    }

    const countResult = await pool.query(countQuery, countParams)
    const total = Number.parseInt(countResult.rows[0].count)

    logger.info(`📊 Returning ${result.rows.length} templates out of ${total} total (limit=${limit})`)

    return {
      templates: result.rows,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / Number(limit)),
      },
    }
  }

  /**
   * Get template by ID
   */
  async getTemplateById(id: string, user: AuthenticatedUser): Promise<DocumentTemplate | null> {
    // Check cache first, then enforce authorization before returning
    const cacheKey = `template:${id}`
    const cached = await cache.get(cacheKey)
    const parsedCached = this.parseCachedTemplate(cached)
    if (parsedCached) {
      if (!this.canReadCachedTemplate(parsedCached, user)) {
        return null
      }
      return parsedCached
    }

    const isAdmin = this.isAdminUser(user)
    const result = await pool.query(
      `
      SELECT t.*, u.name as created_by_name
      FROM templates t
      LEFT JOIN users u ON t.created_by = u.id
      WHERE t.id = $1 AND ($3::boolean OR t.is_public = true OR t.template_scope = 'standard' OR t.created_by = $2) AND t.deleted_at IS NULL
    `,
      [id, user.id, isAdmin]
    )

    if (result.rows.length === 0) {
      return null
    }

    const template = result.rows[0]

    // Cache the template object directly (cache.set handles JSON serialization)
    await cache.set(cacheKey, template, 3600) // 1 hour

    return template
  }

  /**
   * Get template GKG context strategy by ID (pipeline use only; no auth).
   * Used by document generation to fetch GKG context by template strategy.
   */
  async getTemplateGkgStrategy(id: string): Promise<GkgContextStrategy | null> {
    const result = await pool.query(
      `SELECT gkg_context_strategy FROM templates WHERE id = $1 AND deleted_at IS NULL`,
      [id]
    )
    if (result.rows.length === 0) return null
    const row = result.rows[0]
    const strategy = row?.gkg_context_strategy
    return strategy && typeof strategy === 'object' ? strategy as GkgContextStrategy : null
  }

  /**
   * Create new template
   */
  async createTemplate(data: CreateTemplateRequest, user: AuthenticatedUser): Promise<DocumentTemplate> {
    const {
      name,
      description,
      framework,
      category,
      content,
      variables = [],
      is_public = false,
      prompt_version,
      system_prompt,
      context_injection_config,
      prompt_build_up,
      template_paragraphs,
      gkg_context_strategy
    } = data
    const id = uuidv4()

    const result = await pool.query(
      `
      INSERT INTO templates (
        id, name, description, framework, category, content, variables, is_public,
        created_by, system_prompt, context_injection_config, prompt_build_up, template_paragraphs, gkg_context_strategy, prompt_version
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      RETURNING *
    `,
      [
        id,
        name,
        description,
        framework,
        category,
        JSON.stringify(content),
        JSON.stringify(variables),
        is_public,
        user.id,
        system_prompt ?? null,
        context_injection_config ? JSON.stringify(context_injection_config) : null,
        prompt_build_up ? JSON.stringify(prompt_build_up) : null,
        template_paragraphs ? JSON.stringify(template_paragraphs) : null,
        gkg_context_strategy ? JSON.stringify(gkg_context_strategy) : null,
        prompt_version ?? 1,
      ]
    )

    logger.info(`Template created: ${name} by ${user.email}`)

    // Trigger background audit in a non-blocking manner (advisory)
    setImmediate(async () => {
        try {
          const auditId = await templateAuditService.createPendingAudit(result.rows[0].id, 'lifecycle', 1)
          await templateAuditService.runAudit(auditId, result.rows[0])
        } catch (err) {
          logger.error(`[TEMPLATE-AUDIT] Background lifecycle hook failed for new template ${result.rows[0].id}`, err)
        }
    })

    return result.rows[0]
  }

  /**
   * Update template
   */
  async updateTemplate(id: string, data: UpdateTemplateRequest, user: AuthenticatedUser): Promise<DocumentTemplate | null> {
    const {
      name,
      description,
      framework,
      category,
      content,
      variables,
      is_public,
      prompt_version,
      system_prompt,
      context_injection_config,
      prompt_build_up,
      template_paragraphs,
      gkg_context_strategy
    } = data

    // Check if template exists and user has permission
    const templateCheck = await pool.query(
      "SELECT created_by, is_read_only, template_scope FROM templates WHERE id = $1 AND deleted_at IS NULL",
      [id]
    )

    if (templateCheck.rows.length === 0) {
      return null
    }

    const template = templateCheck.rows[0]

    if ((template.is_read_only === true || template.template_scope === 'standard') && !this.isSuperAdminUser(user)) {
      throw new Error("Access denied")
    }

    if (template.created_by !== user.id && !this.isAdminUser(user)) {
      throw new Error("Access denied")
    }

    const hasSystemPrompt = system_prompt !== undefined
    const coreFieldsChanged =
      content !== undefined ||
      variables !== undefined ||
      hasSystemPrompt ||
      template_paragraphs !== undefined ||
      context_injection_config !== undefined ||
      prompt_build_up !== undefined ||
      gkg_context_strategy !== undefined

    const result = await pool.query(
      `
      UPDATE templates
      SET name = COALESCE($1, name),
          description = COALESCE($2, description),
          framework = COALESCE($3, framework),
          category = COALESCE($4, category),
          content = COALESCE($5, content),
          variables = COALESCE($6, variables),
          is_public = COALESCE($7, is_public),
          development_status = CASE WHEN $15 THEN 'testing' ELSE development_status END,
          system_prompt = CASE WHEN $14 THEN $8 ELSE system_prompt END,
          context_injection_config = COALESCE($9, context_injection_config),
          prompt_build_up = COALESCE($10, prompt_build_up),
          template_paragraphs = COALESCE($11, template_paragraphs),
          gkg_context_strategy = COALESCE($12, gkg_context_strategy),
          prompt_version = COALESCE($13, prompt_version),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $16
      RETURNING *
    `,
      [
        name ?? null,
        description ?? null,
        framework ?? null,
        category ?? null,
        content ? JSON.stringify(content) : null,
        variables ? JSON.stringify(variables) : null,
        is_public ?? null,
        hasSystemPrompt ? (system_prompt ?? null) : null,
        context_injection_config ? JSON.stringify(context_injection_config) : null,
        prompt_build_up ? JSON.stringify(prompt_build_up) : null,
        template_paragraphs ? JSON.stringify(template_paragraphs) : null,
        gkg_context_strategy ? JSON.stringify(gkg_context_strategy) : null,
        prompt_version ?? null,
        hasSystemPrompt,
        coreFieldsChanged,
        id,
      ]
    )

    // Clear cache
    await cache.del(`template:${id}`)

    logger.info(`Template updated: ${id} by ${user.email}`)

    // Trigger background audit in a non-blocking manner (advisory)
    setImmediate(async () => {
      try {
        const versionResult = await pool.query(
          "SELECT COUNT(*) FROM template_audits WHERE template_id = $1",
          [id]
        )
        const version = Number(versionResult.rows[0].count) + 1
        const auditId = await templateAuditService.createPendingAudit(result.rows[0].id, 'lifecycle', version)
        await templateAuditService.runAudit(auditId, result.rows[0])

      } catch (err) {
        logger.error(`[TEMPLATE-AUDIT] Background lifecycle hook failed for updated template ${id}`, err)
      }
    })

    return result.rows[0]
  }

  /**
   * Delete template (soft delete)
   */
  async deleteTemplate(id: string, user: AuthenticatedUser): Promise<boolean> {
    // Check if template exists and user has permission
    const templateCheck = await pool.query(
      "SELECT created_by, name, is_read_only, template_scope FROM templates WHERE id = $1",
      [id]
    )

    if (templateCheck.rows.length === 0) {
      return false
    }

    const template = templateCheck.rows[0]

    if ((template.is_read_only === true || template.template_scope === 'standard') && !this.isSuperAdminUser(user)) {
      throw new Error("Access denied")
    }

    if (template.created_by !== user.id && !this.isAdminUser(user)) {
      throw new Error("Access denied")
    }

    // Check if template is being used
    const usageCheck = await pool.query(
      "SELECT COUNT(*) FROM documents WHERE template_id = $1",
      [id]
    )

    const usageCount = Number.parseInt(usageCheck.rows[0].count)
    if (usageCount > 0) {
      throw new Error(`Template is being used by ${usageCount} documents and cannot be deleted`)
    }

    // Soft-delete: set deleted_at timestamp and who deleted it
    await pool.query(
      "UPDATE templates SET deleted_at = CURRENT_TIMESTAMP, deleted_by = $2 WHERE id = $1",
      [id, user.id]
    )

    // Clear cache
    await cache.del(`template:${id}`)

    logger.info(`Template soft-deleted: ${id} by ${user.email}`)

    return true
  }

  /**
   * Clone template
   */
  async cloneTemplate(id: string, data: CloneTemplateRequest, user: AuthenticatedUser): Promise<DocumentTemplate | null> {
    const { name, description, is_public = false } = data

    // Get original template
    const originalResult = await pool.query(
      `
      SELECT * FROM templates 
      WHERE id = $1 AND (is_public = true OR created_by = $2) AND deleted_at IS NULL
    `,
      [id, user.id]
    )

    if (originalResult.rows.length === 0) {
      return null
    }

    const original = originalResult.rows[0]
    const newId = uuidv4()

    const result = await pool.query(
      `
      INSERT INTO templates (
        id, name, description, framework, category, content, variables, is_public, created_by,
        system_prompt, context_injection_config, prompt_build_up, template_paragraphs, gkg_context_strategy
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *
    `,
      [
        newId,
        name,
        description || `Clone of ${original.name}`,
        original.framework,
        original.category,
        original.content,
        original.variables,
        is_public,
        user.id,
        original.system_prompt ?? null,
        original.context_injection_config ?? null,
        original.prompt_build_up ?? null,
        original.template_paragraphs ?? null,
        original.gkg_context_strategy ?? null,
      ]
    )

    logger.info(`Template cloned: ${id} -> ${newId} by ${user.email}`)

    return result.rows[0]
  }

  /**
   * Record template usage
   */
  async recordTemplateUsage(id: string, user: AuthenticatedUser): Promise<number | null> {
    const result = await pool.query(
      `
      UPDATE templates 
      SET usage_count = usage_count + 1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND (is_public = true OR created_by = $2) AND deleted_at IS NULL
      RETURNING usage_count
    `,
      [id, user.id]
    )

    if (result.rows.length === 0) {
      return null
    }

    // Clear cache to refresh usage count
    await cache.del(`template:${id}`)

    return result.rows[0].usage_count
  }

  /**
   * Get deleted templates (trash)
   */
  async getDeletedTemplates(page: number = 1, limit: number = 100, user: AuthenticatedUser): Promise<TemplateListResponse> {
    const offset = (page - 1) * limit

    // If user is admin, allow viewing all deleted templates; otherwise restrict to templates deleted by the current user
    const isAdmin = this.isAdminUser(user)

    let query = `SELECT t.*, u.name as created_by_name FROM templates t LEFT JOIN users u ON t.created_by = u.id WHERE t.deleted_at IS NOT NULL`
    const params: any[] = []

    if (!isAdmin) {
      params.push(user.id)
      query += ` AND t.deleted_by = $${params.length}`
    }

    // Order by deletion time desc, apply pagination
    query += ` ORDER BY t.deleted_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`
    params.push(limit, offset)

    const result = await pool.query(query, params)

    // Count total matching
    let countQuery = `SELECT COUNT(*) FROM templates t WHERE t.deleted_at IS NOT NULL`
    const countParams: any[] = []
    if (!isAdmin) {
      countParams.push(user.id)
      countQuery += ` AND t.deleted_by = $${countParams.length}`
    }
    const countResult = await pool.query(countQuery, countParams)
    const total = Number.parseInt(countResult.rows[0].count)

    return {
      templates: result.rows,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    }
  }

  /**
   * Restore deleted template
   */
  async restoreTemplate(id: string, user: AuthenticatedUser): Promise<DocumentTemplate | null> {
    const templateCheck = await pool.query(
      "SELECT created_by, is_read_only, template_scope FROM templates WHERE id = $1 AND deleted_at IS NOT NULL",
      [id]
    )

    if (templateCheck.rows.length === 0) {
      return null
    }

    const template = templateCheck.rows[0]
    if ((template.is_read_only === true || template.template_scope === 'standard') && !this.isSuperAdminUser(user)) {
      throw new Error("Access denied")
    }
    if (template.created_by !== user.id && !this.isAdminUser(user)) {
      throw new Error("Access denied")
    }

    const result = await pool.query(
      "UPDATE templates SET deleted_at = NULL, deleted_by = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *",
      [id]
    )

    await cache.del(`template:${id}`)

    logger.info(`Template restored: ${id} by ${user.email}`)

    return result.rows[0]
  }

  /**
   * Permanently delete template
   */
  async permanentlyDeleteTemplate(id: string, user: AuthenticatedUser): Promise<boolean> {
    const templateCheck = await pool.query(
      "SELECT created_by, is_read_only, template_scope FROM templates WHERE id = $1 AND deleted_at IS NOT NULL",
      [id]
    )

    if (templateCheck.rows.length === 0) {
      return false
    }

    const template = templateCheck.rows[0]
    if ((template.is_read_only === true || template.template_scope === 'standard') && !this.isSuperAdminUser(user)) {
      throw new Error("Access denied")
    }
    if (template.created_by !== user.id && !this.isAdminUser(user)) {
      throw new Error("Access denied")
    }

    await pool.query("DELETE FROM templates WHERE id = $1", [id])
    await cache.del(`template:${id}`)

    logger.info(`Template permanently deleted: ${id} by ${user.email}`)

    return true
  }

  /**
   * Update template entity production statistics (feedback loop)
   */
  async updateTemplateEntityStats(templateId: string, entityCounts: Record<string, number>): Promise<void> {
    try {
      const { default: TemplateAnalyticsService } = await Promise.resolve().then(() => require('../../services/templateAnalyticsService'))
      await TemplateAnalyticsService.updateTemplateEntityProfile(templateId)
      
      // Clear cache
      await cache.del(`template:${templateId}`)
      
      logger.info(`Template entity stats updated for ${templateId} via TemplateAnalyticsService`)
    } catch (error) {
      logger.error(`Failed to update template entity stats for ${templateId}`, error)
    }
  }
}


export const documentTemplateService = new DocumentTemplateService()