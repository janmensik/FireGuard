import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

const checkOutcomeSchema = z.enum(['Good', 'Needs Repair', 'Out of Service']);
const equipmentStatusSchema = z.enum([
  'Good',
  'Needs Check',
  'Overdue',
  'Needs Repair',
  'Out of Service',
]);
const userRoleSchema = z.enum(['admin', 'manager', 'specialist', 'user']);
const stationAssignableRoleSchema = z.enum(['manager', 'specialist', 'user']);

export const periodicalCheckTaskSchema = z.object({
  id: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1, 'Název kontrolního úkonu je povinný.').max(240),
  intervalDays: z.coerce.number().int().min(0).max(3650),
  kind: z.enum(['check', 'maintenance']).optional(),
  afterEachUsage: z.boolean().optional(),
  performedByRole: z.string().trim().max(120).optional(),
  intervalLabel: z.string().trim().max(80).optional(),
  instructions: z.string().trim().max(500).optional(),
});

export const registerBodySchema = z.object({
  name: z.string().trim().min(1, 'Vyplňte jméno a příjmení.').max(120),
  email: z.string().trim().email('Zadejte platnou e-mailovou adresu.').max(254),
  password: z
    .string()
    .min(10, 'Heslo musí mít alespoň 10 znaků.')
    .max(128, 'Heslo je příliš dlouhé.'),
  inviteToken: z.string().trim().max(128).optional(),
});

export const loginBodySchema = z.object({
  email: z.string().trim().min(1, 'Zadejte e-mail a heslo.').max(254),
  password: z.string().min(1, 'Zadejte e-mail a heslo.').max(128),
});

export const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1, 'Zadejte současné heslo.').max(128),
  newPassword: z
    .string()
    .min(10, 'Nové heslo musí mít alespoň 10 znaků.')
    .max(128, 'Nové heslo je příliš dlouhé.'),
});

export const acceptInvitationBodySchema = z.object({
  token: z.string().trim().min(1, 'Chybí token pozvánky.').max(128),
});

const stationLocationInputSchema = z.union([
  z.string().trim().min(1).max(120),
  z.object({
    id: z.string().trim().max(100).optional().default(''),
    name: z.string().trim().min(1).max(120),
    codePrefix: z.string().trim().max(4).optional(),
    sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
  }),
]);

export const settingsBodySchema = z.object({
  userName: z.string().trim().max(120).optional(),
  userEmail: z.string().trim().max(254).optional(),
  stationSettings: z.object({
    stationName: z.string().trim().min(1, 'Zadejte platný název stanice.').max(150),
    stationCode: z.string().trim().max(100).optional().default(''),
    stationAddress: z.string().trim().max(200).optional().default(''),
    warningDaysBeforeDue: z.coerce.number().int().min(0).max(60).optional().default(3),
    onboardingCompleted: z.boolean().optional(),
    locations: z
      .array(stationLocationInputSchema)
      .min(1, 'Musí zůstat nastaveno alespoň jedno umístění stanice.')
      .max(100),
  }),
});

export const inviteMemberBodySchema = z.object({
  email: z.string().trim().email('Zadejte platnou e-mailovou adresu.').max(254),
  role: stationAssignableRoleSchema.optional().default('user'),
});

export const updateMemberRoleBodySchema = z.object({
  role: stationAssignableRoleSchema,
});

export const adminUpdateUserBodySchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  role: userRoleSchema.optional(),
  stationId: z.string().trim().max(100).nullable().optional(),
});

export const categoryBodySchema = z.object({
  id: z.string().trim().max(100).optional(),
  name: z.string().trim().min(1, 'Název kategorie je povinný.').max(160),
  defaultCheckIntervalDays: z.coerce.number().int().min(1).max(3650),
  defaultTasks: z.array(periodicalCheckTaskSchema).max(100).optional().default([]),
  defaultMaintenanceNotes: z.string().max(2000).optional().default(''),
});

