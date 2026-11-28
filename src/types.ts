export type EquipmentType = 'Vehicle' | 'Personal' | 'Tool' | 'Medical' | 'Other';

export type UserRole = 'admin' | 'member';

export type EquipmentStatus =
  | 'Good'
  | 'Needs Check'
  | 'Overdue'
  | 'Needs Repair'
  | 'Out of Service';

export type CheckOutcome = 'Good' | 'Needs Repair' | 'Out of Service';

export interface User {
  id: string;
  name: string;
  email: string;
  stationId: string;
  stationName: string;
  role: UserRole;
}

export interface StationLocation {
  id: string;
  name: string;
  sortOrder?: number;
}

export interface StationSettings {
  stationName: string;
  stationCode: string;
  stationAddress: string;
  warningDaysBeforeDue: number;
  locations: StationLocation[];
}

export interface PeriodicalCheckTask {
  id: string;
  title: string;
  intervalDays: number;
  kind: 'check' | 'maintenance';
  afterEachUsage?: boolean;
  performedByRole?: string;
  intervalLabel?: string;
  instructions?: string;
}

export interface EquipmentCategory {
  id: string;
  name: string;
  defaultCheckIntervalDays: number;
  defaultTasks: PeriodicalCheckTask[];
  defaultMaintenanceNotes: string;
}

export interface GlobalEquipmentModel {
  id: string;
  categoryId: string;
  name: string;
  manufacturer?: string;
  checkIntervalDays: number;
  periodicalChecks: PeriodicalCheckTask[];
  maintenanceNotes: string;
  needsAdminReview: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Equipment {
  id: string; // 6 chars (numbers and uppercase letters)
  name: string;
  /** Optional station inventory number ("Evidenční číslo" / "ev.č.") */
  inventoryNumber?: string;
  /** Optional manufacturer serial number ("Výrobní číslo") */
  serialNumber?: string;
  categoryId: string;
  modelId: string;
  /** Legacy field preserved for backward-compatible localStorage migration */
  type?: EquipmentType;
  lastCheckDate: string | null;
  nextCheckDate: string | null;
  maintenanceFrequency: number; // in days
  locationId?: string | null;
  location: string;
  status: EquipmentStatus;
  notes?: string;
  createdAt: string;
}

export interface EquipmentFormData {
  id: string;
  name: string;
  inventoryNumber?: string;
  serialNumber?: string;
  categoryId: string;
  modelId: string;
  /** When user creates a brand-new exact model inline (e.g. "ECHO CS-281WES") */
  newModelName?: string;
  newModelManufacturer?: string;
  locationId?: string | null;
  location: string;
  maintenanceFrequency: number;
  notes: string;
}

export interface MaintenanceLog {
  id: string;
  equipmentId: string;
  checkDate: string;
  performedBy: string;
  notes: string;
  statusAfter: CheckOutcome;
  completedTasks?: string[];
}

export interface CheckFormData {
  checkDate: string;
  performedBy: string;
  notes: string;
  statusAfter: CheckOutcome;
  completedTasks: string[];
}

export type StatusFilter = 'All' | EquipmentStatus;
export type CategoryFilter = 'All' | string;
export type SortOption = 'priority' | 'nextCheck' | 'name' | 'id';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export type SheetSyncInterval = 'weekly' | 'monthly';

export interface SheetSyncConfig {
  spreadsheetUrlOrId: string;
  spreadsheetId: string;
  spreadsheetTitle?: string;
  sheetName?: string;
  availableSheets?: string[];
  checkInterval: SheetSyncInterval;
  lastCheckedAt: string | null;
  lastUpdatedAt: string | null;
  lastContentHash: string | null;
  lastRowCount?: number;
  lastCategoryCount?: number;
}
