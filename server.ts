import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  requireAdmin,
  requireAuth,
  requireManager,
  requireSpecialist,
  requireStation,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { signSessionToken } from './src/lib/authCrypto.ts';
import { buildInvitationMailtoUrl, sendStationInvitationEmail } from './src/services/mailer.ts';
import {
  DomainError,
  acceptStationInvitation,
  adminDeleteUser,
  adminListAllStations,
  adminListAllUsers,
  adminUpdateUser,
  authenticatePasswordUser,
  createMaintenanceLog,
  createModelFromCategoryDefaults,
  createStationForUnassignedUser,
  deleteModelById,
  deleteStationEquipment,
  disconnectStationMember,
  ensureAppSeeded,
  getAllCategories,
  getAllModels,
  getInvitationPreview,
  getPendingInvitationsForEmail,
  getStationInventory,
  getStationInvitations,
  getStationLogs,
  getStationMembers,
  importGlobalCatalogCategories,
  inviteOrConnectUserToStation,
  performStationBulkCheck,
  recordIndividualEquipmentCheck,
  registerPasswordUser,
  renameStationEquipment,
  revokeStationInvitation,
  toClientUser,
  toStationSettings,
  updateStationMemberRole,
  updateUserAndStationSettings,
  upsertCategory,
  upsertModel,
  upsertStationEquipment,
} from './src/db/repository.ts';
import type {
  CheckOutcome,
  Equipment,
  EquipmentCategory,
  GlobalEquipmentModel,
  MaintenanceLog,
  StationAssignableRole,
  StationSettings,
  UserRole,
} from './src/types.ts';
import { isValidEquipmentId } from './src/utils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_CHECK_OUTCOMES: CheckOutcome[] = ['Good', 'Needs Repair', 'Out of Service'];

function handleApiError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof DomainError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  console.error(fallbackMessage, error);
  res.status(500).json({ error: fallbackMessage });
}

function getAppOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' && forwardedProto.split(',')[0].trim()
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'https';
  const host = req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // --- Public Authentication & Invitation Preview ---

  app.post('/api/auth/register', async (req, res) => {
    try {
      await ensureAppSeeded();
      const body = req.body as {
        name?: string;
        email?: string;
        password?: string;
        inviteToken?: string;
      };
      const dbUser = await registerPasswordUser({
        name: typeof body?.name === 'string' ? body.name : '',
        email: typeof body?.email === 'string' ? body.email : '',
        password: typeof body?.password === 'string' ? body.password : '',
        inviteToken: typeof body?.inviteToken === 'string' ? body.inviteToken : undefined,
      });

      const token = signSessionToken({ uid: dbUser.uid, email: dbUser.email });
      res.status(201).json({
        token,
        user: toClientUser(dbUser),
        stationSettings: toStationSettings(dbUser),
      });
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se vytvořit uživatelský účet.');
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      await ensureAppSeeded();
      const body = req.body as { email?: string; password?: string };
      const dbUser = await authenticatePasswordUser({
        email: typeof body?.email === 'string' ? body.email : '',
        password: typeof body?.password === 'string' ? body.password : '',
      });

      const token = signSessionToken({ uid: dbUser.uid, email: dbUser.email });
      res.json({
        token,
        user: toClientUser(dbUser),
        stationSettings: toStationSettings(dbUser),
      });
    } catch (error) {
      handleApiError(res, error, 'Přihlášení se nezdařilo.');
    }
  });

  app.get('/api/invitations/preview', async (req, res) => {
    try {
      const token = typeof req.query.token === 'string' ? req.query.token : '';
      const preview = await getInvitationPreview(token);
      res.json(preview);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se ověřit pozvánku.');
    }
  });

  // --- Authenticated Bootstrap & Session Profile ---

  app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
    const dbUser = req.dbUser!;
    res.json({
      user: toClientUser(dbUser),
      stationSettings: toStationSettings(dbUser),
    });
  });

  app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = req.dbUser!;
      const [categories, models, inventory, logs, pendingInvitationsForUser] = await Promise.all([
        getAllCategories(),
        getAllModels(),
        dbUser.stationId
          ? getStationInventory(dbUser.stationId, dbUser.warningDaysBeforeDue)
          : Promise.resolve([]),
        dbUser.stationId ? getStationLogs(dbUser.stationId) : Promise.resolve([]),
        getPendingInvitationsForEmail(dbUser.email),
      ]);
      res.json({
        user: toClientUser(dbUser),
        stationSettings: toStationSettings(dbUser),
        categories,
        models,
        inventory,
        logs,
        pendingInvitationsForUser,
      });
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst data aplikace.');
    }
  });

  app.post('/api/account/create-station', requireAuth, async (req: AuthRequest, res) => {
    try {
      const updated = await createStationForUnassignedUser(req.dbUser!.uid);
      res.status(201).json({
        user: toClientUser(updated),
        stationSettings: toStationSettings(updated),
      });
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se založit novou hasičskou stanici.');
    }
  });

  app.post('/api/invitations/accept', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as { token?: string };
      if (!body?.token?.trim()) {
        res.status(400).json({ error: 'Chybí token pozvánky.' });
        return;
      }
      const updated = await acceptStationInvitation(req.dbUser!, body.token);
      res.json({
        user: toClientUser(updated),
        stationSettings: toStationSettings(updated),
      });
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se přijmout pozvánku.');
    }
  });

  app.put('/api/settings', requireAuth, requireManager, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        userName?: string;
        userEmail?: string;
        stationSettings?: StationSettings;
      };
      if (
        !body?.stationSettings ||
        typeof body.stationSettings.stationName !== 'string' ||
        !body.stationSettings.stationName.trim()
      ) {
        res.status(400).json({ error: 'Zadejte platný název stanice.' });
        return;
      }

      const result = await updateUserAndStationSettings(req.dbUser!, {
        userName: typeof body.userName === 'string' ? body.userName : req.dbUser!.name,
        userEmail: typeof body.userEmail === 'string' ? body.userEmail : req.dbUser!.email,
        stationSettings: body.stationSettings,
      });
      res.json(result);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se uložit nastavení stanice.');
    }
  });

  // --- Firestation Team & Invitations (Manager / Admin) ---

  app.get('/api/station/team', requireAuth, requireManager, async (req: AuthRequest, res) => {
    try {
      const stationId = req.dbUser!.stationId!;
      const [members, invitations] = await Promise.all([
        getStationMembers(stationId),
        getStationInvitations(stationId),
      ]);
      const origin = getAppOrigin(req);
      res.json({
        members,
        invitations: invitations.map((inv) => {
          const inviteUrl = `${origin}/?invite=${encodeURIComponent(inv.token)}`;
          return {
            ...inv,
            inviteUrl,
            mailtoUrl: buildInvitationMailtoUrl({
              toEmail: inv.email,
              stationName: req.dbUser!.stationName || 'Hasičská stanice',
              inviterName: inv.invitedByName || req.dbUser!.name,
              role: inv.role,
              inviteUrl,
            }),
          };
        }),
      });
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst tým stanice.');
    }
  });

  app.post(
    '/api/station/members/invite',
    requireAuth,
    requireManager,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as { email?: string; role?: StationAssignableRole };
        const role: StationAssignableRole =
          body?.role === 'manager' || body?.role === 'specialist' || body?.role === 'user'
            ? body.role
            : 'user';

        const result = await inviteOrConnectUserToStation(req.dbUser!, {
          email: typeof body?.email === 'string' ? body.email : '',
          role,
        });

        if (result.mode === 'connected') {
          res.status(200).json({
            mode: 'connected',
            member: result.member,
          });
          return;
        }

        const origin = getAppOrigin(req);
        const inviteUrl = `${origin}/?invite=${encodeURIComponent(result.invitation.token)}`;
        const mailParams = {
          toEmail: result.invitation.email,
          stationName: req.dbUser!.stationName || 'Hasičská stanice',
          inviterName: req.dbUser!.name,
          role: result.invitation.role,
          inviteUrl,
        };
        const mailtoUrl = buildInvitationMailtoUrl(mailParams);
        const emailResult = await sendStationInvitationEmail(mailParams);

        res.status(201).json({
          mode: 'invited',
          invitation: result.invitation,
          inviteUrl,
          mailtoUrl,
          emailSent: emailResult.sent,
          emailNotice: emailResult.reason,
          existingUserInOtherStation: result.existingUserInOtherStation,
        });
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se pozvat uživatele do stanice.');
      }
    }
  );

  app.put(
    '/api/station/members/:uid/role',
    requireAuth,
    requireManager,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as { role?: StationAssignableRole };
        if (
          body?.role !== 'manager' &&
          body?.role !== 'specialist' &&
          body?.role !== 'user'
        ) {
          res.status(400).json({ error: 'Vyberte platnou roli (Správce, Technik, Uživatel).' });
          return;
        }
        const updated = await updateStationMemberRole(req.dbUser!, req.params.uid, body.role);
        res.json(updated);
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se upravit roli uživatele.');
      }
    }
  );

  app.delete(
    '/api/station/members/:uid',
    requireAuth,
    requireManager,
    async (req: AuthRequest, res) => {
      try {
        await disconnectStationMember(req.dbUser!, req.params.uid);
        res.status(204).end();
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se odpojit uživatele ze stanice.');
      }
    }
  );

  app.delete(
    '/api/station/invitations/:id',
    requireAuth,
    requireManager,
    async (req: AuthRequest, res) => {
      try {
        await revokeStationInvitation(req.dbUser!.stationId!, req.params.id);
        res.status(204).end();
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se zrušit pozvánku.');
      }
    }
  );

  // --- Global Admin User & Station Management ---

  app.get('/api/admin/users', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const [allUsers, allStations] = await Promise.all([
        adminListAllUsers(),
        adminListAllStations(),
      ]);
      res.json({ users: allUsers, stations: allStations });
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst seznam uživatelů.');
    }
  });

  app.put('/api/admin/users/:uid', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        name?: string;
        role?: UserRole;
        stationId?: string | null;
      };
      const updated = await adminUpdateUser(req.dbUser!.uid, req.params.uid, {
        name: typeof body?.name === 'string' ? body.name : undefined,
        role: body?.role,
        stationId: body?.stationId,
      });
      res.json(updated);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se upravit uživatele.');
    }
  });

  app.delete('/api/admin/users/:uid', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      await adminDeleteUser(req.dbUser!.uid, req.params.uid);
      res.status(204).end();
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se odstranit uživatele.');
    }
  });

  // --- Global Equipment Categories (Read-only for everyone, Write for Admin only) ---

  app.get('/api/categories', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const categories = await getAllCategories();
      res.json(categories);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst kategorie.');
    }
  });

  app.put('/api/categories/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const category = req.body as EquipmentCategory;
      if (!category || typeof category.name !== 'string' || !category.name.trim()) {
        res.status(400).json({ error: 'Název kategorie je povinný.' });
        return;
      }
      const saved = await upsertCategory({ ...category, id: req.params.id });
      res.json(saved);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se uložit kategorii.');
    }
  });

  // --- Global Equipment Models (Read-only for everyone, Write for Admin only) ---

  app.get('/api/models', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const models = await getAllModels();
      res.json(models);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst globální modely.');
    }
  });

  app.post(
    '/api/models/from-category',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as {
          categoryId?: string;
          name?: string;
          manufacturer?: string;
          checkIntervalDays?: number;
        };
        if (!body?.categoryId || !body?.name?.trim()) {
          res.status(400).json({ error: 'Kategorie a název modelu jsou povinné.' });
          return;
        }
        const created = await createModelFromCategoryDefaults({
          categoryId: body.categoryId,
          name: body.name,
          manufacturer: body.manufacturer,
          checkIntervalDays: body.checkIntervalDays,
          createdByAdmin: true,
        });
        res.status(201).json(created);
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se vytvořit globální model.');
      }
    }
  );

  app.put('/api/models/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        model?: GlobalEquipmentModel;
        syncIntervalToExistingUnits?: boolean;
      };
      const model = body?.model;
      if (!model || typeof model.name !== 'string' || !model.name.trim() || !model.categoryId) {
        res.status(400).json({ error: 'Neplatná data modelu.' });
        return;
      }
      const saved = await upsertModel(
        { ...model, id: req.params.id },
        Boolean(body.syncIntervalToExistingUnits),
        req.dbUser!.stationId,
        req.dbUser!.warningDaysBeforeDue
      );
      res.json(saved);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se uložit model.');
    }
  });

  app.delete('/api/models/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      await deleteModelById(req.params.id);
      res.status(204).end();
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se odstranit model.');
    }
  });

  app.post(
    '/api/catalog/import-csv',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as { categories?: EquipmentCategory[] };
        if (!Array.isArray(body?.categories) || body.categories.length === 0) {
          res.status(400).json({ error: 'Ze souboru CSV nebyly načteny žádné kategorie.' });
          return;
        }
        const summary = await importGlobalCatalogCategories(body.categories);
        res.json(summary);
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se aktualizovat globální katalog.');
      }
    }
  );

  // --- Station Inventory (Read: all station roles; Edit/Delete: Specialist, Manager, Admin) ---

  app.get('/api/inventory', requireAuth, requireStation, async (req: AuthRequest, res) => {
    try {
      const dbUser = req.dbUser!;
      const items = await getStationInventory(dbUser.stationId!, dbUser.warningDaysBeforeDue);
      res.json(items);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst inventář.');
    }
  });

  app.put('/api/inventory/:id', requireAuth, requireSpecialist, async (req: AuthRequest, res) => {
    try {
      const item = req.body as Equipment;
      const targetId = req.params.id.trim().toUpperCase();
      if (!isValidEquipmentId(targetId)) {
        res.status(400).json({ error: 'ID vybavení musí mít přesně 6 znaků (A-Z, 0-9).' });
        return;
      }
      if (!item || !item.name?.trim() || !item.categoryId || !item.modelId) {
        res.status(400).json({ error: 'Chybí povinné údaje vybavení.' });
        return;
      }
      const dbUser = req.dbUser!;
      const saved = await upsertStationEquipment(
        dbUser.stationId!,
        dbUser.warningDaysBeforeDue,
        { ...item, id: targetId }
      );
      res.json(saved);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se uložit vybavení.');
    }
  });

  app.put(
    '/api/inventory/:oldId/rename',
    requireAuth,
    requireSpecialist,
    async (req: AuthRequest, res) => {
      try {
        const newItem = req.body as Equipment;
        if (!newItem || !isValidEquipmentId(newItem.id)) {
          res.status(400).json({ error: 'Nové ID vybavení musí mít přesně 6 znaků (A-Z, 0-9).' });
          return;
        }
        const dbUser = req.dbUser!;
        const renamed = await renameStationEquipment(
          dbUser.stationId!,
          dbUser.warningDaysBeforeDue,
          req.params.oldId,
          newItem
        );
        res.json(renamed);
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se přejmenovat položku vybavení.');
      }
    }
  );

  app.delete(
    '/api/inventory/:id',
    requireAuth,
    requireSpecialist,
    async (req: AuthRequest, res) => {
      try {
        await deleteStationEquipment(req.dbUser!.stationId!, req.params.id);
        res.status(204).end();
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se odstranit vybavení.');
      }
    }
  );

  // --- Individual Equipment Check (All station roles including 'user') ---

  app.post(
    '/api/inventory/:id/check',
    requireAuth,
    requireStation,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as {
          checkDate?: string;
          performedBy?: string;
          notes?: string;
          statusAfter?: CheckOutcome;
          completedTasks?: string[];
        };
        if (
          !body ||
          !body.performedBy?.trim() ||
          !body.statusAfter ||
          !VALID_CHECK_OUTCOMES.includes(body.statusAfter)
        ) {
          res.status(400).json({ error: 'Neplatný záznam kontroly.' });
          return;
        }
        const dbUser = req.dbUser!;
        const result = await recordIndividualEquipmentCheck(
          dbUser.stationId!,
          dbUser.uid,
          dbUser.warningDaysBeforeDue,
          req.params.id,
          {
            checkDate: body.checkDate,
            performedBy: body.performedBy,
            notes: typeof body.notes === 'string' ? body.notes : '',
            statusAfter: body.statusAfter,
            completedTasks: Array.isArray(body.completedTasks) ? body.completedTasks : [],
          }
        );
        res.status(201).json(result);
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se uložit záznam kontroly.');
      }
    }
  );

  // --- Maintenance Logs & Bulk Checks ---

  app.get('/api/logs', requireAuth, requireStation, async (req: AuthRequest, res) => {
    try {
      const equipmentId =
        typeof req.query.equipmentId === 'string' && req.query.equipmentId.trim()
          ? req.query.equipmentId.trim()
          : undefined;
      const logs = await getStationLogs(req.dbUser!.stationId!, equipmentId);
      res.json(logs);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst historii kontrol.');
    }
  });

  app.post('/api/logs', requireAuth, requireStation, async (req: AuthRequest, res) => {
    try {
      const log = req.body as MaintenanceLog;
      if (
        !log ||
        !log.equipmentId ||
        !log.performedBy?.trim() ||
        !VALID_CHECK_OUTCOMES.includes(log.statusAfter)
      ) {
        res.status(400).json({ error: 'Neplatný záznam kontroly.' });
        return;
      }
      const created = await createMaintenanceLog(req.dbUser!.stationId!, req.dbUser!.uid, log);
      res.status(201).json(created);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se uložit záznam kontroly.');
    }
  });

  app.post(
    '/api/checks/bulk',
    requireAuth,
    requireSpecialist,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as {
          equipmentIds?: string[];
          logData?: {
            performedBy?: string;
            notes?: string;
            statusAfter?: CheckOutcome;
            completedTasks?: string[];
          };
        };
        if (
          !Array.isArray(body?.equipmentIds) ||
          body.equipmentIds.length === 0 ||
          !body.logData?.performedBy?.trim() ||
          !body.logData?.statusAfter ||
          !VALID_CHECK_OUTCOMES.includes(body.logData.statusAfter)
        ) {
          res.status(400).json({ error: 'Neplatné parametry hromadné kontroly.' });
          return;
        }

        const dbUser = req.dbUser!;
        const updatedCount = await performStationBulkCheck(
          dbUser.stationId!,
          dbUser.uid,
          dbUser.warningDaysBeforeDue,
          body.equipmentIds,
          {
            performedBy: body.logData.performedBy,
            notes: body.logData.notes ?? '',
            statusAfter: body.logData.statusAfter,
            completedTasks: Array.isArray(body.logData.completedTasks)
              ? body.logData.completedTasks
              : [],
          }
        );
        res.json({ updatedCount });
      } catch (error) {
        handleApiError(res, error, 'Nepodařilo se zapsat hromadnou kontrolu.');
      }
    }
  );

  // --- Frontend Serving (Vite dev middleware or static dist build) ---

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FireGuard server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
