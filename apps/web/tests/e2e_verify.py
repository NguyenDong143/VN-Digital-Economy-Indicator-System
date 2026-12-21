"""End-to-End UI verification suite using Playwright against local or production VN-KTS."""
import os
import sys
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")

BASE_URL = os.getenv("E2E_BASE_URL", "http://127.0.0.1:3000")
ADMIN_EMAIL = os.getenv("E2E_ADMIN_EMAIL", "admin@labkts.vn")
ADMIN_PASS = os.getenv("E2E_ADMIN_PASSWORD", "Admin@123")
USER_EMAIL = os.getenv("E2E_USER_EMAIL", "vietnam@thongke.vn")
USER_PASS = os.getenv("E2E_USER_PASSWORD", "Vietnam@123")


def run_e2e() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # 1. Admin flow: login -> dashboard periods -> /sectors -> /compare -> /data-entry
        ctx_admin = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx_admin.new_page()
        page.goto(f"{BASE_URL}/login", wait_until="networkidle")
        page.locator('input[type="email"]').fill(ADMIN_EMAIL)
        page.locator('input[type="password"]').fill(ADMIN_PASS)
        page.locator('button[type="submit"]').click()
        page.wait_for_url("**/dashboard**", timeout=30000)
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1200)

        # Verify Q2 2026 exact 6-decimal number from 2012.KTS
        dash_txt = page.locator("main").inner_text()
        assert "2.096.115.044" in dash_txt, "Missing Q2 2026 GO KTS total on dashboard"

        # Verify Q3 2026 is Actual (no *) and Q4 2026* is Forecast
        assert page.get_by_role("button", name="Q3 2026", exact=True).count() == 1
        assert page.get_by_role("button", name="Q4 2026*", exact=True).count() == 1

        # Verify Province selector is visible for LAB_ADMIN
        assert page.locator('select[aria-label="Chọn đơn vị hành chính"]').count() == 1

        # Navigate to /compare
        page.goto(f"{BASE_URL}/compare", wait_until="networkidle")
        page.wait_for_timeout(1000)
        assert "So sánh Liên tỉnh" in page.locator("main").inner_text()

        # Navigate to /data-entry
        page.goto(f"{BASE_URL}/data-entry", wait_until="networkidle")
        page.wait_for_timeout(800)
        assert "Import Excel" in page.locator("main").inner_text()
        ctx_admin.close()
        print("E2E Admin flow PASSED")

        # 2. Province User RBAC check: blocked from /admin/params
        ctx_user = browser.new_context(viewport={"width": 1440, "height": 900})
        upage = ctx_user.new_page()
        upage.goto(f"{BASE_URL}/login", wait_until="networkidle")
        upage.locator('input[type="email"]').fill(USER_EMAIL)
        upage.locator('input[type="password"]').fill(USER_PASS)
        upage.locator('button[type="submit"]').click()
        upage.wait_for_url("**/dashboard**", timeout=30000)
        upage.wait_for_load_state("networkidle")
        upage.goto(f"{BASE_URL}/admin/params", wait_until="networkidle")
        upage.wait_for_timeout(800)
        assert "/admin/params" not in upage.url or "không có quyền" in upage.locator("main").inner_text().lower()
        ctx_user.close()
        print("E2E RBAC flow PASSED")

        browser.close()


if __name__ == "__main__":
    run_e2e()
    print("ALL E2E CHECKS PASSED!")
