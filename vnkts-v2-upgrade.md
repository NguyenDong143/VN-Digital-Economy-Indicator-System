# Kế hoạch Nâng cấp Hệ thống VN-KTS (Giai đoạn P0 → P1 → P2)

> **Chế độ:** Planning Only (`vnkts-v2-upgrade.md`)  
> **Mục tiêu:** Đưa hệ thống VN-KTS lên độ chính xác tuyệt đối `0` đồng sai lệch với `2012.KTS Vietnam.xlsx`, mở rộng giao diện đầy đủ cho 34 tỉnh/thành phố, hoàn thiện trải nghiệm Frontend (Excel Preview 2 bước, `is_forecast` động, E2E test) và đồng bộ báo cáo Word theo số liệu `2012.KTS Vietnam.xlsx`.

---

## 1. Tổng quan Lộ trình Phân giai đoạn

```mermaid
flowchart LR
    P0["P0: Chính xác 0-đồng & Đồng bộ động"] --> P1["P1: Mở rộng Giao diện 34 Tỉnh/TP"]
    P1 --> P2["P2: Excel Preview, E2E & Đồng bộ Báo cáo Word"]
```

| Giai đoạn | Trọng tâm | Mục tiêu kiểm chứng (Done Criteria) |
|---|---|---|
| **P0** | Độ chính xác `Numeric(28, 16)` + `is_forecast` động | Sai lệch `GO KTS Lan tỏa` = `0,0000` tr.đ; Frontend tự nhận diện Thực tế/Dự phóng từ API |
| **P1** | Giao diện 34 tỉnh/TP + So sánh liên tỉnh | Người dùng chọn được `VN` hoặc tỉnh thuộc quyền; xem Dashboard, So sánh & Chuỗi thời gian |
| **P2** | Excel Preview 2 bước + Playwright E2E + Báo cáo Word | Import Excel hiển thị Preview trước khi Commit; E2E pass; Báo cáo Word khớp `2012.KTS` |

---

## 2. Phân rã Công việc Chi tiết (Task Breakdown)

### Giai đoạn P0 — Chính xác `0` đồng tuyệt đối & Đồng bộ mốc Dự phóng động

| Mã | Hạng mục | Agent phụ trách | Tệp tác động | Đầu vào → Đầu ra → Tiêu chí xác minh |
|---|---|---|---|---|
| **P0.1** | Nâng cấp `dti_beta_params` và `ict_spending_params` lên `Numeric(28, 16)` | `@database-architect` | `apps/api/app/db/models.py`, `apps/api/alembic/versions/0004_increase_param_precision.py` | **Input:** Bảng tham số đang dùng `Numeric(16, 10)` → **Output:** Migration `0004` nâng cấp 6 cột tham số lên `Numeric(28, 16)` → **Verify:** `alembic heads` chỉ có 1 head và `alembic upgrade head` chạy sạch trên SQLite & PostgreSQL |
| **P0.2** | Tự động nâng cấp dữ liệu tham số lên 16 chữ số thập phân khi khởi động | `@backend-specialist` | `apps/api/scripts/seed_from_excel.py` | **Input:** DB trên Render đang lưu 10 chữ số thập phân → **Output:** Kiểm tra độ chính xác `ict_national_rate` của `N2`; nếu lệch `> 1e-12` so với `2012.KTS` thì tự re-seed an toàn → **Verify:** API `/dashboard/national` trả về `spil_diff = 0.0000` tr.đ so với Excel |
| **P0.3** | Đồng bộ cờ `is_forecast` động từ API thay cho hardcode ở Frontend | `@frontend-specialist` | `apps/web/src/hooks/usePeriod.tsx`, `apps/web/src/components/layout/AppShell.tsx` | **Input:** `isForecastPeriod()` đang hardcode `year === 2026 && quarter >= 4` → **Output:** Đọc cờ `is_forecast` và `available_years` từ response `/dashboard/national` → **Verify:** Topbar và Hero badge tự đổi đúng khi `FORECAST_START_QUARTER` hoặc năm thay đổi ở Backend |

---

### Giai đoạn P1 — Mở rộng Giao diện cho 34 Tỉnh/Thành phố & So sánh Liên tỉnh

| Mã | Hạng mục | Agent phụ trách | Tệp tác động | Đầu vào → Đầu ra → Tiêu chí xác minh |
|---|---|---|---|---|
| **P1.1** | Bộ chọn đơn vị hành chính (`VN` + 34 tỉnh/TP) theo quyền RBAC | `@frontend-specialist` | `apps/web/src/hooks/usePeriod.tsx`, `apps/web/src/components/layout/AppShell.tsx` | **Input:** API `GET /dashboard/provinces` → **Output:** Dropdown chọn đơn vị trên Topbar (tự lọc theo `province_code` nếu là `PROVINCE_USER`, mở toàn bộ 35 đơn vị nếu là `LAB_ADMIN`) → **Verify:** Đổi đơn vị trên Topbar cập nhật đồng bộ toàn bộ các tab |
| **P1.2** | Hỗ trợ tham số `province_code` trên `/dashboard`, `/sectors`, `/macro`, `/data-entry` | `@backend-specialist` + `@frontend-specialist` | `apps/api/app/api/v1/dashboard.py`, `apps/web/src/hooks/useDashboard.ts`, `apps/web/src/app/data-entry/page.tsx` | **Input:** `useDashboard` & `useProvinceInput("VN")` đang cố định `VN` → **Output:** Endpoint `/dashboard/province/{code}` (hoặc query `province_code` trên `/dashboard/national`) và `useProvinceInput(selectedProvince)` → **Verify:** Tài khoản tỉnh xem/nhập đúng dữ liệu tỉnh mình; truy cập tỉnh khác bị chặn `403` |
| **P1.3** | Trang So sánh Liên tỉnh & Chuỗi thời gian (`/compare`) | `@frontend-specialist` | `apps/web/src/app/compare/page.tsx`, `apps/web/src/components/charts/CompareCharts.tsx`, `apps/web/src/components/layout/AppShell.tsx` | **Input:** API `GET /dashboard/compare` & `GET /dashboard/timeseries` đã có sẵn → **Output:** Giao diện chọn tối đa 5–10 tỉnh đối chiếu với `VN`, biểu đồ cột/đường ECharts và bảng xếp hạng → **Verify:** Render không lỗi TypeScript, số liệu khớp API `/compare` |

