jest.mock('../../../database/connection', () => ({
  pool: {
    query: jest.fn(),
  },
}));

jest.mock('../../../utils/redis', () => ({
  cache: {
    del: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
  },
}));

jest.mock('../../../utils/logger', () => ({
  childLogger: jest.fn(() => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  })),
}));

jest.mock('../../../middleware/analyticsMiddleware', () => ({
  trackActivity: {
    viewTemplate: jest.fn(),
    createTemplate: jest.fn(),
    updateTemplate: jest.fn(),
    deleteTemplate: jest.fn(),
  },
}));

jest.mock('../../../services/templateAnalyticsService', () => ({
  __esModule: true,
  default: {
    createVersion: jest.fn(),
    getVersionHistory: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('../../../services/templateAuditService', () => ({
  templateAuditService: {
    createPendingAudit: jest.fn().mockResolvedValue('audit-1'),
    runAudit: jest.fn().mockResolvedValue(undefined),
    getTemplateAudits: jest.fn().mockResolvedValue([]),
    triggerManualAudit: jest.fn().mockResolvedValue('manual-audit-1'),
  },
}));

import { TemplateController } from '../TemplateController';
import { pool } from '../../../database/connection';
import { cache } from '../../../utils/redis';
import { templateAuditService } from '../../../services/templateAuditService';

function createRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  } as any;
}

describe('TemplateController security, caching, and lifecycle audits (C2/C3)', () => {
  let controller: TemplateController;
  let mockRepo: any;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new TemplateController();
    mockRepo = {
      findById: jest.fn(),
      findRawById: jest.fn(),
      findRecentUsage: jest.fn().mockResolvedValue([]),
      findVersionHistory: jest.fn().mockResolvedValue([]),
      findOptimizationHistory: jest.fn().mockResolvedValue([]),
      countActiveDocuments: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      restore: jest.fn(),
      softDelete: jest.fn(),
      hardDelete: jest.fn(),
    };
    (controller as any).repository = mockRepo;
    (pool.query as jest.Mock).mockResolvedValue({ rows: [{ company_id: 'company-1', count: '2' }] });
  });

  describe('getById cache authorization and serialization', () => {
    it('returns 404 when a cached private template belongs to another user', async () => {
      (cache.get as jest.Mock).mockResolvedValue({
        id: 'tpl-private',
        name: 'Secret',
        template_scope: 'user',
        is_public: false,
        created_by: 'other-user',
      });

      const req = { params: { id: 'tpl-private' }, user: { id: 'user-1', role: 'user' } } as any;
      const res = createRes();
      const next = jest.fn();

      await controller.getById(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'Template not found' });
      expect(mockRepo.findById).not.toHaveBeenCalled();
    });

    it('stores raw template objects (no double JSON.stringify) on cache miss', async () => {
      const tpl = {
        id: 'tpl-public',
        name: 'Public',
        template_scope: 'user',
        is_public: true,
        created_by: 'other-user',
      };
      (cache.get as jest.Mock).mockResolvedValue(null);
      mockRepo.findById.mockResolvedValue(tpl);

      const req = { params: { id: 'tpl-public' }, user: { id: 'user-1', role: 'user' } } as any;
      const res = createRes();
      const next = jest.fn();

      await controller.getById(req, res, next);

      expect(cache.set).toHaveBeenCalledWith('template:tpl-public', tpl, 3600);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ template: tpl }));
    });

    it('safely parses legacy JSON-string cached entries', async () => {
      const tpl = {
        id: 'tpl-legacy',
        name: 'Legacy',
        template_scope: 'standard',
        is_public: true,
        created_by: 'admin-1',
      };
      (cache.get as jest.Mock).mockResolvedValue(JSON.stringify(tpl));

      const req = { params: { id: 'tpl-legacy' }, user: { id: 'user-1', role: 'user' } } as any;
      const res = createRes();
      const next = jest.fn();

      await controller.getById(req, res, next);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ template: tpl }));
    });
  });

  describe('write authorization (update, restore, softDelete, hardDelete)', () => {
    it('returns 403 when non-owner tries to update another user template', async () => {
      mockRepo.findRawById.mockResolvedValue({
        id: 'tpl-1',
        template_scope: 'user',
        is_read_only: false,
        created_by: 'owner-1',
      });

      const req = { params: { id: 'tpl-1' }, body: { name: 'Hacked' }, user: { id: 'attacker', role: 'user' } } as any;
      const res = createRes();

      await controller.update(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('returns 403 when non-super-admin tries to update a standard read-only template', async () => {
      mockRepo.findRawById.mockResolvedValue({
        id: 'tpl-std',
        template_scope: 'standard',
        is_read_only: true,
        created_by: 'admin-1',
      });

      const req = { params: { id: 'tpl-std' }, body: { name: 'Override' }, user: { id: 'admin-1', role: 'admin' } } as any;
      const res = createRes();

      await controller.update(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('returns 403 for cross-company admin updating a company-scoped template', async () => {
      (pool.query as jest.Mock).mockResolvedValueOnce({ rows: [{ company_id: 'company-2' }] });
      mockRepo.findRawById.mockResolvedValue({
        id: 'tpl-co',
        template_scope: 'company',
        company_id: 'company-1',
        is_read_only: false,
        created_by: 'owner-co1',
      });

      const req = { params: { id: 'tpl-co' }, body: { name: 'CrossCo' }, user: { id: 'admin-co2', role: 'admin' } } as any;
      const res = createRes();

      await controller.update(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('triggers Pillar 6 lifecycle audit on update with core field changes', async () => {
      mockRepo.findRawById.mockResolvedValue({
        id: 'tpl-1',
        template_scope: 'user',
        is_read_only: false,
        created_by: 'owner-1',
      });
      const updated = { id: 'tpl-1', name: 'Updated', system_prompt: 'New prompt' };
      mockRepo.update.mockResolvedValue(updated);

      const req = { params: { id: 'tpl-1' }, body: { system_prompt: 'New prompt' }, user: { id: 'owner-1', role: 'user' } } as any;
      const res = createRes();

      await controller.update(req, res, jest.fn());
      await new Promise((resolve) => setImmediate(resolve));

      expect(res.json).toHaveBeenCalledWith({ message: 'Template updated successfully', template: updated });
      expect(templateAuditService.createPendingAudit).toHaveBeenCalledWith('tpl-1', 'lifecycle', 3);
      expect(templateAuditService.runAudit).toHaveBeenCalledWith('audit-1', updated);
    });

    it('blocks softDelete when active documents reference the template', async () => {
      mockRepo.findRawById.mockResolvedValue({
        id: 'tpl-1',
        template_scope: 'user',
        is_read_only: false,
        created_by: 'owner-1',
      });
      mockRepo.countActiveDocuments.mockResolvedValue(3);

      const req = { params: { id: 'tpl-1' }, user: { id: 'owner-1', role: 'user' } } as any;
      const res = createRes();

      await controller.softDelete(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockRepo.softDelete).not.toHaveBeenCalled();
    });

    it('blocks hardDelete when template is not in trash or archived', async () => {
      mockRepo.findRawById.mockResolvedValue({
        id: 'tpl-1',
        template_scope: 'user',
        is_read_only: false,
        created_by: 'owner-1',
        deleted_at: null,
        development_status: 'draft',
      });

      const req = { params: { id: 'tpl-1' }, user: { id: 'owner-1', role: 'user' } } as any;
      const res = createRes();

      await controller.hardDelete(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockRepo.hardDelete).not.toHaveBeenCalled();
    });

    it('returns 403 when non-owner tries to restore a deleted template', async () => {
      mockRepo.findRawById.mockResolvedValue({
        id: 'tpl-1',
        template_scope: 'user',
        is_read_only: false,
        created_by: 'owner-1',
        deleted_at: new Date(),
      });

      const req = { params: { id: 'tpl-1' }, user: { id: 'other', role: 'user' } } as any;
      const res = createRes();

      await controller.restore(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockRepo.restore).not.toHaveBeenCalled();
    });
  });

  describe('clone scope enforcement', () => {
    it('passes caller visibility context instead of superAdmin=true and returns 404 for private templates', async () => {
      mockRepo.findById.mockResolvedValue(null);

      const req = {
        params: { id: 'tpl-secret' },
        body: { name: 'Stolen Clone', is_public: false },
        user: { id: 'user-1', role: 'user' },
      } as any;
      const res = createRes();

      await controller.clone(req, res, jest.fn());

      expect(mockRepo.findById).toHaveBeenCalledWith('tpl-secret', false, 'company-1', 'user-1');
      expect(res.status).toHaveBeenCalledWith(404);
      expect(mockRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('getAudits and triggerAudit', () => {
    it('enforces read access on getAudits and returns audits', async () => {
      mockRepo.findById.mockResolvedValue({ id: 'tpl-1', name: 'Accessible' });
      (templateAuditService.getTemplateAudits as jest.Mock).mockResolvedValue([{ id: 'a1' }]);

      const req = { params: { id: 'tpl-1' }, user: { id: 'user-1', role: 'user' } } as any;
      const res = createRes();

      await controller.getAudits(req, res, jest.fn());

      expect(mockRepo.findById).toHaveBeenCalledWith('tpl-1', false, 'company-1', 'user-1');
      expect(res.json).toHaveBeenCalledWith({ audits: [{ id: 'a1' }] });
    });

    it('returns 404 on triggerAudit when template is inaccessible', async () => {
      mockRepo.findById.mockResolvedValue(null);

      const req = { params: { id: 'tpl-secret' }, user: { id: 'user-1', role: 'user' } } as any;
      const res = createRes();

      await controller.triggerAudit(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(404);
      expect(templateAuditService.triggerManualAudit).not.toHaveBeenCalled();
    });
  });
});
