import { Router } from 'express';
import { z } from 'zod';
import { getClientIp } from '../lib/security.ts';
import { SHEET_STATUSES } from '../lib/sheetRules.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { sheetService } from '../services/sheetService.ts';

export const sheetsRouter = Router();

// Strictly Super Admin ONLY in Phase 2A Sheet Control Center.
// Unauthorized attempts are automatically logged by requireRole.
sheetsRouter.use(requireAuth, requireRole('super_admin'));

const transitionSchema = z.object({
  status: z.enum(SHEET_STATUSES),
  note: z.string().trim().max(500).optional().default(''),
});

const archiveSchema = z.object({
  reason: z.string().trim().max(500).optional().default(''),
});

sheetsRouter.get('/overview', async (_req, res) => {
  try {
    const overview = await sheetService.getOverview();
    res.json(overview);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

sheetsRouter.get('/', async (req, res) => {
  try {
    const result = await sheetService.listSheets({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      createdBy: typeof req.query.createdBy === 'string' ? req.query.createdBy : undefined,
      role: typeof req.query.role === 'string' ? req.query.role : undefined,
      template: typeof req.query.template === 'string' ? req.query.template : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      createdFrom: typeof req.query.createdFrom === 'string' ? req.query.createdFrom : undefined,
      createdTo: typeof req.query.createdTo === 'string' ? req.query.createdTo : undefined,
      updatedFrom: typeof req.query.updatedFrom === 'string' ? req.query.updatedFrom : undefined,
      updatedTo: typeof req.query.updatedTo === 'string' ? req.query.updatedTo : undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 20,
      sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : undefined,
      sortDir: req.query.sortDir === 'asc' ? 'asc' : 'desc',
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

sheetsRouter.get('/:id', async (req, res) => {
  try {
    const sheet = await sheetService.getSheetDetail(req.params.id);
    if (!sheet) return res.status(404).json({ error: 'Sheet not found.' });
    res.json({ sheet });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

sheetsRouter.get('/:id/download', async (req: AuthenticatedRequest, res) => {
  try {
    const { filename, csv } = await sheetService.buildDownloadCsv(
      req.params.id,
      req.authUser!,
      getClientIp(req),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(csv);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

sheetsRouter.post('/:id/status', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = transitionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status payload.' });
    }
    const sheet = await sheetService.transitionStatus(
      req.params.id,
      parsed.data.status,
      parsed.data.note,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ sheet });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

sheetsRouter.post('/:id/archive', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = archiveSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid archive payload.' });
    }
    const sheet = await sheetService.archiveSheet(
      req.params.id,
      parsed.data.reason,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ sheet });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});