---

### Giai đoạn P2 — Excel Preview 2 bước, Playwright E2E & Đồng bộ Báo cáo Word

| Mã | Hạng mục | Agent phụ trách | Tệp tác động | Đầu vào → Đầu ra → Tiêu chí xác minh |
|---|---|---|---|---|
| **P2.1** | Giao diện Import Excel 2 bước (**Preview → Confirm Commit**) | `@frontend-specialist` | `apps/web/src/app/data-entry/page.tsx`, `apps/web/src/components/tables/ExcelPreviewModal.tsx` | **Input:** `handleFileSelected` đang gọi thẳng `importExcel(file, true)` → **Output:** Bước 1 gọi `commit=false` hiển thị bảng đối chiếu 22 ngành + cảnh báo/lỗi; Bước 2 bấm **"Xác nhận ghi vào CSDL"** mới gọi `commit=true` → **Verify:** Hủy ở bước Preview không làm thay đổi DB |
| **P2.2** | Bộ kiểm thử E2E tự động cho Frontend (Playwright) | `@test-engineer` | `apps/web/tests/e2e/vn-kts.spec.ts`, `apps/web/package.json` | **Input:** Chưa có E2E test cho UI → **Output:** Kịch bản E2E kiểm tra Đăng nhập, đổi kỳ Q1–Q4/2026, kiểm tra Q2/2026 `2.096.115.044,109002`, RBAC khóa `/admin/*` với `PROVINCE_USER` → **Verify:** `npx playwright test` pass 100% |
| **P2.3** | Đồng bộ Báo cáo Chuyên đề 4 theo số liệu `2012.KTS Vietnam.xlsx` | `@documentation-writer` | `reports/Done.Báo cáo chuyên đề 4 (1).docx` | **Input:** Bảng `4.12` và ảnh chụp cũ theo `0210` → **Output:** Cập nhật Bảng `4.12`, số liệu minh họa trong văn bản và chụp lại ảnh Production UI theo `2012.KTS` (kèm giao diện mới nếu hoàn thành P1/P2) → **Verify:** Kiểm tra file `.docx` mở sạch, giữ nguyên công thức Word OMML và header/footer |

---

## 3. Đồ thị Phụ thuộc & Thứ tự Triển khai

```mermaid
flowchart TD
    P01["P0.1 Migration Numeric(28,16)"] --> P02["P0.2 Auto-reseed chính xác 16 thập phân"]
    P02 --> D0["Deploy Đợt 1 (Render + Vercel)"]
    P03["P0.3 Dynamic is_forecast ở Frontend"] --> D0
    D0 --> P11["P1.1 Dropdown 34 Tỉnh trên Topbar"]
    P11 --> P12["P1.2 Tích hợp province_code vào 4 trang"]
    P11 --> P13["P1.3 Trang So sánh Liên tỉnh /compare"]
    P12 --> D1["Deploy Đợt 2 (Render + Vercel)"]
    P13 --> D1
    D1 --> P21["P2.1 Excel Import Preview 2 bước"]
    P21 --> P22["P2.2 Playwright E2E Suite"]
    P22 --> P23["P2.3 Đồng bộ Báo cáo Word 2012.KTS"]
    P23 --> D2["Deploy Đợt 3 & Nghiệm thu cuối"]
```

---

## 4. Checklist Kiểm tra & Nghiệm thu (Verification Plan)

- [ ] **P0 Verification**:
  - [ ] `pytest packages/kts-core/tests -v` và `pytest apps/api/tests/test_api.py -v` đạt 100%.
  - [ ] Kiểm tra API trực tiếp trên Render: `GO KTS Lõi`, `GO KTS Lan tỏa`, `GO KTS Tổng` lệch `0,0000` triệu VNĐ so với `2012.KTS Vietnam.xlsx`.
- [ ] **P1 Verification**:
  - [ ] `LAB_ADMIN` chọn và xem được dữ liệu 34 tỉnh + trang `/compare`.
  - [ ] `PROVINCE_USER` bị khóa chọn tỉnh khác trên UI và API trả về `403`.
- [ ] **P2 Verification**:
  - [ ] Import Excel 2 bước Preview/Commit hoạt động đúng, không ghi nhầm khi có lỗi.
  - [ ] `npx tsc --noEmit`, `npm run build` và Playwright E2E pass 100%.
  - [ ] File `reports/Done.Báo cáo chuyên đề 4 (1).docx` đồng bộ hoàn toàn với `2012.KTS Vietnam.xlsx`.
