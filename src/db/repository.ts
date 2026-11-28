import { addDays, parseISO } from 'date-fns';
import { and, asc, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import {
  equipment,
  equipmentCategories,
  globalModels,
  maintenanceLogs,
  stationLocations,
  stations,
  users,
} from './schema.ts';
import {
  createInitialCategories,
  createInitialEquipment,
  createInitialLogs,
  createInitialModels,
} from '../mockData.ts';
import type {
  CheckOutcome,
  Equipment,
  EquipmentCategory,
  GlobalEquipmentModel,
  MaintenanceLog,
  PeriodicalCheckTask,
  SheetSyncConfig,
  StationLocation,
  StationSettings,
  User,
  UserRole,
} from '../types.ts';
import { computeEquipmentStatus } from '../utils.ts';

export const DEFAULT_STATION_ID = 'station-01';
const INITIAL_ADMIN_EMAIL = 'jan.mensik@gmail.com';

export const DEFAULT_STATION_LOCATIONS: StationLocation[] = [
  { id: 'loc-cas-30r', name: 'CAS 30R', sortOrder: 0 },
  { id: 'loc-da', name: 'DA (Dopravní automobil)', sortOrder: 1 },
  { id: 'loc-boat', name: 'Člun', sortOrder: 2 },
  { id: 'loc-garage', name: 'Stanice · Garáž', sortOrder: 3 },
  { id: 'loc-storage', name: 'Stanice · Sklad', sortOrder: 4 },
  { id: 'loc-trailer', name: 'Technický přívěs', sortOrder: 5 },
];

function sanitizeIncomingLocations(input: unknown): StationLocation[] {
  if (!Array.isArray(input)) return [];
  const seenNames = new Set<string>();
  const cleaned: StationLocation[] = [];

  for (const raw of input) {
    let rawId = '';
    let rawName = '';
    if (typeof raw === 'string') {
      rawName = raw;
    } else if (raw && typeof raw === 'object') {
      const obj = raw as { id?: unknown; name?: unknown };
      rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
      rawName = typeof obj.name === 'string' ? obj.name : '';
    } else {
      continue;
    }

    const trimmedName = rawName.trim().slice(0, 120);
    if (!trimmedName) continue;
    const key = trimmedName.toLowerCase();
    if (seenNames.has(key)) {
      throw new DomainError(`Umístění „${trimmedName}“ je v seznamu uvedeno vícekrát.`, 400);
    }
    seenNames.add(key);
    cleaned.push({
      id: rawId,
      name: trimmedName,
      sortOrder: cleaned.length,
    });
    if (cleaned.length >= 100) break;
  }

  return cleaned;
}

export interface DbUserWithStation {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  stationId: string;
  stationName: string;
  stationCode: string;
  stationAddress: string;
  warningDaysBeforeDue: number;
  locations: StationLocation[];
  sheetSyncConfig: SheetSyncConfig | null;
}

export class DomainError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function formatDisplayName(email: string, displayName?: string): string {
  if (displayName && displayName.trim()) {
    return displayName.trim();
  }
  if (email.toLowerCase() === INITIAL_ADMIN_EMAIL) {
    return 'Jan Menšík';
  }
  const localPart = email.split('@')[0] || 'Uživatel';
  return localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1).toLowerCase())
    .join(' ');
}

function toIsoString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
}

function mapCategoryRow(row: typeof equipmentCategories.$inferSelect): EquipmentCategory {
  return {
    id: row.id,
    name: row.name,
    defaultCheckIntervalDays: row.defaultCheckIntervalDays,
    defaultTasks: Array.isArray(row.defaultTasks) ? row.defaultTasks : [],
    defaultMaintenanceNotes: row.defaultMaintenanceNotes ?? '',
  };
}