export const createModelFromCategoryBodySchema = z.object({
  categoryId: z.string().trim().min(1, 'Kategorie je povinná.').max(100),
  name: z.string().trim().min(1, 'Název modelu je povinný.').max(160),
  manufacturer: z.string().trim().max(120).optional(),
  checkIntervalDays: z.coerce.number().int().min(1).max(3650).optional(),
});

export const upsertModelBodySchema = z.object({
  model: z.object({
    id: z.string().trim().max(100).optional(),
    categoryId: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1, 'Název modelu je povinný.').max(160),
    manufacturer: z.string().trim().max(120).optional().nullable(),
    checkIntervalDays: z.coerce.number().int().min(1).max(3650),
    periodicalChecks: z.array(periodicalCheckTaskSchema).max(100).optional().default([]),
    maintenanceNotes: z.string().max(2000).optional().default(''),
    needsAdminReview: z.boolean().optional().default(false),
    createdAt: z.string().max(64).optional(),
    updatedAt: z.string().max(64).optional(),
  }),
  syncIntervalToExistingUnits: z.boolean().optional().default(false),
});

export const importCatalogCsvBodySchema = z.object({
  categories: z
    .array(categoryBodySchema.extend({ id: z.string().trim().min(1).max(100) }))
    .min(1, 'Ze souboru CSV nebyly načteny žádné kategorie.')
    .max(200, 'Import nesmí obsahovat více než 200 kategorií.'),
});

export const equipmentBodySchema = z.object({
  id: z.string().trim().max(16).optional(),
  name: z.string().trim().min(1, 'Název vybavení je povinný.').max(180),
  inventoryNumber: z.string().trim().max(100).optional().nullable(),
  serialNumber: z.string().trim().max(100).optional().nullable(),
  categoryId: z.string().trim().min(1, 'Kategorie je povinná.').max(100),
  modelId: z.string().trim().min(1, 'Model je povinný.').max(100),
  lastCheckDate: z.string().max(64).nullable().optional(),
  nextCheckDate: z.string().max(64).nullable().optional(),
  maintenanceFrequency: z.coerce.number().int().min(1).max(3650),
  locationId: z.string().trim().max(100).nullable().optional(),
  location: z.string().trim().max(120).optional().default(''),
  status: equipmentStatusSchema.optional().default('Good'),
  notes: z.string().max(2000).optional().default(''),
  customChecks: z.array(periodicalCheckTaskSchema).max(50).nullable().optional(),
  createdAt: z.string().max(64).optional(),
});

export const individualCheckBodySchema = z.object({
  checkDate: z.string().max(64).optional(),
  performedBy: z.string().trim().min(1, 'Vyplňte jméno provádějící osoby.').max(120),
  notes: z.string().max(2000).optional().default(''),
  statusAfter: checkOutcomeSchema,
  completedTasks: z.array(z.string().trim().max(240)).max(100).optional().default([]),
});

export const maintenanceLogBodySchema = z.object({
  equipmentId: z.string().trim().min(1, 'Chybí ID vybavení.').max(16),
  checkDate: z.string().max(64).optional(),
  performedBy: z.string().trim().min(1, 'Vyplňte jméno provádějící osoby.').max(120),
  notes: z.string().max(2000).optional().default(''),
  statusAfter: checkOutcomeSchema,
  completedTasks: z.array(z.string().trim().max(240)).max(100).optional().default([]),
});

export const bulkCheckBodySchema = z.object({
  equipmentIds: z
    .array(z.string().trim().min(1).max(16))
    .min(1, 'Vyberte alespoň jednu položku vybavení.')
    .max(500, 'Hromadná kontrola podporuje maximálně 500 položek najednou.'),
  logData: z.object({
    performedBy: z.string().trim().min(1, 'Vyplňte jméno provádějící osoby.').max(120),
    notes: z.string().max(2000).optional().default(''),
    statusAfter: checkOutcomeSchema,
    completedTasks: z.array(z.string().trim().max(240)).max(100).optional().default([]),
  }),
});

export function validateBody<T extends z.ZodTypeAny>(schema: T) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      res.status(400).json({
        error: firstIssue?.message || 'Neplatná vstupní data požadavku.',
      });
      return;
    }
    req.body = result.data;
    next();
  };
}
