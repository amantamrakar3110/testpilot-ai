import { Router } from 'express';
import {
  addApiEndpoint,
  createProject,
  deleteProject,
  getProject,
  listProjects,
  removeApiEndpoint,
  updateProject
} from '../controllers/projectController';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { apiEndpointSchema, createProjectSchema, updateProjectSchema } from '../validators/projectValidator';

const router = Router();
router.use(authenticate);

router.get('/', listProjects);
router.post('/', validateBody(createProjectSchema), createProject);
router.get('/:id', getProject);
router.patch('/:id', validateBody(updateProjectSchema), updateProject);
router.delete('/:id', deleteProject);
router.post('/:id/api-endpoints', validateBody(apiEndpointSchema), addApiEndpoint);
router.delete('/:id/api-endpoints/:endpointId', removeApiEndpoint);

export default router;