function mapModelRow(row: typeof globalModels.$inferSelect): GlobalEquipmentModel {
  return {
    id: row.id,
    categoryId: row.categoryId,
    name: row.name,
    manufacturer: row.manufacturer ?? undefined,
    checkIntervalDays: row.checkIntervalDays,
    periodicalChecks: Array.isArray(row.periodicalChecks) ? row.periodicalChecks : [],
    maintenanceNotes: row.maintenanceNotes ?? '',
    needsAdminReview: row.needsAdminReview,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapEquipmentRow(
  row: typeof equipment.$inferSelect,
  warningDaysBeforeDue: number,
  locationNameById?: Map<string, string>
): Equipment {
  const resolvedLocation =
    (row.locationId && locationNameById?.get(row.locationId)) || row.location || '';
  const base: Equipment = {
    id: row.id,
    name: row.name,
    inventoryNumber: row.inventoryNumber ?? undefined,
    serialNumber: row.serialNumber ?? undefined,
    categoryId: row.categoryId,
    modelId: row.modelId,
    lastCheckDate: toIsoString(row.lastCheckDate),
    nextCheckDate: toIsoString(row.nextCheckDate),
    maintenanceFrequency: row.maintenanceFrequency,
    locationId: row.locationId ?? null,
    location: resolvedLocation,
    status: row.status,
    notes: row.notes ?? '',
    createdAt: row.createdAt.toISOString(),
  };
  return {
    ...base,
    status: computeEquipmentStatus(base, new Date(), warningDaysBeforeDue),
  };
}

function mapLogRow(row: typeof maintenanceLogs.$inferSelect): MaintenanceLog {
  return {
    id: row.id,
    equipmentId: row.equipmentId,
    checkDate: row.checkDate.toISOString(),
    performedBy: row.performedBy,
    notes: row.notes ?? '',
    statusAfter: row.statusAfter,
    completedTasks: Array.isArray(row.completedTasks) ? row.completedTasks : [],
  };
}

let seedPromise: Promise<void> | null = null;
let seeded = false;

/**
 * Lazily seeds the default station, global JSDH/CAS 30R categories, built-in models,
 * and starter equipment/logs ONLY if the database is empty. Never executes at module load.
 */
export async function ensureAppSeeded(): Promise<void> {
  if (seeded) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      await db
        .insert(stations)
        .values({
          id: DEFAULT_STATION_ID,
          name: 'Centrální stanice 01',
          code: 'JPO II · Stanice 01',
          address: '',
          warningDaysBeforeDue: 3,
          locations: DEFAULT_STATION_LOCATIONS.map((l) => l.name),
          sheetSyncConfig: null,
        })
        .onConflictDoNothing({ target: stations.id });

      const [{ value: categoryCount }] = await db
        .select({ value: count() })
        .from(equipmentCategories);

      if (categoryCount === 0) {
        const initialCategories = createInitialCategories();
        for (const cat of initialCategories) {
          await db
            .insert(equipmentCategories)
            .values({
              id: cat.id,
              name: cat.name,
              defaultCheckIntervalDays: cat.defaultCheckIntervalDays,
              defaultTasks: cat.defaultTasks,
              defaultMaintenanceNotes: cat.defaultMaintenanceNotes,
            })
            .onConflictDoNothing({ target: equipmentCategories.id });
        }
      }

      const [{ value: modelCount }] = await db.select({ value: count() }).from(globalModels);
      if (modelCount === 0) {
        const initialModels = createInitialModels();
        for (const model of initialModels) {
          await db
            .insert(globalModels)
            .values({
              id: model.id,
              categoryId: model.categoryId,
              name: model.name,
              manufacturer: model.manufacturer ?? null,
              checkIntervalDays: model.checkIntervalDays,
              periodicalChecks: model.periodicalChecks,
              maintenanceNotes: model.maintenanceNotes,
              needsAdminReview: model.needsAdminReview,
              createdAt: parseISO(model.createdAt),
              updatedAt: parseISO(model.updatedAt),
            })
            .onConflictDoNothing({ target: globalModels.id });
        }
      }

      const [{ value: equipmentCount }] = await db
        .select({ value: count() })
        .from(equipment)
        .where(eq(equipment.stationId, DEFAULT_STATION_ID));

      if (equipmentCount === 0) {
        const initialEquipment = createInitialEquipment();
        for (const item of initialEquipment) {
          await db
            .insert(equipment)
            .values({
              id: item.id,
              stationId: DEFAULT_STATION_ID,
              name: item.name,
              inventoryNumber: item.inventoryNumber?.trim().slice(0, 100) || null,
              serialNumber: item.serialNumber?.trim().slice(0, 100) || null,
              categoryId: item.categoryId,
              modelId: item.modelId,
              lastCheckDate: item.lastCheckDate ? parseISO(item.lastCheckDate) : null,
              nextCheckDate: item.nextCheckDate ? parseISO(item.nextCheckDate) : null,
              maintenanceFrequency: item.maintenanceFrequency,
              location: item.location,
              status: item.status,
              notes: item.notes ?? '',
              createdAt: parseISO(item.createdAt),
            })
            .onConflictDoNothing({ target: equipment.id });
        }

        const initialLogs = createInitialLogs();
        for (const log of initialLogs) {
          await db
            .insert(maintenanceLogs)
            .values({
              id: log.id,
              stationId: DEFAULT_STATION_ID,
              equipmentId: log.equipmentId,
              performedByUid: null,
              performedBy: log.performedBy,
              checkDate: parseISO(log.checkDate),
              notes: log.notes,
              statusAfter: log.statusAfter,
              completedTasks: log.completedTasks ?? [],
            })
            .onConflictDoNothing({ target: maintenanceLogs.id });
        }
      }

      seeded = true;
    } catch (error) {
      seedPromise = null;
      console.error('Database seed check failed:', error);
      throw new Error('Database initialization failed. Please try again later.', {
        cause: error,
      });
    }
  })();

  return seedPromise;
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string;
}): Promise<DbUserWithStation> {
  try {
    const normalizedEmail = params.email.trim().toLowerCase();
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    let userRow = existing[0];

    if (!userRow) {
      const [{ value: totalUsers }] = await db.select({ value: count() }).from(users);
      const isInitialAdmin = totalUsers === 0 || normalizedEmail === INITIAL_ADMIN_EMAIL;
      const role: UserRole = isInitialAdmin ? 'admin' : 'member';
      const displayName = formatDisplayName(params.email, params.displayName);

      const upserted = await db
        .insert(users)
        .values({
          uid: params.uid,
          email: params.email.trim(),
          name: displayName,
          role,
          stationId: DEFAULT_STATION_ID,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: params.email.trim(),
            updatedAt: new Date(),
          },
        })
        .returning();

      userRow = upserted[0];
    }

    const stationRows = await db
      .select()
      .from(stations)
      .where(eq(stations.id, userRow.stationId))
      .limit(1);

    const stationRow = stationRows[0];
    if (!stationRow) {
      throw new DomainError('Přiřazená stanice nebyla nalezena.', 404);
    }

    const stationLocationList = await ensureStationLocationsSynced(
      userRow.stationId,
      stationRow.locations
    );

    return {
      id: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      name: userRow.name,
      role: userRow.role,
      stationId: userRow.stationId,
      stationName: stationRow.name,
      stationCode: stationRow.code,
      stationAddress: stationRow.address,
      warningDaysBeforeDue: stationRow.warningDaysBeforeDue,
      locations: stationLocationList,
      sheetSyncConfig: stationRow.sheetSyncConfig ?? null,
    };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (getOrCreateUser):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

async function ensureStationLocationsSynced(
  stationId: string,
  legacyJsonLocations: string[] | null | undefined
): Promise<StationLocation[]> {
  let rows = await db
    .select()
    .from(stationLocations)
    .where(eq(stationLocations.stationId, stationId))
    .orderBy(asc(stationLocations.sortOrder), asc(stationLocations.name));

  if (rows.length === 0) {
    const legacyNames = Array.isArray(legacyJsonLocations)
      ? legacyJsonLocations.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];

    const seeds: StationLocation[] =
      legacyNames.length > 0
        ? legacyNames.map((name, idx) => ({
            id: `loc-${stationId}-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
            name: name.trim(),
            sortOrder: idx,
          }))
        : DEFAULT_STATION_LOCATIONS.map((loc, idx) => ({
            id: stationId === DEFAULT_STATION_ID ? loc.id : `${loc.id}-${stationId}`,
            name: loc.name,
            sortOrder: idx,
          }));

    for (const loc of seeds) {
      await db
        .insert(stationLocations)
        .values({
          id: loc.id,
          stationId,
          name: loc.name,
          sortOrder: loc.sortOrder ?? 0,
        })
        .onConflictDoNothing({ target: stationLocations.id });
    }

    rows = await db
      .select()
      .from(stationLocations)
      .where(eq(stationLocations.stationId, stationId))
      .orderBy(asc(stationLocations.sortOrder), asc(stationLocations.name));
  }

  // Backfill equipment.location_id for any existing items not yet linked to station_locations
  const unlinkedEquipment = await db
    .select()
    .from(equipment)
    .where(and(eq(equipment.stationId, stationId), isNull(equipment.locationId)));

  if (unlinkedEquipment.length > 0) {
    const byName = new Map(rows.map((r) => [r.name.trim().toLowerCase(), r]));
    let nextOrder = rows.reduce((max, r) => Math.max(max, r.sortOrder), -1) + 1;

    for (const item of unlinkedEquipment) {
      const cleanName = (item.location || '').trim();
      if (!cleanName) continue;

      let matched = byName.get(cleanName.toLowerCase());
      if (!matched) {
        const newId = `loc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const inserted = await db
          .insert(stationLocations)
          .values({
            id: newId,
            stationId,
            name: cleanName,
            sortOrder: nextOrder++,
          })
          .returning();
        matched = inserted[0];
        byName.set(cleanName.toLowerCase(), matched);
        rows.push(matched);
      }

      await db
        .update(equipment)
        .set({
          locationId: matched.id,
          location: matched.name,
        })
        .where(and(eq(equipment.id, item.id), eq(equipment.stationId, stationId)));
    }
  }

  return rows
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'cs'))
    .map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: r.sortOrder,
    }));
}

