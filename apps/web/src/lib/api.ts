import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
const API_ROOT_URL = API_BASE_URL.replace(/\/api\/v1\/?$/, "");

export function warmupBackend(): void {
  if (typeof window === "undefined") return;
  fetch(`${API_ROOT_URL}/health`, { method: "GET", cache: "no-store" }).catch(() => {});
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60_000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

const TOKEN_KEY = "vn_kts_access_token";
const REFRESH_KEY = "vn_kts_refresh_token";
const USER_KEY = "vn_kts_user";

function purgeLegacyLocalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(REFRESH_KEY);
    window.localStorage.removeItem(USER_KEY);
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
}

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  purgeLegacyLocalStorage();
  try {
    return window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  purgeLegacyLocalStorage();
  try {
    return window.sessionStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

export function storeAuthSession(
  accessToken: string,
  refreshToken: string | null | undefined,
  user: unknown
): void {
  if (typeof window === "undefined") return;
  purgeLegacyLocalStorage();
  try {
    window.sessionStorage.setItem(TOKEN_KEY, accessToken);
    if (refreshToken) {
      window.sessionStorage.setItem(REFRESH_KEY, refreshToken);
    } else {
      window.sessionStorage.removeItem(REFRESH_KEY);
    }
    window.sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  purgeLegacyLocalStorage();
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
    window.sessionStorage.removeItem(REFRESH_KEY);
    window.sessionStorage.removeItem(USER_KEY);
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
}

export function getStoredUser<T>(): T | null {
  if (typeof window === "undefined") return null;
  purgeLegacyLocalStorage();
  try {
    const raw = window.sessionStorage.getItem(USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getStoredAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const refresh = getStoredRefreshToken();
  try {
    const payload = refresh ? { refresh_token: refresh } : {};
    const res = await axios.post(`${API_BASE_URL}/auth/refresh`, payload, {
      withCredentials: true,
    });
    const { access_token, refresh_token, user } = res.data;
    if (!access_token) {
      clearAuthSession();
      return null;
    }
    storeAuthSession(access_token, refresh_token ?? refresh, user);
    return access_token;
  } catch {
    clearAuthSession();
    return null;
  }
}

export interface AuditLogItem {
  id: number;
  created_at: string;
  request_id: string | null;
  event_type: string;
  status: string;
  actor_user_id: number | null;
  actor_email: string | null;
  target_type: string | null;
  target_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  details: Record<string, unknown> | null;
}

export interface AuditLogListResponse {
  total: number;
  limit: number;
  offset: number;
  items: AuditLogItem[];
}

export interface FetchAuditLogsParams {
  event_type?: string;
  status?: string;
  actor_email?: string;
  limit?: number;
  offset?: number;
}

export async function fetchAuditLogs(
  params?: FetchAuditLogsParams
): Promise<AuditLogListResponse> {
  const cleanParams: Record<string, string | number> = {};
  if (params?.event_type) cleanParams.event_type = params.event_type;
  if (params?.status) cleanParams.status = params.status;
  if (params?.actor_email?.trim()) cleanParams.actor_email = params.actor_email.trim();
  if (typeof params?.limit === "number") cleanParams.limit = params.limit;
  if (typeof params?.offset === "number") cleanParams.offset = params.offset;
  const res = await apiClient.get<AuditLogListResponse>("/admin/audit-logs", {
    params: cleanParams,
  });
  return res.data;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const isAuthEndpoint =
      original?.url?.includes("/auth/login") ||
      original?.url?.includes("/auth/register") ||
      original?.url?.includes("/auth/refresh") ||
      original?.url?.includes("/auth/logout");
    if (error.response?.status === 401 && original && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      refreshPromise = refreshPromise || refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
      const newToken = await refreshPromise;
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(original);
      }
      if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);
