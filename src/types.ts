export type EquipmentType = 'Vehicle' | 'Personal' | 'Tool' | 'Medical' | 'Other';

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
}

export interface Equipment {
  id: string; // 6 chars (numbers and uppercase letters)
  name: string;
  type: EquipmentType;
  lastCheckDate: string | null;
  nextCheckDate: string | null;
  maintenanceFrequency: number; // in days
  location: string;
  status: EquipmentStatus;
  notes?: string;
  createdAt: string;
}

export interface EquipmentFormData {
  id: string;
  name: string;
  type: EquipmentType;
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
}

export interface CheckFormData {
  performedBy: string;
  notes: string;
  statusAfter: CheckOutcome;
}

export type StatusFilter = 'All' | EquipmentStatus;
export type TypeFilter = 'All' | EquipmentType;
export type SortOption = 'priority' | 'nextCheck' | 'name' | 'id';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
