import { Router } from 'express';
import {
  analyzePrImpact,
  connectGithub,
  disconnectGithub,
  getGithubStatus,
  getPullRequests,
  getRepositories,
  selectProjectRepository
} from '../controllers/githubController';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  analyzePrImpactSchema,
  connectGithubSchema,
  selectGithubRepoSchema
} from '../validators/integrationValidator';

const router = Router();
router.use(authenticate);

router.get('/status', getGithubStatus);
router.post('/connect', validateBody(connectGithubSchema), connectGithub);
router.delete('/disconnect', disconnectGithub);
router.get('/repos', getRepositories);
router.post('/select-repo', validateBody(selectGithubRepoSchema), selectProjectRepository);
router.get('/repos/:owner/:repo/pulls', getPullRequests);
router.post('/analyze-pr', validateBody(analyzePrImpactSchema), analyzePrImpact);

export default router;
