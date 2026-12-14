import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  analyzeUploadedDocument,
  attachLiveWebSockets,
  createGenieSession,
  generateLyriaMusic,
  generateOmniVideo,
  runDecisionEvaluation,
  runSemanticMatch,
  runStudioChat,
  transcribeAudioFile,
} from './src/server/aiStudio.ts';
import { createDatabase } from './src/server/db.ts';
import {
  cancelBooking,
  completeTask,
  createOfferFromDesk,
  createOfficeFromTemplate,
  DomainError,
  getAvailability,
  getCursor,
  getDemoClock,
  getDeskPayload,
  getPublicFormByToken,
  getSessionInfo,
  requireActor,
  requireOfficeMembership,
  resetAllDemo,
  respondToOffer,
  saveDeskState,
  searchOfficeRecords,
  setDemoClock,
  spawnCompetingOffer,
  submitPublicForm,
  toggleMemberAccess,
  toggleRuleStatus,
  updateCleanOnboardingStep,
} from './src/server/domain.ts';
import { buildProposalPlan } from './src/server/intelligence.ts';

const PORT = Number(process.env.PORT || 3000);
const db = createDatabase();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const reqId = req.header('x-request-id') || `req-${crypto.randomUUID().slice(0, 8)}`;
    res.locals.requestId = reqId;
    res.setHeader('x-request-id', reqId);
    next();
  });

  function sendOk<T>(res: Response, data: T, status = 200) {
    return res.status(status).json({
      data,
      requestId: res.locals.requestId,
    });
  }

  function actorHeader(req: Request): string | undefined {
    return req.header('x-demo-user-id') || undefined;
  }

  function wrap(fn: (req: Request, res: Response) => Promise<unknown> | unknown) {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        await fn(req, res);
      } catch (err) {
        next(err);
      }
    };
  }

  // === API v1 Routes ===
  app.get('/api/health', (_req, res) => {
    sendOk(res, { ok: true, demoClockIso: getDemoClock(db) });
  });

  app.get(
    '/api/v1/session',
    wrap((req, res) => {
      const data = getSessionInfo(db, actorHeader(req));
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/demo/reset',
    wrap((_req, res) => {
      const data = resetAllDemo(db);
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/demo/clock',
    wrap((req, res) => {
      const iso = typeof req.body?.iso === 'string' ? req.body.iso : '2030-01-09T09:00:00+06:00';
      const updated = setDemoClock(db, iso);
      sendOk(res, { demoClockIso: updated });
    })
  );

  app.post(
    '/api/v1/agencies/:agencyId/offices',
    wrap((req, res) => {
      const result = createOfficeFromTemplate(db, String(req.params.agencyId), actorHeader(req), req.body || {});
      sendOk(res, result, 201);
    })
  );

  app.get(
    '/api/v1/offices/:officeKey/desk',
    wrap((req, res) => {
      const data = getDeskPayload(db, String(req.params.officeKey), actorHeader(req));
      sendOk(res, data);
    })
  );

  app.put(
    '/api/v1/offices/:officeKey/desk-state',
    wrap((req, res) => {
      const data = saveDeskState(db, String(req.params.officeKey), actorHeader(req), req.body || {});
      sendOk(res, data);
    })
  );

  app.get(
    '/api/v1/offices/:officeKey/availability',
    wrap((req, res) => {
      const actor = requireActor(db, actorHeader(req));
      const { office } = requireOfficeMembership(db, actor.id, String(req.params.officeKey));
      const day = typeof req.query.day === 'string' ? req.query.day : '2030-01-10';
      const duration = Number(req.query.duration || 30);
      const slots = getAvailability(db, office.id, day, duration);
      sendOk(res, { officeId: office.id, timezone: office.timezone, day, slots });
    })
  );

  app.get(
    '/api/v1/offices/:officeKey/search',
    wrap((req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const data = searchOfficeRecords(db, String(req.params.officeKey), q, actorHeader(req));
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/proposals',
    wrap(async (req, res) => {
      const plan = await buildProposalPlan(db, String(req.params.officeKey), actorHeader(req), {
        instruction: String(req.body?.instruction || ''),
        threadId: req.body?.threadId ? String(req.body.threadId) : null,
        locale: req.body?.locale === 'bn' ? 'bn' : req.body?.locale === 'en' ? 'en' : undefined,
      });
      sendOk(res, plan);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/offers',
    wrap((req, res) => {
      const idempotencyKey = req.header('idempotency-key') || String(req.body?.idempotencyKey || '');
      const result = createOfferFromDesk(db, String(req.params.officeKey), actorHeader(req), idempotencyKey, req.body || {});
      sendOk(res, result, 201);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/simulator/competing-offer',
    wrap((req, res) => {
      const result = spawnCompetingOffer(
        db,
        String(req.params.officeKey),
        actorHeader(req),
        req.body?.startsAt ? String(req.body.startsAt) : undefined
      );
      sendOk(res, result, 201);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/simulator/offers/:offerId/respond',
    wrap((req, res) => {
      const actor = requireActor(db, actorHeader(req));
      requireOfficeMembership(db, actor.id, String(req.params.officeKey), { writeRequired: true });
      const idempotencyKey = req.header('idempotency-key') || String(req.body?.idempotencyKey || '');
      const result = respondToOffer(db, {
        offerId: String(req.params.offerId),
        officeKey: String(req.params.officeKey),
        choice: req.body?.choice,
        expectedVersion: req.body?.expectedVersion !== undefined ? Number(req.body.expectedVersion) : undefined,
        idempotencyKey,
        suggestedText: req.body?.suggestedText,
      });
      sendOk(res, result);
    })
  );

  app.get(
    '/api/v1/public/offers/:token',
    wrap((req, res) => {
      const row = db
        .prepare(
          `SELECT o.id, o.starts_at, o.ends_at, o.timezone, o.reply_body, o.status, o.expires_at, o.version,
                  off.name as office_name, off.brand_color, off.monogram, c.name as contact_name
           FROM offers o
           JOIN offices off ON off.id = o.office_id
           JOIN contacts c ON c.id = o.contact_id
           WHERE o.response_token = ?`
        )
        .get(String(req.params.token)) as Record<string, unknown> | undefined;
      if (!row) throw new DomainError(404, 'OFFER_NOT_FOUND', 'Offer response link not found.');
      sendOk(res, {
        id: String(row.id),
        startsAt: String(row.starts_at),
        endsAt: String(row.ends_at),
        timezone: String(row.timezone),
        replyBody: String(row.reply_body),
        status: String(row.status),
        expiresAt: String(row.expires_at),
        version: Number(row.version),
        officeName: String(row.office_name),
        brandColor: String(row.brand_color),
        monogram: String(row.monogram),
        contactName: String(row.contact_name),
      });
    })
  );

  app.post(
    '/api/v1/public/offers/:token/respond',
    wrap((req, res) => {
      const idempotencyKey = req.header('idempotency-key') || String(req.body?.idempotencyKey || '');
      const result = respondToOffer(db, {
        token: String(req.params.token),
        choice: req.body?.choice,
        expectedVersion: req.body?.expectedVersion !== undefined ? Number(req.body.expectedVersion) : undefined,
        idempotencyKey,
        suggestedText: req.body?.suggestedText,
      });
      sendOk(res, result);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/bookings/:bookingId/cancel',
    wrap((req, res) => {
      const result = cancelBooking(
        db,
        String(req.params.officeKey),
        String(req.params.bookingId),
        actorHeader(req),
        String(req.body?.reason || '')
      );
      sendOk(res, result);
    })
  );

  app.patch(
    '/api/v1/offices/:officeKey/members/:userId',
    wrap((req, res) => {
      const result = toggleMemberAccess(
        db,
        String(req.params.officeKey),
        String(req.params.userId),
        Boolean(req.body?.active),
        actorHeader(req)
      );
      sendOk(res, result);
    })
  );

  app.patch(
    '/api/v1/offices/:officeKey/tasks/:taskId',
    wrap((req, res) => {
      const status = req.body?.status === 'completed' ? 'completed' : 'open';
      const result = completeTask(db, String(req.params.officeKey), String(req.params.taskId), status, actorHeader(req));
      sendOk(res, result);
    })
  );

  app.patch(
    '/api/v1/offices/:officeKey/rules/:ruleId',
    wrap((req, res) => {
      const status = req.body?.status === 'paused' ? 'paused' : 'active';
      const result = toggleRuleStatus(db, String(req.params.officeKey), String(req.params.ruleId), status, actorHeader(req));
      sendOk(res, result);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/onboarding/:step',
    wrap((req, res) => {
      const step = String(req.params.step);
      if (step !== 'inbox' && step !== 'form' && step !== 'sample') {
        throw new DomainError(422, 'INVALID_STEP', 'Unknown onboarding step.');
      }
      const result = updateCleanOnboardingStep(db, String(req.params.officeKey), actorHeader(req), step);
      sendOk(res, result);
    })
  );

  app.get(
    '/api/v1/public/forms/:token',
    wrap((req, res) => {
      const data = getPublicFormByToken(db, String(req.params.token));
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/public/forms/:token/submissions',
    wrap((req, res) => {
      const idempotencyKey = req.header('idempotency-key') || String(req.body?.idempotencyKey || '');
      const result = submitPublicForm(db, String(req.params.token), idempotencyKey, req.body || {});
      sendOk(res, result, 201);
    })
  );

  app.get(
    '/api/v1/offices/:officeKey/changes',
    wrap((req, res) => {
      const actor = requireActor(db, actorHeader(req));
      requireOfficeMembership(db, actor.id, String(req.params.officeKey));
      sendOk(res, { cursor: getCursor(db) });
    })
  );

  // === AI Studio & Multimodal Intelligence Routes ===
  app.post(
    '/api/v1/offices/:officeKey/ai/decisions',
    wrap(async (req, res) => {
      const data = await runDecisionEvaluation(db, String(req.params.officeKey), actorHeader(req), req.body || {});
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/ai/genie/session',
    wrap(async (req, res) => {
      const data = await createGenieSession(db, String(req.params.officeKey), actorHeader(req));
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/ai/analyze-doc',
    wrap(async (req, res) => {
      const data = await analyzeUploadedDocument(db, String(req.params.officeKey), actorHeader(req), req.body || {});
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/ai/embed-search',
    wrap(async (req, res) => {
      const data = await runSemanticMatch(db, String(req.params.officeKey), actorHeader(req), req.body || {});
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/ai/chat',
    wrap(async (req, res) => {
      const data = await runStudioChat(db, String(req.params.officeKey), actorHeader(req), req.body || {});
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/ai/music',
    wrap(async (req, res) => {
      const data = await generateLyriaMusic(db, String(req.params.officeKey), actorHeader(req), req.body || {});
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/ai/video',
    wrap(async (req, res) => {
      const data = await generateOmniVideo(db, String(req.params.officeKey), actorHeader(req), req.body || {});
      sendOk(res, data);
    })
  );

  app.post(
    '/api/v1/offices/:officeKey/ai/transcribe',
    wrap(async (req, res) => {
      const data = await transcribeAudioFile(db, String(req.params.officeKey), actorHeader(req), req.body || {});
      sendOk(res, data);
    })
  );

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const requestId = res.locals.requestId || 'unknown';
    if (err instanceof DomainError) {
      return res.status(err.status).json({
        code: err.code,
        safeMessage: err.message,
        requestId,
        fieldErrors: err.fieldErrors,
        retryable: err.retryable,
        freshAvailability: err.freshAvailability,
      });
    }
    console.error('[server error]', err);
    return res.status(500).json({
      code: 'INTERNAL_ERROR',
      safeMessage: 'An unexpected server error occurred.',
      requestId,
      retryable: true,
    });
  });

  // Vite dev middleware or static dist
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);
  attachLiveWebSockets(server);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Keep IT Simple listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
