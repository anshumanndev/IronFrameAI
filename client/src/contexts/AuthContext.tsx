import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Role } from '@ironframe/shared';
import { apiFetch, setActiveWorkspaceGetter } from '../lib/api';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  role: Role;
}

export interface BrandSummary {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  niche: string;
  primary_language: string;
  default_aspect_ratio: string;
  watermark_text: string;
  active_project_count?: number;
}

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  notificationPrefs: {
    inApp: boolean;
    jobUpdates: boolean;
    reviewRequests: boolean;
  };
}

interface AuthContextValue {
  user: CurrentUser | null;
  workspaces: WorkspaceSummary[];
  activeWorkspace: WorkspaceSummary | null;
  brands: BrandSummary[];
  activeBrandId: string;
  setActiveBrandId: (id: string) => void;
  selectWorkspace: (id: string) => void;
  loading: boolean;
  needsBootstrap: boolean;
  refreshSession: () => Promise<void>;
  refreshBrands: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const WS_STORAGE_KEY = 'ironframe_active_workspace';
const BRAND_STORAGE_KEY = 'ironframe_active_brand';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(() =>
    localStorage.getItem(WS_STORAGE_KEY),
  );
  const [brands, setBrands] = useState<BrandSummary[]>([]);
  const [activeBrandId, setActiveBrandIdState] = useState<string>(
    () => localStorage.getItem(BRAND_STORAGE_KEY) || '',
  );
  const [loading, setLoading] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);

  useEffect(() => {
    setActiveWorkspaceGetter(() => activeWorkspaceId);
  }, [activeWorkspaceId]);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || null;

  const setActiveBrandId = useCallback((id: string) => {
    setActiveBrandIdState(id);
    if (id) localStorage.setItem(BRAND_STORAGE_KEY, id);
    else localStorage.removeItem(BRAND_STORAGE_KEY);
  }, []);

  const selectWorkspace = useCallback(
    (id: string) => {
      setActiveWorkspaceId(id);
      localStorage.setItem(WS_STORAGE_KEY, id);
      setActiveBrandId('');
    },
    [setActiveBrandId],
  );

  const refreshBrands = useCallback(async () => {
    if (!activeWorkspace) {
      setBrands([]);
      return;
    }
    try {
      const data = await apiFetch<{ brands: BrandSummary[] }>('/workspaces/brands', {
        headers: { 'x-workspace-id': activeWorkspace.id },
      });
      setBrands(data.brands);
      if (activeBrandId && !data.brands.some((b) => b.id === activeBrandId)) {
        setActiveBrandId('');
      }
    } catch {
      setBrands([]);
    }
  }, [activeWorkspace, activeBrandId, setActiveBrandId]);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    try {
      const boot = await apiFetch<{ needsBootstrap: boolean }>('/auth/bootstrap-status');
      setNeedsBootstrap(boot.needsBootstrap);
      if (boot.needsBootstrap) {
        setUser(null);
        setWorkspaces([]);
        setLoading(false);
        return;
      }

      const me = await apiFetch<{ user: CurrentUser; workspaces: WorkspaceSummary[] }>('/auth/me');
      setUser(me.user);
      setWorkspaces(me.workspaces);

      const saved = localStorage.getItem(WS_STORAGE_KEY);
      const validSaved = me.workspaces.find((w) => w.id === saved);
      const chosen = validSaved || me.workspaces[0] || null;
      if (chosen) {
        setActiveWorkspaceId(chosen.id);
        localStorage.setItem(WS_STORAGE_KEY, chosen.id);
      }
    } catch {
      setUser(null);
      setWorkspaces([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (user && activeWorkspace) {
      refreshBrands();
    }
  }, [user, activeWorkspace?.id]);

  const logout = useCallback(async () => {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    setWorkspaces([]);
    setBrands([]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        activeWorkspace,
        brands,
        activeBrandId,
        setActiveBrandId,
        selectWorkspace,
        loading,
        needsBootstrap,
        refreshSession,
        refreshBrands,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
