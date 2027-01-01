import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiClient,
  clearAuthSession,
  fetchAuditLogs,
  getStoredAccessToken,
  getStoredRefreshToken,
  getStoredUser,
  storeAuthSession,
} from "./api";
import {
  escapeHtml,
  sanitizeCsvCell,
  validateStrongPassword,
} from "./security";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("validateStrongPassword", () => {
  it("accepts passwords meeting all ISO strength rules", () => {
    expect(validateStrongPassword("KtsVietnam@2026")).toBeNull();
    expect(validateStrongPassword("A1b!56789012")).toBeNull();
  });

  it("rejects passwords shorter than 12 characters", () => {
    expect(validateStrongPassword("Short@123")).toMatch(/12 ký tự/);
    expect(validateStrongPassword("Aa1@5678901")).toMatch(/12 ký tự/);
  });

  it("rejects passwords missing uppercase letters", () => {
    expect(validateStrongPassword("ktsvietnam@2026")).toMatch(/in hoa/);
  });

  it("rejects passwords missing lowercase letters", () => {
    expect(validateStrongPassword("KTSVIETNAM@2026")).toMatch(/thường/);
  });

  it("rejects passwords missing digits", () => {
    expect(validateStrongPassword("KtsVietnam@abcd")).toMatch(/chữ số/);
  });

  it("rejects passwords missing special characters", () => {
    expect(validateStrongPassword("KtsVietnam2026")).toMatch(/ký tự đặc biệt/);
  });
});

describe("escapeHtml", () => {
  it("escapes script tags and event handler payloads", () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"
    );
    expect(escapeHtml("<img src=x onerror='alert(1)'>")).toBe(
      "&lt;img src=x onerror=&#39;alert(1)&#39;&gt;"
    );
  });

  it("escapes ampersands and quotes", () => {
    expect(escapeHtml('A & B "test" \'ok\'')).toBe(
      "A &amp; B &quot;test&quot; &#39;ok&#39;"
    );
  });
});

describe("sanitizeCsvCell", () => {
  it("neutralizes formula injection prefixes", () => {
    expect(sanitizeCsvCell("=CMD|'/C calc'!A0")).toBe(`"'=CMD|'/C calc'!A0"`);
    expect(sanitizeCsvCell("+2+3")).toBe(`"'+2+3"`);
    expect(sanitizeCsvCell("@SUM(A1:A5)")).toBe(`"'@SUM(A1:A5)"`);
    expect(sanitizeCsvCell("-1+1")).toBe(`"'-1+1"`);
    expect(sanitizeCsvCell("\t=1+1")).toBe(`"'\t=1+1"`);
    expect(sanitizeCsvCell("\r=1+1")).toBe(`"'\r=1+1"`);
    expect(sanitizeCsvCell("  =1+1")).toBe(`"'  =1+1"`);
  });

  it("preserves valid negative numbers", () => {
    expect(sanitizeCsvCell("-12.5")).toBe(`"-12.5"`);
    expect(sanitizeCsvCell("-1,234.5")).toBe(`"-1,234.5"`);
    expect(sanitizeCsvCell("-1.234,56")).toBe(`"-1.234,56"`);
    expect(sanitizeCsvCell(-12.5)).toBe(`"-12.5"`);
  });

  it("keeps normal text and escapes RFC 4180 quotes", () => {
    expect(sanitizeCsvCell("Kinh te so")).toBe(`"Kinh te so"`);
    expect(sanitizeCsvCell('Nganh "Loi" ICT')).toBe(`"Nganh ""Loi"" ICT"`);
    expect(sanitizeCsvCell(null)).toBe(`""`);
    expect(sanitizeCsvCell(undefined)).toBe(`""`);
  });
});

describe("auth session storage hardening", () => {
  let localStorageMock: Storage;
  let sessionStorageMock: Storage;

  beforeEach(() => {
    localStorageMock = createMemoryStorage();
    sessionStorageMock = createMemoryStorage();
    vi.stubGlobal("window", {
      localStorage: localStorageMock,
      sessionStorage: sessionStorageMock,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("enables withCredentials on apiClient for HttpOnly refresh cookie", () => {
    expect(apiClient.defaults.withCredentials).toBe(true);
  });

  it("stores tokens and user snapshot in sessionStorage and purges legacy localStorage keys", () => {
    localStorageMock.setItem("vn_kts_access_token", "legacy-access");
    localStorageMock.setItem("vn_kts_refresh_token", "legacy-refresh");
    localStorageMock.setItem("vn_kts_user", '{"id":99}');

    storeAuthSession("new-access", "new-refresh", { id: 1, email: "admin@example.com" });

    expect(localStorageMock.getItem("vn_kts_access_token")).toBeNull();
    expect(localStorageMock.getItem("vn_kts_refresh_token")).toBeNull();
    expect(localStorageMock.getItem("vn_kts_user")).toBeNull();

    expect(getStoredAccessToken()).toBe("new-access");
    expect(getStoredRefreshToken()).toBe("new-refresh");
    expect(getStoredUser<{ id: number; email: string }>()).toEqual({
      id: 1,
      email: "admin@example.com",
    });
  });

  it("removes refresh token when storing cookie-only session", () => {
    storeAuthSession("access-1", "refresh-1", { id: 1 });
    storeAuthSession("access-2", null, { id: 1 });

    expect(getStoredAccessToken()).toBe("access-2");
    expect(getStoredRefreshToken()).toBeNull();
  });

  it("clears both sessionStorage and legacy localStorage on clearAuthSession", () => {
    localStorageMock.setItem("vn_kts_access_token", "legacy");
    storeAuthSession("access", "refresh", { id: 1 });

    clearAuthSession();

    expect(getStoredAccessToken()).toBeNull();
    expect(getStoredRefreshToken()).toBeNull();
    expect(getStoredUser()).toBeNull();
    expect(localStorageMock.getItem("vn_kts_access_token")).toBeNull();
  });

  it("returns null safely during SSR when window is undefined", () => {
    vi.unstubAllGlobals();
    expect(getStoredAccessToken()).toBeNull();
    expect(getStoredRefreshToken()).toBeNull();
    expect(getStoredUser()).toBeNull();
    expect(() => storeAuthSession("a", "r", { id: 1 })).not.toThrow();
    expect(() => clearAuthSession()).not.toThrow();
  });

  it("fetchAuditLogs strips empty filters and trims actor_email", async () => {
    const spy = vi.spyOn(apiClient, "get").mockResolvedValue({
      data: { total: 0, limit: 25, offset: 0, items: [] },
    });

    await fetchAuditLogs({
      event_type: "LOGIN_FAILED",
      status: "",
      actor_email: "  admin@ptit.edu.vn  ",
      limit: 25,
      offset: 0,
    });

    expect(spy).toHaveBeenCalledWith("/admin/audit-logs", {
      params: {
        event_type: "LOGIN_FAILED",
        actor_email: "admin@ptit.edu.vn",
        limit: 25,
        offset: 0,
      },
    });
  });
});
