import express from 'express';
import { TemplateController } from './TemplateController';
import { authenticateToken, requirePermission, requireRole } from '../../middleware/auth';
import { validate, validateParams, validateQuery } from '../../middleware/validation';
import {
  createTemplateV1,
  updateTemplateV1,
  cloneTemplate,
  templateListQueryV1,
  uuidParam,
  templateIdParam,
  trashQuery,
} from '../documentTemplates/validation';
import { RouteConfig } from '../../routes/registry';

const router = express.Router();
const controller = new TemplateController();

// Static & prefixed routes MUST be registered before /:id so validateParams(uuidParam) does not intercept them
router.get('/trash', authenticateToken, requirePermission('templates.view'), validateQuery(trashQuery), controller.getTrash);
router.get('/analytics/dashboard', authenticateToken, controller.getDashboard);
router.get('/statistics', authenticateToken, controller.getStats);
router.get('/statistics/:templateId', authenticateToken, validateParams(templateIdParam), controller.getStatsById);

// Admin Analytics Rebuild
router.post('/analytics/refresh', authenticateToken, requireRole(['admin', 'super_admin']), controller.refreshAnalytics);
router.post('/analytics/rebuild-entity-profiles', authenticateToken, requireRole(['admin', 'super_admin']), controller.rebuildEntityProfiles);
router.post('/analytics/rebuild-template/:templateId', authenticateToken, requireRole(['admin', 'super_admin']), validateParams(templateIdParam), controller.rebuildTemplateAnalytics);
router.post('/analytics/rebuild-document-purposes/:projectId', authenticateToken, requireRole(['admin', 'super_admin']), controller.rebuildDocumentPurposes);
router.post('/analytics/rebuild-all', authenticateToken, requireRole(['admin', 'super_admin']), controller.rebuildAll);
router.get('/analytics/diagnostic/:templateId', authenticateToken, requireRole(['admin', 'super_admin']), validateParams(templateIdParam), controller.getDiagnostic);

// Template CRUD
router.get('/', authenticateToken, validateQuery(templateListQueryV1), controller.getAll);
router.get('/:id', authenticateToken, validateParams(uuidParam), controller.getById);
router.post('/', authenticateToken, requirePermission('templates.create'), validate(createTemplateV1), controller.create);
router.put('/:id', authenticateToken, requirePermission('templates.update'), validateParams(uuidParam), validate(updateTemplateV1), controller.update);
router.post('/:id/restore', authenticateToken, requirePermission('templates.update'), validateParams(uuidParam), controller.restore);
router.delete('/:id', authenticateToken, requirePermission('templates.delete'), validateParams(uuidParam), controller.softDelete);
router.delete('/:id/hard', authenticateToken, requirePermission('templates.delete'), validateParams(uuidParam), controller.hardDelete);

// Template Lifecycle & Actions
router.post('/:id/promote-to-company', authenticateToken, requireRole(['admin', 'super_admin']), validateParams(uuidParam), controller.promoteToCompany);
router.post('/:id/promote-to-standard', authenticateToken, requireRole(['super_admin']), validateParams(uuidParam), controller.promoteToStandard);
router.post('/:id/clone', authenticateToken, requirePermission('templates.create'), validateParams(uuidParam), validate(cloneTemplate), controller.clone);
router.post('/:id/use', authenticateToken, validateParams(uuidParam), controller.use);
router.post('/:id/promote', authenticateToken, requirePermission('templates.update'), validateParams(uuidParam), controller.promoteStatus);
router.post('/:id/archive', authenticateToken, requirePermission('templates.update'), validateParams(uuidParam), controller.archive);
router.post('/:id/compliance/approve', authenticateToken, requirePermission('templates.update'), validateParams(uuidParam), controller.approveCompliance);

// Audits (Pillar 6 DRACO Template Auditing)
router.get('/:id/audits', authenticateToken, validateParams(uuidParam), controller.getAudits);
router.post('/:id/audit', authenticateToken, validateParams(uuidParam), controller.triggerAudit);

// Analytics & Stats per template
router.get('/:id/versions', authenticateToken, validateParams(uuidParam), controller.getVersions);
router.get('/:id/metrics', authenticateToken, validateParams(uuidParam), controller.getMetrics);
router.get('/:id/performance', authenticateToken, validateParams(uuidParam), controller.getPerformance);
router.get('/:id/trends', authenticateToken, validateParams(uuidParam), controller.getTrends);
router.get('/:id/maintenance', authenticateToken, validateParams(uuidParam), controller.getMaintenanceLog);

const routes: RouteConfig[] = [
  {
    path: '/templates',
    router: router,
    version: '1',
    category: 'Templates'
  }
];

export default routes;
