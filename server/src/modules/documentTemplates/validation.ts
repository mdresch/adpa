/**
 * Document Templates Validation Schemas
 * Joi validation schemas for document template operations
 */

import Joi from 'joi'

export const VALID_FRAMEWORKS = [
  'TOGAF',
  'SABSA',
  'COBIT',
  'ITIL',
  'Custom',
  'BABOK',
  'BABOK v3',
  'PMBOK',
  'PMBOK 7',
  'DMBOK',
  'DMBOK 2.0',
  'Construction',
  'Design Thinking',
  'ZACHMAN',
  'FEAF',
  'DoDAF',
  'MODAF',
] as const

// Template variable schema
const templateVariable = Joi.object({
  id: Joi.string().optional(),
  name: Joi.string().min(1).max(100).required(),
  type: Joi.string().valid('text', 'number', 'date', 'boolean', 'select', 'textarea', 'array').required(),
  label: Joi.string().max(200).allow('').optional(),
  required: Joi.boolean().default(false),
  default: Joi.any().optional(),
  default_value: Joi.any().optional(),
  options: Joi.array().items(Joi.string()).when('type', {
    is: 'select',
    then: Joi.required(),
    otherwise: Joi.optional(),
  }),
  description: Joi.string().max(500).allow('', null).optional(),
})

const contextInjectionConfig = Joi.object({
  enabled: Joi.boolean().default(false),
  sources: Joi.array().items(Joi.object({
    type: Joi.string().valid('project_data', 'user_preferences', 'document_history', 'external_api', 'database_query', 'file_content').required(),
    source_id: Joi.string().required(),
    source_name: Joi.string().required(),
    query: Joi.string().optional(),
    parameters: Joi.object().optional(),
    weight: Joi.number().min(0).max(1).optional(),
    enabled: Joi.boolean().default(true),
    metadata: Joi.object().optional(),
  })).default([]),
  injection_strategy: Joi.string().valid('prepend', 'append', 'interleave', 'structured').default('prepend'),
  max_context_length: Joi.number().integer().min(100).max(50000).default(4000),
  context_priority: Joi.string().valid('high', 'medium', 'low').default('medium'),
  metadata: Joi.object().optional(),
}).allow(null)

const templateParagraphItem = Joi.object({
  section_name: Joi.string().required(),
  section_type: Joi.string().valid('header', 'paragraph', 'list', 'table', 'code_block', 'summary', 'conclusion').required(),
  description: Joi.string().allow('').optional(),
  required: Joi.boolean().default(true),
  order: Joi.number().integer().min(1).required(),
  prompt_guidance: Joi.string().max(5000).allow('', null).optional(),
})

const templateParagraphsArray = Joi.array().items(templateParagraphItem)

const gkgContextStrategy = Joi.object({
  profile: Joi.string().valid(
    'governance_full',
    'charter_light',
    'requirements_only',
    'risks_only',
    'stakeholders_only',
    'custom'
  ).optional(),
  entityTypes: Joi.array().items(Joi.string()).optional(),
  scope: Joi.string().valid(
    'same_project',
    'same_project_top_docs',
    'dependent_projects',
    'all_accessible'
  ).optional(),
  maxDocuments: Joi.number().integer().min(1).max(100).optional(),
  maxUnits: Joi.number().integer().min(1).max(10000).optional(),
  traceableOnly: Joi.boolean().optional(),
  documentStatusFilter: Joi.string().valid(
    'approved_published_only',
    'include_draft_review'
  ).optional(),
}).allow(null)

const commonTemplateOptionalFields = {
  description: Joi.string().max(1000).allow('', null).optional(),
  category: Joi.string().max(100).allow('', null).optional(),
  variables: Joi.array().items(templateVariable).optional(),
  is_public: Joi.boolean().optional(),
  system_prompt: Joi.string().max(50000).allow('', null).optional(),
  prompt_version: Joi.number().integer().min(0).optional(),
  context_injection_config: contextInjectionConfig.optional(),
  // Allow flexible prompt_build_up structure for different template builder versions
  prompt_build_up: Joi.object().unknown(true).allow(null).optional(),
  gkg_context_strategy: gkgContextStrategy.optional(),
}

