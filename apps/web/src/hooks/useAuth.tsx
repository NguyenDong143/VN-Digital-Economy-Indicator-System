"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  apiClient,
  clearAuthSession,
  getStoredAccessToken,
  getStoredUser,
  storeAuthSession,
} from "@/lib/api";
import { invalidateDashboardCache } from "@/hooks/useDashboard";
import { TokenResponse, User } from "@/lib/types";

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const token = getStoredAccessToken();
    const cached = getStoredUser<User>();
    if (!token) {
      setIsLoading(false);
      return;
    }
    if (cached) {
      setUser(cached);
      setIsLoading(false);
    }
    apiClient
      .get<User>("/auth/me")
      .then((res) => {
        setUser(res.data);
        const currentRefresh = window.localStorage.getItem("vn_kts_refresh_token");
        const currentAccess = getStoredAccessToken();
        if (currentAccess && currentRefresh) {
          storeAuthSession(currentAccess, currentRefresh, res.data);
        }
      })
      .catch(() => {
        clearAuthSession();
        invalidateDashboardCache();
        setUser(null);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      clearAuthSession();
      invalidateDashboardCache();
      const res = await apiClient.post<TokenResponse>("/auth/login", {
        email: email.trim().toLowerCase(),
        password,
      });
      storeAuthSession(res.data.access_token, res.data.refresh_token, res.data.user);
      setUser(res.data.user);
      const isApproved = res.data.user.role === "LAB_ADMIN" || Boolean(res.data.user.province_code);
      router.push(isApproved ? "/dashboard" : "/pending-approval");
    },
    [router]
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string) => {
      clearAuthSession();
      invalidateDashboardCache();
      const res = await apiClient.post<TokenResponse>("/auth/register", {
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
      });
      storeAuthSession(res.data.access_token, res.data.refresh_token, res.data.user);
      setUser(res.data.user);
      router.push("/pending-approval");
    },
    [router]
  );

  const logout = useCallback(() => {
    const token = getStoredAccessToken();
    if (token) {
      apiClient
        .post("/auth/logout", undefined, {
          headers: { Authorization: `Bearer ${token}` },
        })
        .catch(() => {});
    }
    clearAuthSession();
    invalidateDashboardCache();
    setUser(null);
    router.push("/login");
  }, [router]);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
