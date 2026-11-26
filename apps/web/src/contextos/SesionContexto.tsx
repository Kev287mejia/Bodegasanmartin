import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Permission } from '@sanmartin/shared';
import { servicioAutenticacion } from '../servicios/autenticacion';
import type { SessionUser } from '../servicios/tipos';

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
  can: (permission: Permission) => boolean;
  refresh: () => Promise<void>;
}

const GLOBAL_AUTH_CTX_KEY = '__SANMARTIN_AUTH_CONTEXT__';
const globalStore = globalThis as unknown as Record<
  string,
  React.Context<AuthContextValue | null> | undefined
>;

const AuthContext: React.Context<AuthContextValue | null> =
  globalStore[GLOBAL_AUTH_CTX_KEY] ??
  (globalStore[GLOBAL_AUTH_CTX_KEY] = createContext<AuthContextValue | null>(null));

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      const res = await servicioAutenticacion.me();
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const login = async (username: string, password: string) => {
    const res = await servicioAutenticacion.login({ username, password });
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    try {
      await servicioAutenticacion.logout();
    } finally {
      setUser(null);
    }
  };

  const can = (permission: Permission) => {
    if (!user) return false;
    return user.permissions.includes(permission);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, can, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