const v1ExtraFields = {
  template_scope: Joi.string().valid('standard', 'company', 'user').optional(),
  company_id: Joi.string().uuid().allow(null, '').optional(),
  quality_threshold: Joi.number().min(0).max(100).optional(),
  development_status: Joi.string().valid(
    'draft',
    'testing',
    'compliance',
    'validated',
    'production',
    'archived',
    'deprecated'
  ).optional(),
}

export const templateValidationSchemas = {
  templateVariable,
  gkgContextStrategy,

  // Create template request (/api/document-templates)
  createTemplate: Joi.object({
    ...commonTemplateOptionalFields,
    name: Joi.string().min(2).max(255).required(),
    framework: Joi.string().valid(...VALID_FRAMEWORKS).required(),
    content: Joi.object().required(),
    variables: Joi.array().items(templateVariable).default([]),
    is_public: Joi.boolean().default(false),
    template_paragraphs: templateParagraphsArray.allow(null).optional(),
  }),

  // Update template request (/api/document-templates)
  updateTemplate: Joi.object({
    ...commonTemplateOptionalFields,
    name: Joi.string().min(2).max(255).optional(),
    framework: Joi.string().valid(...VALID_FRAMEWORKS).optional(),
    content: Joi.object().optional(),
    template_paragraphs: templateParagraphsArray.allow(null).optional(),
  }),

  // Create template request (/api/templates)
  createTemplateV1: Joi.object({
    ...commonTemplateOptionalFields,
    ...v1ExtraFields,
    name: Joi.string().min(2).max(255).required(),
    framework: Joi.string().valid(...VALID_FRAMEWORKS).required(),
    content: Joi.alternatives().try(Joi.object(), Joi.string().allow('')).required(),
    variables: Joi.array().items(templateVariable).default([]),
    is_public: Joi.boolean().default(false),
    template_paragraphs: Joi.alternatives().try(templateParagraphsArray, Joi.string().allow(''), Joi.valid(null)).optional(),
  }),

  // Update template request (/api/templates)
  updateTemplateV1: Joi.object({
    ...commonTemplateOptionalFields,
    ...v1ExtraFields,
    name: Joi.string().min(2).max(255).optional(),
    framework: Joi.string().valid(...VALID_FRAMEWORKS).optional(),
    content: Joi.alternatives().try(Joi.object(), Joi.string().allow('')).optional(),
    template_paragraphs: Joi.alternatives().try(templateParagraphsArray, Joi.string().allow(''), Joi.valid(null)).optional(),
  }),

  // Clone template request
  cloneTemplate: Joi.object({
    name: Joi.string().min(2).max(255).required(),
    description: Joi.string().max(1000).allow('', null).optional(),
    is_public: Joi.boolean().default(false),
  }),

  // Query parameters for listing templates (/api/document-templates)
  templateListQuery: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(200).default(100),
    framework: Joi.string().valid(...VALID_FRAMEWORKS).optional(),
    category: Joi.string().max(100).optional(),
    search: Joi.string().max(100).optional(),
    is_public: Joi.boolean().optional(),
  }),

  // Query parameters for listing templates (/api/templates)
  templateListQueryV1: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(200).default(100),
    framework: Joi.string().valid(...VALID_FRAMEWORKS).optional(),
    category: Joi.string().max(100).optional(),
    search: Joi.string().max(100).optional(),
    is_public: Joi.boolean().optional(),
    template_scope: Joi.string().valid('all', 'standard', 'company', 'user').optional(),
  }),

  // UUID parameter validation
  uuidParam: Joi.object({
    id: Joi.string().uuid().required(),
  }),

  // Template ID parameter validation
  templateIdParam: Joi.object({
    templateId: Joi.string().uuid().required(),
  }),

  // Trash query parameters
  trashQuery: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(200).default(100),
  }),
}

// Re-export for convenience
export const {
  createTemplate,
  updateTemplate,
  createTemplateV1,
  updateTemplateV1,
  cloneTemplate,
  templateListQuery,
  templateListQueryV1,
  uuidParam,
  templateIdParam,
  trashQuery,
} = templateValidationSchemas