export function toClientUser(dbUser: DbUserWithStation): User {
  return {
    id: dbUser.uid,
    name: dbUser.name,
    email: dbUser.email,
    stationId: dbUser.stationId,
    stationName: dbUser.stationName,
    role: dbUser.role,
  };
}

export function toStationSettings(dbUser: DbUserWithStation): StationSettings {
  return {
    stationName: dbUser.stationName,
    stationCode: dbUser.stationCode,
    stationAddress: dbUser.stationAddress,
    warningDaysBeforeDue: dbUser.warningDaysBeforeDue,
    locations: dbUser.locations,
  };
}

export async function updateUserAndStationSettings(
  dbUser: DbUserWithStation,
  payload: {
    userName: string;
    userEmail: string;
    stationSettings: StationSettings;
  }
): Promise<{ user: User; stationSettings: StationSettings }> {
  try {
    const cleanStationName = payload.stationSettings.stationName.trim() || dbUser.stationName;
    const cleanStationCode = payload.stationSettings.stationCode.trim();
    const cleanStationAddress = payload.stationSettings.stationAddress.trim();
    const warningDays = Math.max(
      0,
      Math.min(60, Math.round(Number(payload.stationSettings.warningDaysBeforeDue ?? 3)))
    );
    const cleanedLocations = sanitizeIncomingLocations(payload.stationSettings.locations);
    if (cleanedLocations.length === 0) {
      throw new DomainError('Musí zůstat nastaveno alespoň jedno umístění stanice.', 400);
    }
    const cleanUserName = payload.userName.trim() || dbUser.name;
    const cleanUserEmail = payload.userEmail.trim() || dbUser.email;

    await db.transaction(async (tx) => {
      const now = new Date();
      const existingLocs = await tx
        .select()
        .from(stationLocations)
        .where(eq(stationLocations.stationId, dbUser.stationId));

      const existingById = new Map(existingLocs.map((loc) => [loc.id, loc]));
      const keptExistingIds = new Set<string>();

      for (const incoming of cleanedLocations) {
        if (incoming.id && existingById.has(incoming.id)) {
          keptExistingIds.add(incoming.id);
        }
      }

      // Check deletions first — disallow deleting a location that still has equipment assigned
      for (const existing of existingLocs) {
        if (keptExistingIds.has(existing.id)) continue;
        const [{ value: assignedCount }] = await tx
          .select({ value: count() })
          .from(equipment)
          .where(
            and(eq(equipment.stationId, dbUser.stationId), eq(equipment.locationId, existing.id))
          );

        if (assignedCount > 0) {
          throw new DomainError(
            `Umístění „${existing.name}“ nelze odebrat, protože je přiřazeno k ${assignedCount} položkám v inventáři. Nejprve přesuňte položky do jiného umístění.`,
            409
          );
        }

        await tx
          .delete(stationLocations)
          .where(
            and(
              eq(stationLocations.id, existing.id),
              eq(stationLocations.stationId, dbUser.stationId)
            )
          );
      }

      // Update existing locations in place (preserving ID!) and insert brand-new locations
      for (let idx = 0; idx < cleanedLocations.length; idx++) {
        const incoming = cleanedLocations[idx];
        const existing = incoming.id ? existingById.get(incoming.id) : undefined;

        if (existing) {
          await tx
            .update(stationLocations)
            .set({
              name: incoming.name,
              sortOrder: idx,
              updatedAt: now,
            })
            .where(
              and(
                eq(stationLocations.id, existing.id),
                eq(stationLocations.stationId, dbUser.stationId)
              )
            );

          // Keep denormalized equipment.location column synchronized with the renamed location
          if (existing.name !== incoming.name) {
            await tx
              .update(equipment)
              .set({
                location: incoming.name,
                updatedAt: now,
              })
              .where(
                and(
                  eq(equipment.stationId, dbUser.stationId),
                  eq(equipment.locationId, existing.id)
                )
              );
          }
        } else {
          const newId = `loc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
          await tx.insert(stationLocations).values({
            id: newId,
            stationId: dbUser.stationId,
            name: incoming.name,
            sortOrder: idx,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      await tx
        .update(stations)
        .set({
          name: cleanStationName,
          code: cleanStationCode,
          address: cleanStationAddress,
          warningDaysBeforeDue: warningDays,
          locations: cleanedLocations.map((l) => l.name),
          updatedAt: now,
        })
        .where(eq(stations.id, dbUser.stationId));

      await tx
        .update(users)
        .set({
          name: cleanUserName,
          email: cleanUserEmail,
          updatedAt: now,
        })
        .where(eq(users.uid, dbUser.uid));
    });

    const refreshed = await getOrCreateUser({
      uid: dbUser.uid,
      email: cleanUserEmail,
      displayName: cleanUserName,
    });

    return {
      user: toClientUser(refreshed),
      stationSettings: toStationSettings(refreshed),
    };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (updateUserAndStationSettings):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateStationSheetSyncConfig(
  stationId: string,
  config: SheetSyncConfig
): Promise<SheetSyncConfig> {
  try {
    await db
      .update(stations)
      .set({
        sheetSyncConfig: config,
        updatedAt: new Date(),
      })
      .where(eq(stations.id, stationId));
    return config;
  } catch (error) {
    console.error('Database query failed (updateStationSheetSyncConfig):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

// --- Global Categories ---

export async function getAllCategories(): Promise<EquipmentCategory[]> {
  try {
    const rows = await db.select().from(equipmentCategories);
    return rows.map(mapCategoryRow);
  } catch (error) {
    console.error('Database query failed (getAllCategories):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertCategory(category: EquipmentCategory): Promise<EquipmentCategory> {
  try {
    const now = new Date();
    const result = await db
      .insert(equipmentCategories)
      .values({
        id: category.id,
        name: category.name.trim(),
        defaultCheckIntervalDays: Math.max(1, Math.min(3650, Math.round(category.defaultCheckIntervalDays))),
        defaultTasks: category.defaultTasks ?? [],
        defaultMaintenanceNotes: category.defaultMaintenanceNotes ?? '',
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: equipmentCategories.id,
        set: {
          name: category.name.trim(),
          defaultCheckIntervalDays: Math.max(1, Math.min(3650, Math.round(category.defaultCheckIntervalDays))),
          defaultTasks: category.defaultTasks ?? [],
          defaultMaintenanceNotes: category.defaultMaintenanceNotes ?? '',
          updatedAt: now,
        },
      })
      .returning();

    return mapCategoryRow(result[0]);
  } catch (error) {
    console.error('Database query failed (upsertCategory):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

// --- Global Models ---

export async function getAllModels(): Promise<GlobalEquipmentModel[]> {
  try {
    const rows = await db
      .select()
      .from(globalModels)
      .orderBy(desc(globalModels.updatedAt));
    return rows.map(mapModelRow);
  } catch (error) {
    console.error('Database query failed (getAllModels):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createModelFromCategoryDefaults(params: {
  categoryId: string;
  name: string;
  manufacturer?: string;
  checkIntervalDays?: number;
  createdByAdmin: boolean;
}): Promise<GlobalEquipmentModel> {
  try {
    const cleanName = params.name.trim();
    if (!cleanName) {
      throw new DomainError('Název modelu nesmí být prázdný.', 400);
    }

    const catRows = await db
      .select()
      .from(equipmentCategories)
      .where(eq(equipmentCategories.id, params.categoryId))
      .limit(1);
    const category = catRows[0];
    if (!category) {
      throw new DomainError('Vybraná kategorie neexistuje.', 404);
    }

    const existingModels = await db
      .select()
      .from(globalModels)
      .where(eq(globalModels.categoryId, params.categoryId));

    const duplicate = existingModels.find(
      (m) => m.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      return mapModelRow(duplicate);
    }

    const baseTasks: PeriodicalCheckTask[] = (category.defaultTasks ?? []).map((task, idx) => ({
      ...task,
      id: `task-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    }));

    const now = new Date();
    const id = `mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const inserted = await db
      .insert(globalModels)
      .values({
        id,
        categoryId: params.categoryId,
        name: cleanName,
        manufacturer: params.manufacturer?.trim() || null,
        checkIntervalDays:
          params.checkIntervalDays ?? category.defaultCheckIntervalDays ?? 30,
        periodicalChecks: baseTasks,
        maintenanceNotes: category.defaultMaintenanceNotes ?? '',
        needsAdminReview: !params.createdByAdmin,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return mapModelRow(inserted[0]);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (createModelFromCategoryDefaults):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertModel(
  model: GlobalEquipmentModel,
  syncIntervalToExistingUnits: boolean,
  stationId: string,
  warningDaysBeforeDue: number
): Promise<GlobalEquipmentModel> {
  try {
    const now = new Date();
    const interval = Math.max(1, Math.min(3650, Math.round(model.checkIntervalDays)));

    const savedRow = await db.transaction(async (tx) => {
      const result = await tx
        .insert(globalModels)
        .values({
          id: model.id,
          categoryId: model.categoryId,
          name: model.name.trim(),
          manufacturer: model.manufacturer?.trim() || null,
          checkIntervalDays: interval,
          periodicalChecks: model.periodicalChecks ?? [],
          maintenanceNotes: model.maintenanceNotes ?? '',
          needsAdminReview: Boolean(model.needsAdminReview),
          createdAt: model.createdAt ? parseISO(model.createdAt) : now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: globalModels.id,
          set: {
            categoryId: model.categoryId,
            name: model.name.trim(),
            manufacturer: model.manufacturer?.trim() || null,
            checkIntervalDays: interval,
            periodicalChecks: model.periodicalChecks ?? [],
            maintenanceNotes: model.maintenanceNotes ?? '',
            needsAdminReview: Boolean(model.needsAdminReview),
            updatedAt: now,
          },
        })
        .returning();

      if (syncIntervalToExistingUnits) {
        const stationUnits = await tx
          .select()
          .from(equipment)
          .where(and(eq(equipment.stationId, stationId), eq(equipment.modelId, model.id)));

        for (const unit of stationUnits) {
          const baseDate = unit.lastCheckDate ?? now;
          const nextCheck = addDays(baseDate, interval);
          const recomputedStatus = computeEquipmentStatus(
            {
              id: unit.id,
              name: unit.name,
              categoryId: model.categoryId,
              modelId: unit.modelId,
              lastCheckDate: unit.lastCheckDate ? unit.lastCheckDate.toISOString() : null,
              nextCheckDate: nextCheck.toISOString(),
              maintenanceFrequency: interval,
              location: unit.location,
              status: unit.status,
              notes: unit.notes,
              createdAt: unit.createdAt.toISOString(),
            },
            now,
            warningDaysBeforeDue
          );

          await tx
            .update(equipment)
            .set({
              categoryId: model.categoryId,
              maintenanceFrequency: interval,
              nextCheckDate: nextCheck,
              status: recomputedStatus,
              updatedAt: now,
            })
            .where(and(eq(equipment.id, unit.id), eq(equipment.stationId, stationId)));
        }
      }

      return result[0];
    });

    return mapModelRow(savedRow);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (upsertModel):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteModelById(modelId: string): Promise<void> {
  try {
    const [{ value: usageCount }] = await db
      .select({ value: count() })
      .from(equipment)
      .where(eq(equipment.modelId, modelId));

    if (usageCount > 0) {
      throw new DomainError(
        'Tento model nelze odstranit, protože je přiřazen položkám v inventáři.',
        409
      );
    }

    await db.delete(globalModels).where(eq(globalModels.id, modelId));
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (deleteModelById):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

// --- Station Inventory ---

async function resolveLocationForEquipment(
  stationId: string,
  locationId: string | null | undefined,
  locationName: string
): Promise<{ locationId: string | null; locationName: string }> {
  const stationLocs = await db
    .select()
    .from(stationLocations)
    .where(eq(stationLocations.stationId, stationId));

  if (locationId) {
    const byId = stationLocs.find((loc) => loc.id === locationId);
    if (byId) {
      return { locationId: byId.id, locationName: byId.name };
    }
  }

  const trimmed = (locationName || '').trim();
  if (trimmed) {
    const byName = stationLocs.find(
      (loc) => loc.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (byName) {
      return { locationId: byName.id, locationName: byName.name };
    }
  }

  return { locationId: null, locationName: trimmed };
}

export async function getStationInventory(
  stationId: string,
  warningDaysBeforeDue: number
): Promise<Equipment[]> {
  try {
    const [locRows, rows] = await Promise.all([
      db
        .select()
        .from(stationLocations)
        .where(eq(stationLocations.stationId, stationId)),
      db
        .select()
        .from(equipment)
        .where(eq(equipment.stationId, stationId))
        .orderBy(desc(equipment.createdAt)),
    ]);

    const locNameMap = new Map(locRows.map((l) => [l.id, l.name]));
    return rows.map((row) => mapEquipmentRow(row, warningDaysBeforeDue, locNameMap));
  } catch (error) {
    console.error('Database query failed (getStationInventory):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertStationEquipment(
  stationId: string,
  warningDaysBeforeDue: number,
  item: Equipment
): Promise<Equipment> {
  try {
    const now = new Date();
    const cleanId = item.id.trim().toUpperCase();
    const existing = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, cleanId))
      .limit(1);

    if (existing[0] && existing[0].stationId !== stationId) {
      throw new DomainError('Toto ID vybavení již používá jiná stanice.', 409);
    }

    const resolvedLoc = await resolveLocationForEquipment(
      stationId,
      item.locationId,
      item.location
    );
    const computedStatus = computeEquipmentStatus(item, now, warningDaysBeforeDue);
    const freq = Math.max(1, Math.min(3650, Math.round(item.maintenanceFrequency)));

    const cleanInventoryNumber =
      typeof item.inventoryNumber === 'string' && item.inventoryNumber.trim()
        ? item.inventoryNumber.trim().slice(0, 100)
        : null;
    const cleanSerialNumber =
      typeof item.serialNumber === 'string' && item.serialNumber.trim()
        ? item.serialNumber.trim().slice(0, 100)
        : null;

    const result = await db
      .insert(equipment)
      .values({
        id: cleanId,
        stationId,
        name: item.name.trim(),
        inventoryNumber: cleanInventoryNumber,
        serialNumber: cleanSerialNumber,
        categoryId: item.categoryId,
        modelId: item.modelId,
        lastCheckDate: item.lastCheckDate ? parseISO(item.lastCheckDate) : null,
        nextCheckDate: item.nextCheckDate ? parseISO(item.nextCheckDate) : null,
        maintenanceFrequency: freq,
        locationId: resolvedLoc.locationId,
        location: resolvedLoc.locationName,
        status: computedStatus,
        notes: item.notes ?? '',
        createdAt: item.createdAt ? parseISO(item.createdAt) : now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: equipment.id,
        set: {
          name: item.name.trim(),
          inventoryNumber: cleanInventoryNumber,
          serialNumber: cleanSerialNumber,
          categoryId: item.categoryId,
          modelId: item.modelId,
          lastCheckDate: item.lastCheckDate ? parseISO(item.lastCheckDate) : null,
          nextCheckDate: item.nextCheckDate ? parseISO(item.nextCheckDate) : null,
          maintenanceFrequency: freq,
          locationId: resolvedLoc.locationId,
          location: resolvedLoc.locationName,
          status: computedStatus,
          notes: item.notes ?? '',
          updatedAt: now,
        },
      })
      .returning();

    return mapEquipmentRow(result[0], warningDaysBeforeDue);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (upsertStationEquipment):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function renameStationEquipment(
  stationId: string,
  warningDaysBeforeDue: number,
  oldId: string,
  newItem: Equipment
): Promise<Equipment> {
  try {
    const cleanOldId = oldId.trim().toUpperCase();
    const cleanNewId = newItem.id.trim().toUpperCase();
    const now = new Date();
    const resolvedLoc = await resolveLocationForEquipment(
      stationId,
      newItem.locationId,
      newItem.location
    );
    const computedStatus = computeEquipmentStatus(newItem, now, warningDaysBeforeDue);
    const freq = Math.max(1, Math.min(3650, Math.round(newItem.maintenanceFrequency)));

    const updated = await db.transaction(async (tx) => {
      const existingOld = await tx
        .select()
        .from(equipment)
        .where(and(eq(equipment.id, cleanOldId), eq(equipment.stationId, stationId)))
        .limit(1);

      if (!existingOld[0]) {
        throw new DomainError('Položka vybavení nebyla nalezena.', 404);
      }

      if (cleanNewId !== cleanOldId) {
        const collision = await tx
          .select({ id: equipment.id })
          .from(equipment)
          .where(eq(equipment.id, cleanNewId))
          .limit(1);
        if (collision[0]) {
          throw new DomainError('Nové ID vybavení již existuje.', 409);
        }
      }

      const cleanInventoryNumber =
        typeof newItem.inventoryNumber === 'string' && newItem.inventoryNumber.trim()
          ? newItem.inventoryNumber.trim().slice(0, 100)
          : null;
      const cleanSerialNumber =
        typeof newItem.serialNumber === 'string' && newItem.serialNumber.trim()
          ? newItem.serialNumber.trim().slice(0, 100)
          : null;

      const result = await tx
        .update(equipment)
        .set({
          id: cleanNewId,
          name: newItem.name.trim(),
          inventoryNumber: cleanInventoryNumber,
          serialNumber: cleanSerialNumber,
          categoryId: newItem.categoryId,
          modelId: newItem.modelId,
          lastCheckDate: newItem.lastCheckDate ? parseISO(newItem.lastCheckDate) : null,
          nextCheckDate: newItem.nextCheckDate ? parseISO(newItem.nextCheckDate) : null,
          maintenanceFrequency: freq,
          locationId: resolvedLoc.locationId,
          location: resolvedLoc.locationName,
          status: computedStatus,
          notes: newItem.notes ?? '',
          updatedAt: now,
        })
        .where(and(eq(equipment.id, cleanOldId), eq(equipment.stationId, stationId)))
        .returning();

      return result[0];
    });

    return mapEquipmentRow(updated, warningDaysBeforeDue);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (renameStationEquipment):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteStationEquipment(stationId: string, id: string): Promise<void> {
  try {
    await db
      .delete(equipment)
      .where(and(eq(equipment.id, id.trim().toUpperCase()), eq(equipment.stationId, stationId)));
  } catch (error) {
    console.error('Database query failed (deleteStationEquipment):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

// --- Maintenance Logs & Bulk Checks ---

export async function getStationLogs(
  stationId: string,
  equipmentId?: string
): Promise<MaintenanceLog[]> {
  try {
    const whereClause = equipmentId
      ? and(
          eq(maintenanceLogs.stationId, stationId),
          eq(maintenanceLogs.equipmentId, equipmentId.trim().toUpperCase())
        )
      : eq(maintenanceLogs.stationId, stationId);

    const rows = await db
      .select()
      .from(maintenanceLogs)
      .where(whereClause)
      .orderBy(desc(maintenanceLogs.checkDate));

    return rows.map(mapLogRow);
  } catch (error) {
    console.error('Database query failed (getStationLogs):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createMaintenanceLog(
  stationId: string,
  performedByUid: string,
  log: MaintenanceLog
): Promise<MaintenanceLog> {
  try {
    const cleanEquipmentId = log.equipmentId.trim().toUpperCase();
    const ownedItem = await db
      .select({ id: equipment.id })
      .from(equipment)
      .where(and(eq(equipment.id, cleanEquipmentId), eq(equipment.stationId, stationId)))
      .limit(1);

    if (!ownedItem[0]) {
      throw new DomainError('Vybavení nebylo v této stanici nalezeno.', 404);
    }

    const inserted = await db
      .insert(maintenanceLogs)
      .values({
        id: log.id || `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        stationId,
        equipmentId: cleanEquipmentId,
        performedByUid,
        performedBy: log.performedBy.trim(),
        checkDate: log.checkDate ? parseISO(log.checkDate) : new Date(),
        notes: log.notes ?? '',
        statusAfter: log.statusAfter,
        completedTasks: log.completedTasks ?? [],
      })
      .returning();

    return mapLogRow(inserted[0]);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (createMaintenanceLog):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function performStationBulkCheck(
  stationId: string,
  performedByUid: string,
  warningDaysBeforeDue: number,
  equipmentIds: string[],
  logData: {
    performedBy: string;
    notes: string;
    statusAfter: CheckOutcome;
    completedTasks: string[];
  }
): Promise<number> {
  try {
    const uniqueIds = Array.from(new Set<string>(equipmentIds.map((id) => id.trim().toUpperCase())));
    if (uniqueIds.length === 0) return 0;

    return await db.transaction(async (tx) => {
      const targets = await tx
        .select()
        .from(equipment)
        .where(and(eq(equipment.stationId, stationId), inArray(equipment.id, uniqueIds)));

      if (targets.length === 0) return 0;

      const intervals = new Set<number>(targets.map((t) => t.maintenanceFrequency));
      if (intervals.size > 1) {
        throw new DomainError(
          'Hromadnou kontrolu lze provést pouze u položek se stejným intervalem kontroly.',
          400
        );
      }

      const now = new Date();
      for (const item of targets) {
        const nextCheck = addDays(now, item.maintenanceFrequency);
        const computedStatus = computeEquipmentStatus(
          {
            id: item.id,
            name: item.name,
            categoryId: item.categoryId,
            modelId: item.modelId,
            lastCheckDate: now.toISOString(),
            nextCheckDate: nextCheck.toISOString(),
            maintenanceFrequency: item.maintenanceFrequency,
            location: item.location,
            status: logData.statusAfter,
            notes: item.notes,
            createdAt: item.createdAt.toISOString(),
          },
          now,
          warningDaysBeforeDue
        );

        await tx
          .update(equipment)
          .set({
            lastCheckDate: now,
            nextCheckDate: nextCheck,
            status: computedStatus,
            updatedAt: now,
          })
          .where(and(eq(equipment.id, item.id), eq(equipment.stationId, stationId)));

        await tx.insert(maintenanceLogs).values({
          id: `log-${Date.now()}-${item.id}-${Math.random().toString(36).slice(2, 5)}`,
          stationId,
          equipmentId: item.id,
          performedByUid,
          performedBy: logData.performedBy.trim(),
          checkDate: now,
          notes: logData.notes ?? '',
          statusAfter: logData.statusAfter,
          completedTasks: logData.completedTasks ?? [],
        });
      }

      return targets.length;
    });
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (performStationBulkCheck):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

// --- Google Sheets "Lhůtník" Global Catalog Sync ---

export async function syncGlobalCatalogFromSheetDb(
  incomingCategories: EquipmentCategory[]
): Promise<{ categoryCount: number; ruleCount: number; updatedModelsCount: number }> {
  try {
    if (incomingCategories.length === 0) {
      throw new DomainError('Z tabulky nebyly načteny žádné kategorie.', 400);
    }

    return await db.transaction(async (tx) => {
      const existingCategories = await tx.select().from(equipmentCategories);
      const existingByName = new Map(
        existingCategories.map((c) => [c.name.trim().toLowerCase(), c])
      );

      const now = new Date();
      const normalizedCategories: EquipmentCategory[] = incomingCategories.map((inc) => {
        const existing = existingByName.get(inc.name.trim().toLowerCase());
        return {
          ...inc,
          id: existing ? existing.id : inc.id,
          defaultMaintenanceNotes:
            inc.defaultMaintenanceNotes || existing?.defaultMaintenanceNotes || '',
        };
      });

      for (const cat of normalizedCategories) {
        await tx
          .insert(equipmentCategories)
          .values({
            id: cat.id,
            name: cat.name,
            defaultCheckIntervalDays: cat.defaultCheckIntervalDays,
            defaultTasks: cat.defaultTasks,
            defaultMaintenanceNotes: cat.defaultMaintenanceNotes,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: equipmentCategories.id,
            set: {
              name: cat.name,
              defaultCheckIntervalDays: cat.defaultCheckIntervalDays,
              defaultTasks: cat.defaultTasks,
              defaultMaintenanceNotes: cat.defaultMaintenanceNotes,
              updatedAt: now,
            },
          });
      }

      const extractRuleCode = (title: string): string | null => {
        const match = title.trim().match(/^([A-Z0-9]{2,8}-\d{1,3})\s*:/i);
        return match ? match[1].toUpperCase() : null;
      };

      const rulesByCode = new Map<string, PeriodicalCheckTask>();
      for (const cat of normalizedCategories) {
        for (const task of cat.defaultTasks) {
          const code = extractRuleCode(task.title);
          if (code) {
            rulesByCode.set(code, task);
          }
        }
      }

      const allModels = await tx.select().from(globalModels);
      let updatedModelsCount = 0;

      for (const model of allModels) {
        let modelChanged = false;
        const checks = Array.isArray(model.periodicalChecks) ? model.periodicalChecks : [];
        const updatedChecks = checks.map((existingTask) => {
          const code = extractRuleCode(existingTask.title);
          if (!code) return existingTask;
          const freshRule = rulesByCode.get(code);
          if (!freshRule) return existingTask;

          if (
            existingTask.title !== freshRule.title ||
            existingTask.intervalDays !== freshRule.intervalDays ||
            existingTask.kind !== freshRule.kind ||
            Boolean(existingTask.afterEachUsage) !== Boolean(freshRule.afterEachUsage) ||
            (existingTask.performedByRole || '') !== (freshRule.performedByRole || '') ||
            (existingTask.instructions || '') !== (freshRule.instructions || '')
          ) {
            modelChanged = true;
            return {
              ...existingTask,
              title: freshRule.title,
              intervalDays: freshRule.intervalDays,
              kind: freshRule.kind,
              afterEachUsage: freshRule.afterEachUsage,
              performedByRole: freshRule.performedByRole,
              intervalLabel: freshRule.intervalLabel,
              instructions: freshRule.instructions,
            };
          }
          return existingTask;
        });

        if (modelChanged) {
          updatedModelsCount += 1;
          await tx
            .update(globalModels)
            .set({
              periodicalChecks: updatedChecks,
              updatedAt: now,
            })
            .where(eq(globalModels.id, model.id));
        }
      }

      const ruleCount = normalizedCategories.reduce((sum, c) => sum + c.defaultTasks.length, 0);
      return {
        categoryCount: normalizedCategories.length,
        ruleCount,
        updatedModelsCount,
      };
    });
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.error('Database query failed (syncGlobalCatalogFromSheetDb):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
