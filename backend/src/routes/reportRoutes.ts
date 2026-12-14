import { Router } from 'express';
import { downloadRunReportPdf, getDashboardSummary, getRunReport } from '../controllers/reportController';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/dashboard', getDashboardSummary);
router.get('/reports/runs/:runId', getRunReport);
router.get('/reports/runs/:runId/pdf', downloadRunReportPdf);

export default router;
