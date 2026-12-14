import { Router } from 'express';
import {
  cancelExecution,
  getAgentExecution,
  listAgentExecutions,
  listTestPlans,
  triggerFullDiscovery,
  triggerTestGeneration,
  triggerTestPlanning,
  triggerWebsiteAnalysis,
  updateTestPlanStatus
} from '../controllers/orchestratorController';
import { authenticate } from '../middleware/auth';
import { executionLimiter } from '../middleware/rateLimiter';

const router = Router();
router.use(authenticate);

router.get('/executions', listAgentExecutions);
router.get('/executions/:executionId', getAgentExecution);
router.post('/executions/:executionId/cancel', cancelExecution);

router.get('/projects/:projectId/executions', listAgentExecutions);
router.get('/projects/:projectId/test-plans', listTestPlans);
router.patch('/test-plans/:id/approval', updateTestPlanStatus);
router.post('/projects/:projectId/analyze', executionLimiter, triggerWebsiteAnalysis);
router.post('/projects/:projectId/discover', executionLimiter, triggerFullDiscovery);
router.post('/projects/:projectId/plan', executionLimiter, triggerTestPlanning);
router.post('/projects/:projectId/generate-cases', executionLimiter, triggerTestGeneration);

export default router;
