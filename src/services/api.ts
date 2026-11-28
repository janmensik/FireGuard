import {
  Equipment,
  EquipmentCategory,
  GlobalEquipmentModel,
  MaintenanceLog,
  SheetSyncConfig,
  StationSettings,
  User,
} from '../types';
import { getFirebaseIdToken } from './googleAuth';

export interface BootstrapPayload {
  user: User;
  stationSettings: StationSettings;
  sheetSyncConfig: SheetSyncConfig | null;
  categories: EquipmentCategory[];
  models: GlobalEquipmentModel[];
  inventory: Equipment[];
  logs: MaintenanceLog[];
}

async function apiRequest<T>(path: string, init: RequestInit = {}, retryOn401 = true): Promise<T> {
  const token = await getFirebaseIdToken(false);
  if (!token) {
    throw new Error('Uživatel není přihlášen.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
  });

  if (response.status === 401 && retryOn401) {
    const refreshed = await getFirebaseIdToken(true);
    if (refreshed) {
      const retryHeaders = new Headers(init.headers);
      retryHeaders.set('Authorization', `Bearer ${refreshed}`);
      if (init.body && !retryHeaders.has('Content-Type')) {
        retryHeaders.set('Content-Type', 'application/json');
      }
      const retryRes = await fetch(path, {
        ...init,
        headers: retryHeaders,
      });
      if (retryRes.ok) {
        if (retryRes.status === 204) return undefined as T;
        return (await retryRes.json()) as T;
      }
      const errBody = (await retryRes.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errBody?.error || `Požadavek selhal (${retryRes.status}).`);
    }
  }

  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errBody?.error || `Požadavek selhal (${response.status}).`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const apiService = {
  async bootstrap(): Promise<BootstrapPayload> {
    return apiRequest<BootstrapPayload>('/api/bootstrap');
  },

  async getMe(): Promise<{
    user: User;
    stationSettings: StationSettings;
    sheetSyncConfig: SheetSyncConfig | null;
  }> {
    return apiRequest('/api/me');
  },

  async saveUserAndStationSettings(payload: {
    userName: string;
    userEmail: string;
    stationSettings: StationSettings;
  }): Promise<{ user: User; stationSettings: StationSettings }> {
    return apiRequest('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async saveSheetSyncConfig(config: SheetSyncConfig): Promise<SheetSyncConfig> {
    const res = await apiRequest<{ sheetSyncConfig: SheetSyncConfig }>('/api/sheet-sync-config', {
      method: 'PUT',
      body: JSON.stringify(config),
    });
    return res.sheetSyncConfig;
  },

  // --- Global Equipment Categories ---

  async getCategories(): Promise<EquipmentCategory[]> {
    return apiRequest<EquipmentCategory[]>('/api/categories');
  },

  async saveCategory(category: EquipmentCategory): Promise<EquipmentCategory> {
    return apiRequest<EquipmentCategory>(`/api/categories/${encodeURIComponent(category.id)}`, {
      method: 'PUT',
      body: JSON.stringify(category),
    });
  },

  // --- Global Equipment Models ---

  async getModels(): Promise<GlobalEquipmentModel[]> {
    return apiRequest<GlobalEquipmentModel[]>('/api/models');
  },

  async createModelFromCategoryDefaults(params: {
    categoryId: string;
    name: string;
    manufacturer?: string;
    checkIntervalDays?: number;
    createdByAdmin?: boolean;
  }): Promise<GlobalEquipmentModel> {
    return apiRequest<GlobalEquipmentModel>('/api/models/from-category', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  async saveModel(
    model: GlobalEquipmentModel,
    syncIntervalToExistingUnits = false
  ): Promise<GlobalEquipmentModel> {
    return apiRequest<GlobalEquipmentModel>(`/api/models/${encodeURIComponent(model.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ model, syncIntervalToExistingUnits }),
    });
  },

  async deleteModel(modelId: string): Promise<void> {
    await apiRequest<void>(`/api/models/${encodeURIComponent(modelId)}`, {
      method: 'DELETE',
    });
  },

  // --- Station Inventory ---

  async getInventory(): Promise<Equipment[]> {
    return apiRequest<Equipment[]>('/api/inventory');
  },

  async saveEquipment(item: Equipment): Promise<Equipment> {
    return apiRequest<Equipment>(`/api/inventory/${encodeURIComponent(item.id)}`, {
      method: 'PUT',
      body: JSON.stringify(item),
    });
  },

  async renameEquipment(oldId: string, newItem: Equipment): Promise<Equipment> {
    return apiRequest<Equipment>(`/api/inventory/${encodeURIComponent(oldId)}/rename`, {
      method: 'PUT',
      body: JSON.stringify(newItem),
    });
  },

  async deleteEquipment(id: string): Promise<void> {
    await apiRequest<void>(`/api/inventory/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // --- Maintenance Logs & Bulk Checks ---

  async getLogs(equipmentId?: string): Promise<MaintenanceLog[]> {
    const query = equipmentId ? `?equipmentId=${encodeURIComponent(equipmentId)}` : '';
    return apiRequest<MaintenanceLog[]>(`/api/logs${query}`);
  },

  async saveLog(log: MaintenanceLog): Promise<MaintenanceLog> {
    return apiRequest<MaintenanceLog>('/api/logs', {
      method: 'POST',
      body: JSON.stringify(log),
    });
  },

  async performBulkCheck(
    equipmentIds: string[],
    logData: {
      performedBy: string;
      notes: string;
      statusAfter: MaintenanceLog['statusAfter'];
      completedTasks: string[];
    }
  ): Promise<number> {
    const res = await apiRequest<{ updatedCount: number }>('/api/checks/bulk', {
      method: 'POST',
      body: JSON.stringify({ equipmentIds, logData }),
    });
    return res.updatedCount;
  },

  async syncGlobalCatalogFromSheet(
    incomingCategories: EquipmentCategory[]
  ): Promise<{ categoryCount: number; ruleCount: number; updatedModelsCount: number }> {
    return apiRequest('/api/catalog/sync-sheet', {
      method: 'POST',
      body: JSON.stringify({ categories: incomingCategories }),
    });
  },
};
