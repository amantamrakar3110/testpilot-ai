import { Router } from 'express';
import {
  bulkApproveTestCases,
  createTestCase,
  deleteTestCase,
  exportTestCasesCsv,
  listTestCases,
  promoteApiEndpointToTestCase,
  resolveSelfHealingProposal,
  updateTestCase,
  updateTestCaseApproval
} from '../controllers/testCaseController';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { approvalSchema, createTestCaseSchema, updateTestCaseSchema } from '../validators/testCaseValidator';

const router = Router();
router.use(authenticate);

router.get('/projects/:projectId/test-cases', listTestCases);
router.post('/projects/:projectId/test-cases', validateBody(createTestCaseSchema), createTestCase);
router.post('/projects/:projectId/test-cases/bulk-approve', bulkApproveTestCases);
router.post('/projects/:projectId/api-endpoints/:endpointId/promote', promoteApiEndpointToTestCase);
router.get('/projects/:projectId/test-cases/export/csv', exportTestCasesCsv);

router.patch('/test-cases/:id', validateBody(updateTestCaseSchema), updateTestCase);
router.patch('/test-cases/:id/approval', validateBody(approvalSchema), updateTestCaseApproval);
router.post('/test-cases/:id/self-heal', resolveSelfHealingProposal);
router.delete('/test-cases/:id', deleteTestCase);

export default router;
