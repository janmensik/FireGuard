import 'dotenv/config';
import express, { type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  DomainError,
  createMaintenanceLog,
  createModelFromCategoryDefaults,
  deleteModelById,
  deleteStationEquipment,
  getAllCategories,
  getAllModels,
  getStationInventory,
  getStationLogs,
  performStationBulkCheck,
  renameStationEquipment,
  syncGlobalCatalogFromSheetDb,
  toClientUser,
  toStationSettings,
  updateStationSheetSyncConfig,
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
  SheetSyncConfig,
  StationSettings,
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

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '2mb' }));

  // --- Authenticated Bootstrap & Session Profile ---

  app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
    const dbUser = req.dbUser!;
    res.json({
      user: toClientUser(dbUser),
      stationSettings: toStationSettings(dbUser),
      sheetSyncConfig: dbUser.sheetSyncConfig,
    });
  });

  app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = req.dbUser!;
      const [categories, models, inventory, logs] = await Promise.all([
        getAllCategories(),
        getAllModels(),
        getStationInventory(dbUser.stationId, dbUser.warningDaysBeforeDue),
        getStationLogs(dbUser.stationId),
      ]);
      res.json({
        user: toClientUser(dbUser),
        stationSettings: toStationSettings(dbUser),
        sheetSyncConfig: dbUser.sheetSyncConfig,
        categories,
        models,
        inventory,
        logs,
      });
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst data aplikace.');
    }
  });

  app.put('/api/settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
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

  // --- Google Sheets Sync Config (stored per station in PostgreSQL) ---

  app.get('/api/sheet-sync-config', requireAuth, (req: AuthRequest, res) => {
    res.json({ sheetSyncConfig: req.dbUser!.sheetSyncConfig });
  });

  app.put('/api/sheet-sync-config', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const config = req.body as SheetSyncConfig;
      if (!config || typeof config !== 'object') {
        res.status(400).json({ error: 'Neplatná konfigurace synchronizace.' });
        return;
      }
      const saved = await updateStationSheetSyncConfig(req.dbUser!.stationId, config);
      res.json({ sheetSyncConfig: saved });
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se uložit nastavení synchronizace.');
    }
  });

  // --- Global Equipment Categories ---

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

  // --- Global Equipment Models ---

  app.get('/api/models', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const models = await getAllModels();
      res.json(models);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst globální modely.');
    }
  });

  app.post('/api/models/from-category', requireAuth, async (req: AuthRequest, res) => {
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
        createdByAdmin: req.dbUser!.role === 'admin',
      });
      res.status(201).json(created);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se vytvořit globální model.');
    }
  });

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

  app.post('/api/catalog/sync-sheet', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const body = req.body as { categories?: EquipmentCategory[] };
      if (!Array.isArray(body?.categories) || body.categories.length === 0) {
        res.status(400).json({ error: 'Z tabulky nebyly načteny žádné kategorie.' });
        return;
      }
      const summary = await syncGlobalCatalogFromSheetDb(body.categories);
      res.json(summary);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se aktualizovat globální katalog.');
    }
  });

  // --- Station Inventory ---

  app.get('/api/inventory', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = req.dbUser!;
      const items = await getStationInventory(dbUser.stationId, dbUser.warningDaysBeforeDue);
      res.json(items);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst inventář.');
    }
  });

  app.put('/api/inventory/:id', requireAuth, async (req: AuthRequest, res) => {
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
        dbUser.stationId,
        dbUser.warningDaysBeforeDue,
        { ...item, id: targetId }
      );
      res.json(saved);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se uložit vybavení.');
    }
  });

  app.put('/api/inventory/:oldId/rename', requireAuth, async (req: AuthRequest, res) => {
    try {
      const newItem = req.body as Equipment;
      if (!newItem || !isValidEquipmentId(newItem.id)) {
        res.status(400).json({ error: 'Nové ID vybavení musí mít přesně 6 znaků (A-Z, 0-9).' });
        return;
      }
      const dbUser = req.dbUser!;
      const renamed = await renameStationEquipment(
        dbUser.stationId,
        dbUser.warningDaysBeforeDue,
        req.params.oldId,
        newItem
      );
      res.json(renamed);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se přejmenovat položku vybavení.');
    }
  });

  app.delete('/api/inventory/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await deleteStationEquipment(req.dbUser!.stationId, req.params.id);
      res.status(204).end();
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se odstranit vybavení.');
    }
  });

  // --- Maintenance Logs & Bulk Checks ---

  app.get('/api/logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const equipmentId =
        typeof req.query.equipmentId === 'string' && req.query.equipmentId.trim()
          ? req.query.equipmentId.trim()
          : undefined;
      const logs = await getStationLogs(req.dbUser!.stationId, equipmentId);
      res.json(logs);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se načíst historii kontrol.');
    }
  });

  app.post('/api/logs', requireAuth, async (req: AuthRequest, res) => {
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
      const created = await createMaintenanceLog(req.dbUser!.stationId, req.dbUser!.uid, log);
      res.status(201).json(created);
    } catch (error) {
      handleApiError(res, error, 'Nepodařilo se uložit záznam kontroly.');
    }
  });

  app.post('/api/checks/bulk', requireAuth, async (req: AuthRequest, res) => {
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
        dbUser.stationId,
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
  });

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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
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
