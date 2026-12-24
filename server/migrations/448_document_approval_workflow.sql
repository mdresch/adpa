-- Seed global document_approval workflow for generated document approval routing

INSERT INTO approval_workflows (
  name,
  description,
  workflow_type,
  routing_rules,
  approval_stages,
  sla_hours,
  critical_sla_hours,
  escalation_enabled,
  escalation_after_hours,
  escalation_to,
  notification_channels,
  is_active
)
SELECT
  'Document Approval Workflow',
  'Default approval workflow for AI-generated and manually created documents, routed to the instructed reviewer/author.',
  'document_approval',
  '{"auto_route": true}'::jsonb,
  '[
    {
      "stage": 1,
      "name": "Document Review",
      "approver_role": "reviewer",
      "required_approvals": 1,
      "approval_type": "any",
      "timeout_hours": 72
    }
  ]'::jsonb,
  72,
  24,
  false,
  null,
  ARRAY[]::text[],
  ARRAY['in_app', 'email']::text[],
  true
WHERE NOT EXISTS (
  SELECT 1 FROM approval_workflows WHERE workflow_type = 'document_approval'
);
