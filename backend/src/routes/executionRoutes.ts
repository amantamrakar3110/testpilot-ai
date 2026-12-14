import { Router } from 'express';
import {
  executeDirectApiEndpointTest,
  getScreenshotFile,
  getTestRunDetails,
  listTestRuns,
  startTestRun,
  stopTestRun
} from '../controllers/executionController';
import { authenticate } from '../middleware/auth';
import { executionLimiter } from '../middleware/rateLimiter';
import { validateBody } from '../middleware/validate';
import { runTestsSchema } from '../validators/testCaseValidator';

const router = Router();
router.use(authenticate);

router.get('/runs', listTestRuns);
router.get('/projects/:projectId/runs', listTestRuns);
router.post('/projects/:projectId/runs', executionLimiter, validateBody(runTestsSchema), startTestRun);
router.get('/runs/:runId', getTestRunDetails);
router.post('/runs/:runId/stop', stopTestRun);

router.post('/projects/:projectId/api-endpoints/:endpointId/run', executionLimiter, executeDirectApiEndpointTest);
router.get('/screenshots/:filename', getScreenshotFile);

export default router;
