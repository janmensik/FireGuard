import {
  CheckFormData,
  Equipment,
  EquipmentCategory,
  GlobalEquipmentModel,
  InvitePreview,
  MaintenanceLog,
  StationAssignableRole,
  StationInvitation,
  StationMember,
  StationSettings,
  StationSummary,
  User,
  UserRole,
} from '../types';
import {
  getActiveAuthToken,
  hasPasswordSession,
  setPasswordSessionToken,
} from './googleAuth';

export interface BootstrapPayload {
  user: User;
  stationSettings: StationSettings;
  categories: EquipmentCategory[];
  models: GlobalEquipmentModel[];
  inventory: Equipment[];
  logs: MaintenanceLog[];
  pendingInvitationsForUser: StationInvitation[];
}

export interface StationInvitationWithLinks extends StationInvitation {
  inviteUrl: string;
  mailtoUrl: string;
}

export interface InviteMemberResponse {
  mode: 'connected' | 'invited';
  member?: StationMember;
  invitation?: StationInvitation;
  inviteUrl?: string;
  mailtoUrl?: string;
  emailSent?: boolean;
  emailNotice?: string;
  existingUserInOtherStation?: boolean;
}

async function publicRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(path, { ...init, headers });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(errBody?.error || `Požadavek selhal (${response.status}).`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function apiRequest<T>(path: string, init: RequestInit = {}, retryOn401 = true): Promise<T> {
  const token = await getActiveAuthToken(false);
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

  if (response.status === 401 && retryOn401 && !hasPasswordSession()) {
    const refreshed = await getActiveAuthToken(true);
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
  // --- Public Auth & Invitations ---

  async register(params: {
    name: string;
    email: string;
    password: string;
    inviteToken?: string;
  }): Promise<{ user: User; stationSettings: StationSettings }> {
    const res = await publicRequest<{
      token: string;
      user: User;
      stationSettings: StationSettings;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    setPasswordSessionToken(res.token);
    return { user: res.user, stationSettings: res.stationSettings };
  },

  async login(params: {
    email: string;
    password: string;
  }): Promise<{ user: User; stationSettings: StationSettings }> {
    const res = await publicRequest<{
      token: string;
      user: User;
      stationSettings: StationSettings;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    setPasswordSessionToken(res.token);
    return { user: res.user, stationSettings: res.stationSettings };
  },

  async changePassword(params: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ user: User; stationSettings: StationSettings }> {
    const res = await apiRequest<{
      token: string;
      user: User;
      stationSettings: StationSettings;
    }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    setPasswordSessionToken(res.token);
    return { user: res.user, stationSettings: res.stationSettings };
  },

  async previewInvitation(token: string): Promise<InvitePreview> {
    return publicRequest<InvitePreview>(
      `/api/invitations/preview?token=${encodeURIComponent(token)}`
    );
  },

  // --- Bootstrap & Account ---

  async bootstrap(inviteToken?: string): Promise<BootstrapPayload> {
    return apiRequest<BootstrapPayload>('/api/bootstrap', {
      headers: inviteToken ? { 'X-Invite-Token': inviteToken } : undefined,
    });
  },

  async getMe(): Promise<{
    user: User;
    stationSettings: StationSettings;
  }> {
    return apiRequest('/api/me');
  },

  async createStationForSelf(): Promise<{ user: User; stationSettings: StationSettings }> {
    return apiRequest('/api/account/create-station', {
      method: 'POST',
    });
  },

  async acceptInvitation(token: string): Promise<{ user: User; stationSettings: StationSettings }> {
    return apiRequest('/api/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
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

  // --- Firestation Team & Invitations (Manager / Admin) ---

  async getStationTeam(): Promise<{
    members: StationMember[];
    invitations: StationInvitationWithLinks[];
  }> {
    return apiRequest('/api/station/team');
  },

  async inviteStationMember(params: {
    email: string;
    role: StationAssignableRole;
  }): Promise<InviteMemberResponse> {
    return apiRequest<InviteMemberResponse>('/api/station/members/invite', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  async updateStationMemberRole(
    uid: string,
    role: StationAssignableRole
  ): Promise<StationMember> {
    return apiRequest<StationMember>(
      `/api/station/members/${encodeURIComponent(uid)}/role`,
      {
        method: 'PUT',
        body: JSON.stringify({ role }),
      }
    );
  },

  async disconnectStationMember(uid: string): Promise<void> {
    await apiRequest<void>(`/api/station/members/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
    });
  },

  async revokeStationInvitation(invitationId: string): Promise<void> {
    await apiRequest<void>(`/api/station/invitations/${encodeURIComponent(invitationId)}`, {
      method: 'DELETE',
    });
  },

  // --- Global Admin User Management ---

  async getAdminUsers(): Promise<{
    users: StationMember[];
    stations: StationSummary[];
  }> {
    return apiRequest('/api/admin/users');
  },

  async adminUpdateUser(
    uid: string,
    patch: { name?: string; role?: UserRole; stationId?: string | null }
  ): Promise<StationMember> {
    return apiRequest<StationMember>(`/api/admin/users/${encodeURIComponent(uid)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  async adminDeleteUser(uid: string): Promise<void> {
    await apiRequest<void>(`/api/admin/users/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
    });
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

  async recordEquipmentCheck(
    equipmentId: string,
    checkData: CheckFormData
  ): Promise<{ equipment: Equipment; log: MaintenanceLog }> {
    return apiRequest(`/api/inventory/${encodeURIComponent(equipmentId)}/check`, {
      method: 'POST',
      body: JSON.stringify(checkData),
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

  async importGlobalCatalogCsv(
    incomingCategories: EquipmentCategory[]
  ): Promise<{ categoryCount: number; ruleCount: number; updatedModelsCount: number }> {
    return apiRequest('/api/catalog/import-csv', {
      method: 'POST',
      body: JSON.stringify({ categories: incomingCategories }),
    });
  },
};
