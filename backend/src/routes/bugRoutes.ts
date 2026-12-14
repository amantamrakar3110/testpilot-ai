import { Router } from 'express';
import { addBugComment, createBug, getBug, listBugs, updateBug } from '../controllers/bugController';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { addBugCommentSchema, createBugSchema, updateBugSchema } from '../validators/bugValidator';

const router = Router();
router.use(authenticate);

router.get('/', listBugs);
router.post('/', validateBody(createBugSchema), createBug);
router.get('/:id', getBug);
router.patch('/:id', validateBody(updateBugSchema), updateBug);
router.post('/:id/comments', validateBody(addBugCommentSchema), addBugComment);

export default router;
