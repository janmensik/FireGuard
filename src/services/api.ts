import { createInitialEquipment, createInitialLogs } from '../mockData';
import { Equipment, MaintenanceLog, User } from '../types';
import { computeEquipmentStatus } from '../utils';

const STORAGE_KEYS = {
  USER: 'fireguard_user',
  INVENTORY: 'fireguard_inventory',
  LOGS: 'fireguard_logs',
} as const;

function safeReadStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

function safeWriteStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error(`Failed to persist ${key} to localStorage`, err);
    throw new Error('Nepodařilo se uložit data do úložiště prohlížeče.');
  }
}

function formatNameFromEmail(email: string): string {
  const localPart = email.split('@')[0] || 'Velitel';
  if (email.toLowerCase() === 'jan.mensik@gmail.com') {
    return 'Jan Menšík';
  }
  return localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1).toLowerCase())
    .join(' ');
}

function readRawInventory(): Equipment[] {
  const stored = safeReadStorage<Equipment[]>(STORAGE_KEYS.INVENTORY);
  if (stored && Array.isArray(stored)) {
    return stored;
  }
  const initial = createInitialEquipment();
  safeWriteStorage(STORAGE_KEYS.INVENTORY, initial);
  return initial;
}

function readRawLogs(): MaintenanceLog[] {
  const stored = safeReadStorage<MaintenanceLog[]>(STORAGE_KEYS.LOGS);
  if (stored && Array.isArray(stored)) {
    return stored;
  }
  const initial = createInitialLogs();
  safeWriteStorage(STORAGE_KEYS.LOGS, initial);
  return initial;
}

// Local persistence service structured cleanly for swapping to a backend REST/PHP API.
export const apiService = {
  async login(email: string, password: string, stationName?: string): Promise<User> {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@') || password.trim().length < 3) {
      throw new Error('Zadejte platný e-mail a heslo (min. 3 znaky).');
    }

    const user: User = {
      id: `u-${trimmedEmail.toLowerCase()}`,
      name: formatNameFromEmail(trimmedEmail),
      email: trimmedEmail,
      stationId: 's1',
      stationName: stationName?.trim() || 'Centrální stanice 01',
    };

    safeWriteStorage(STORAGE_KEYS.USER, user);
    return user;
  },

  async logout(): Promise<void> {
    localStorage.removeItem(STORAGE_KEYS.USER);
  },

  async getCurrentUser(): Promise<User | null> {
    return safeReadStorage<User>(STORAGE_KEYS.USER);
  },

  async getInventory(): Promise<Equipment[]> {
    const raw = readRawInventory();
    return raw.map((item) => ({
      ...item,
      status: computeEquipmentStatus(item),
    }));
  },

  async saveEquipment(item: Equipment): Promise<Equipment> {
    const inventory = readRawInventory();
    const normalized: Equipment = {
      ...item,
      status: computeEquipmentStatus(item),
    };
    const exists = inventory.some((i) => i.id === normalized.id);
    const updated = exists
      ? inventory.map((i) => (i.id === normalized.id ? normalized : i))
      : [normalized, ...inventory];

    safeWriteStorage(STORAGE_KEYS.INVENTORY, updated);
    return normalized;
  },

  async renameEquipment(oldId: string, newItem: Equipment): Promise<Equipment> {
    const inventory = readRawInventory();
    const logs = readRawLogs();

    const normalized: Equipment = {
      ...newItem,
      status: computeEquipmentStatus(newItem),
    };

    const updatedInventory = inventory.map((i) => (i.id === oldId ? normalized : i));
    safeWriteStorage(STORAGE_KEYS.INVENTORY, updatedInventory);

    const updatedLogs = logs.map((l) =>
      l.equipmentId === oldId ? { ...l, equipmentId: normalized.id } : l
    );
    safeWriteStorage(STORAGE_KEYS.LOGS, updatedLogs);

    return normalized;
  },

  async deleteEquipment(id: string): Promise<void> {
    const inventory = readRawInventory();
    const updatedInventory = inventory.filter((i) => i.id !== id);
    safeWriteStorage(STORAGE_KEYS.INVENTORY, updatedInventory);

    // Cascade-remove orphaned maintenance logs for the deleted equipment
    const logs = readRawLogs();
    const updatedLogs = logs.filter((l) => l.equipmentId !== id);
    safeWriteStorage(STORAGE_KEYS.LOGS, updatedLogs);
  },

  async getLogs(equipmentId?: string): Promise<MaintenanceLog[]> {
    const allLogs = readRawLogs().sort(
      (a, b) => new Date(b.checkDate).getTime() - new Date(a.checkDate).getTime()
    );
    if (equipmentId) {
      return allLogs.filter((l) => l.equipmentId === equipmentId);
    }
    return allLogs;
  },

  async saveLog(log: MaintenanceLog): Promise<MaintenanceLog> {
    const logs = readRawLogs();
    const updatedLogs = [log, ...logs];
    safeWriteStorage(STORAGE_KEYS.LOGS, updatedLogs);
    return log;
  },
};
