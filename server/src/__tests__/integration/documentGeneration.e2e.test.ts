import { AIGenerationJobService } from '../../services/jobs/AIGenerationJobService';
import { documentGenerationService } from '../../services/documentGenerationService';
import { aiService } from '../../services/aiService';
import { pool } from '../../database/connection';
import { emailNotificationService } from '../../services/emailNotificationService';

jest.mock('crypto', () => ({
  ...jest.requireActual('crypto'),
  randomUUID: jest.fn(() => 'generated-uuid'),
}));

jest.mock('../../database/connection', () => ({
  pool: {
    query: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
    connect: jest.fn(),
    end: jest.fn(),
  },
  getDatabasePoolSafe: jest.fn(() => ({
    query: jest.fn().mockResolvedValue({ rows: [], rowCount: 0 }),
  })),
}));

jest.mock('../../services/aiService', () => ({
  aiService: {
    generateStructuredObject: jest.fn().mockResolvedValue({
      object: {
        sections: [
          { heading: '## Summary', goal: 'Summarize', informational_needs: 'None' }
        ]
      }
    }),
    generateWithFallback: jest.fn().mockResolvedValue({
      text: '## Summary\nThis is a generated document with some <H8>entities</H8>.\n',
      usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 }
    }),
    generate: jest.fn(),
    updateUsageStats: jest.fn(),
  },
  AIService: class AIService {
    constructor() {}
  }
}));

jest.mock('../../services/unifiedAIService', () => ({
  unifiedAIService: {
    generateStructuredObject: jest.fn().mockResolvedValue({
      object: {
        sections: [
          { heading: '## Summary', goal: 'Summarize', informational_needs: 'None' }
        ]
      }
    }),
    generate: jest.fn().mockResolvedValue({
      content: '## Summary\nThis is a generated document with some <H8>entities</H8>.\n',
      usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 }
    }),
  },
}));

jest.mock('../../services/emailNotificationService', () => ({
  emailNotificationService: {
    sendEmail: jest.fn().mockResolvedValue(true),
  },
}));

jest.mock('../../services/jobs/enqueueEntityPersistence', () => ({
  enqueueEntityPersistence: jest.fn().mockResolvedValue('entity-job-123'),
}));

jest.mock('../../utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
  childLogger: jest.fn(() => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() })),
}));

describe('Document Generation E2E Pipeline', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    // Mock DB queries
    (pool.query as jest.Mock).mockImplementation((queryText: string) => {
      if (!queryText || typeof queryText !== 'string') return Promise.resolve({ rows: [], rowCount: 0 });

      if (queryText.includes('INSERT INTO documents')) {
        return Promise.resolve({ rows: [{ id: 'new-doc-id' }], rowCount: 1 });
      }
      if (queryText.includes('FROM projects') || queryText.includes('projects WHERE id')) {
        return Promise.resolve({ rows: [{ id: 'proj-789', name: 'Test Project', description: 'Test' }], rowCount: 1 });
      }
      if (queryText.includes('FROM templates') || queryText.includes('templates WHERE id')) {
        return Promise.resolve({ rows: [{ id: 'tmpl-xyz', name: 'Test Template' }], rowCount: 1 });
      }
      if (queryText.includes('FROM template_paragraphs') || queryText.includes('template_paragraphs WHERE')) {
        return Promise.resolve({ rows: [{ id: 'para-1', template_id: 'tmpl-xyz', order: 1, section_name: 'Summary', section_type: 'SUMMARY', required: true }], rowCount: 1 });
      }
      // approvalWorkflowService.registerDocumentApproval: the seeded
      // document_approval workflow, the created request and its reviewer.
      if (queryText.includes('FROM approval_workflows')) {
        return Promise.resolve({
          rows: [{
            id: 'wf-1',
            workflow_type: 'document_approval',
            sla_hours: 72,
            critical_sla_hours: 24,
            approval_stages: [
              { stage: 1, name: 'Document Review', approver_role: 'reviewer', required_approvals: 1, approval_type: 'any', timeout_hours: 72 }
            ]
          }],
          rowCount: 1
        });
      }
      if (queryText.includes('INSERT INTO approval_requests') || queryText.includes('SELECT ar.*, p.name')) {
        return Promise.resolve({ rows: [{ id: 'approval-1', title: 'Approval', priority: 'medium', severity: 'medium', current_stage: 1, sla_deadline: new Date() }], rowCount: 1 });
      }
      if (queryText.includes('SELECT astep.*, u.email')) {
        return Promise.resolve({ rows: [{ id: 'step-1', approver_user_id: 'user-001', email: 'reviewer@example.com', user_name: 'Reviewer' }], rowCount: 1 });
      }
      // Concurrency claim guard (AIGenerationJobService.processJob): must succeed
      // so this test exercises the real pipeline rather than hitting the
      // "already claimed by another live invocation" skip path.
      if (queryText.includes('UPDATE jobs') && queryText.includes('processing_started_at = CURRENT_TIMESTAMP') && queryText.includes('RETURNING id')) {
        return Promise.resolve({ rows: [{ id: 'job-123' }], rowCount: 1 });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });

    // createApprovalRequest runs in a transaction on a dedicated client.
    (pool.connect as jest.Mock).mockResolvedValue({ query: pool.query, release: jest.fn() });
  });

  it('generates a document, saves it, queues entity extraction, and queues approval request', async () => {
    // Force the document to require human approval
    const mockDb = {
      query: (pool.query as jest.Mock)
    };

    const job = {
      id: 'job-123',
      name: 'ai-generate',
      data: {
        jobId: 'job-123',
        documentId: 'doc-abc',
        template_id: 'tmpl-xyz',
        variables: { project_id: 'proj-789' },
        projectId: 'proj-789',
        userId: 'user-001',
        prompt: 'Create a test document',
        provider: 'openai',
        generation_metadata: {
          compliance_status: 'PENDING_HUMAN_APPROVAL' // Force approval queue
        }
      }
    };

    const options = { workerId: 'worker-1', updateJobStatus: jest.fn() };
    const deps = {
      database: mockDb,
      updateStatus: jest.fn(),
      checkCancellation: jest.fn()
    };

    const result = await AIGenerationJobService.processJob(job as any, options as any, deps as any);
    console.log("processJob result:", result);

    // 1. Verify LLM was called
    const { unifiedAIService } = require('../../services/unifiedAIService');
    expect(unifiedAIService.generateStructuredObject).toHaveBeenCalled();
    expect(unifiedAIService.generate).toHaveBeenCalled();

    // 2. Verify Document was inserted
    expect(mockDb.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO documents'),
      expect.arrayContaining(['draft'])
    );

    // 3. Verify Entity Persistence was queued
    const { enqueueEntityPersistence } = require('../../services/jobs/enqueueEntityPersistence');
    expect(enqueueEntityPersistence).toHaveBeenCalledWith(
      expect.objectContaining({
        documentId: 'new-doc-id',
        projectId: 'proj-789'
      })
    );

    // 4. Verify Approval Request was inserted
    expect(mockDb.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO approval_requests'),
      expect.arrayContaining(['document_approval', 'new-doc-id', 'pending'])
    );
    expect(mockDb.query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'pending_approval'"),
      ['new-doc-id']
    );

    // 5. Verify the reviewer was notified
    expect(emailNotificationService.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'reviewer@example.com' })
    );
  });
});
