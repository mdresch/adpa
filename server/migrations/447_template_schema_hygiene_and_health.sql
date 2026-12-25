-- Migration 447: Template Schema Hygiene, Health Metrics Table, Statistics View, and Framework Normalization
-- Fixes P1 audit findings:
--   1. quality_threshold & framework_compliance_score were NUMERIC(3,0) causing DEFAULT 0.70 to round to 1.
--   2. Missing template_health_metrics table required by TemplateHealthService (Pillar 6 REQ-010).
--   3. Missing template_statistics view required by TemplateRepository.findStatistics / findStatisticsById.
--   4. Normalizes legacy framework strings ('PMBOK' -> 'PMBOK 7', 'BABOK' -> 'BABOK v3', 'DMBOK' -> 'DMBOK 2.0').

BEGIN;

-- 1. Fix numeric precision/scale on templates.quality_threshold and framework_compliance_score
ALTER TABLE public.templates
  ALTER COLUMN quality_threshold TYPE NUMERIC(5,2),
  ALTER COLUMN quality_threshold SET DEFAULT 0.70,
  ALTER COLUMN framework_compliance_score TYPE NUMERIC(5,2);

-- Restore rows whose quality_threshold was rounded from 0.70 to 1 by the previous NUMERIC(3,0) column type
UPDATE public.templates
SET quality_threshold = 0.70
WHERE quality_threshold = 1;

-- 2. Create template_health_metrics table (Pillar 6 REQ-010)
CREATE TABLE IF NOT EXISTS public.template_health_metrics (
  template_id UUID PRIMARY KEY REFERENCES public.templates(id) ON DELETE CASCADE,
  health_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  success_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  avg_quality NUMERIC(5,2) NOT NULL DEFAULT 0,
  usage_count INTEGER NOT NULL DEFAULT 0,
  audit_count INTEGER NOT NULL DEFAULT 0,
  improvement_count INTEGER NOT NULL DEFAULT 0,
  is_critical BOOLEAN NOT NULL DEFAULT false,
  calculated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_template_health_metrics_critical
  ON public.template_health_metrics (is_critical, health_score ASC)
  WHERE is_critical = true;

-- 3. Create template_statistics view (used by TemplateRepository.findStatistics / findStatisticsById)
CREATE OR REPLACE VIEW public.template_statistics AS
SELECT
  t.id,
  t.name,
  t.framework,
  t.category,
  t.development_status,
  t.template_scope,
  t.is_public,
  t.usage_count,
  COALESCE(tu.total_uses, 0)::INTEGER AS total_uses,
  COALESCE(tu.unique_users, 0)::INTEGER AS unique_users,
  COALESCE(tu.unique_projects, 0)::INTEGER AS unique_projects,
  COALESCE(tu.avg_word_count, 0)::NUMERIC(10,2) AS avg_word_count,
  COALESCE(tu.avg_quality_score, 0)::NUMERIC(5,2) AS avg_quality_score,
  COALESCE(tu.avg_generation_time_ms, 0)::NUMERIC(10,2) AS avg_generation_time_ms,
  COALESCE(tu.success_rate, 0)::NUMERIC(5,2) AS success_rate,
  tu.last_used_at,
  COALESCE(dc.document_count, 0)::INTEGER AS document_count
FROM public.templates t
LEFT JOIN (
  SELECT
    template_id,
    COUNT(*) AS total_uses,
    COUNT(DISTINCT user_id) AS unique_users,
    COUNT(DISTINCT project_id) AS unique_projects,
    ROUND(AVG(word_count)::NUMERIC, 2) AS avg_word_count,
    ROUND(AVG(quality_score)::NUMERIC, 2) AS avg_quality_score,
    ROUND(AVG(generation_time_ms)::NUMERIC, 2) AS avg_generation_time_ms,
    ROUND((COUNT(*) FILTER (WHERE success = true)::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 2) AS success_rate,
    MAX(used_at) AS last_used_at
  FROM public.template_usage
  GROUP BY template_id
) tu ON tu.template_id = t.id
LEFT JOIN (
  SELECT template_id, COUNT(*) AS document_count
  FROM public.documents
  WHERE deleted_at IS NULL
  GROUP BY template_id
) dc ON dc.template_id = t.id
WHERE t.deleted_at IS NULL;

-- 4. Normalize legacy framework taxonomy strings on templates
UPDATE public.templates SET framework = 'PMBOK 7'   WHERE framework = 'PMBOK';
UPDATE public.templates SET framework = 'BABOK v3'  WHERE framework = 'BABOK';
UPDATE public.templates SET framework = 'DMBOK 2.0' WHERE framework = 'DMBOK';

COMMIT;
