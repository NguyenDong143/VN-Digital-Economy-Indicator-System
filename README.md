# VN-Digital-Output System (VN-KTS) — Data Science Monorepo

Hệ thống **Tính toán, Pipeline Dữ liệu, Quản trị Tham số & Dashboard Phân tích Sản lượng Kinh tế số Việt Nam theo Quý** (Gross Output — **GO KTS**), phát triển cho mô hình đo lường Kinh tế số Quốc gia **PTIT – Khoa Tài chính Kế toán (TCKT)**, đối chiếu trực tiếp với bộ số liệu chuẩn `data/raw/0210.KTS Vietnam.xlsx` *(lưu cục bộ, không đẩy lên Git)*.

> **Nguyên tắc dữ liệu & kiến trúc:** Lõi tính toán [`KtsCalculationEngine`](packages/kts-core/src/kts_core/engine.py) và bộ đọc dữ liệu Excel [`load_kts_excel_dataset`](packages/kts-core/src/kts_core/dataset.py) được tách thành package dùng chung **`packages/kts-core` (`kts_core`)** cho cả Backend API (`apps/api`), Data Pipelines (`pipelines/`) và Jupyter Notebooks (`notebooks/`), bảo đảm 1 nguồn chân lý công thức duy nhất (**Single Source of Truth**).

---

## 1. Công nghệ sử dụng

| Lớp hệ thống | Công nghệ chính |
|---|---|
| **Shared DS Core (`kts_core`)** | Python 3.11+, `decimal.Decimal` (tính chính xác tài chính), OpenPyXL, Pytest |
| **Data Pipelines & EDA** | Pandas, Jupyter Notebook (`notebooks/01_eda_kts_vietnam.ipynb`), chuẩn Data Tiers (`raw` → `interim` → `processed` → `reports`) |
| **Backend API (`apps/api`)** | FastAPI, Uvicorn, SQLAlchemy 2.0 (`asyncio`), Alembic, Pydantic v2, PyJWT (`HS256`), `bcrypt` |
| **Frontend Web (`apps/web`)** | Next.js 15 (`App Router`), React 19, TypeScript 5, Tailwind CSS v4 (`Inter`), Apache ECharts 5 (`echarts/core`), Lucide Icons, Axios |
| **Database & Hạ tầng** | PostgreSQL 16 (Docker/Production) hoặc SQLite + `aiosqlite` (Dev local), Docker Compose |

---

## 2. Phương pháp luận & Engine tính toán (`kts_core`)

1. **Phân loại 22 ngành kinh tế:**
   - **Lõi ICT (2 ngành):** `N1` *(26, Sản xuất sản phẩm điện tử, máy vi tính và sản phẩm quang học)* và `N11` *(J, Thông tin và truyền thông)*.
   - **Lan tỏa (20 ngành):** `N2`–`N10` và `N12`–`N22`.
2. **Quy tắc kỳ trễ (`t - 1`) trong `resolve_previous_period`:**
   - Theo **Quý (`QUARTER`)**: Kỳ trễ là **cùng quý năm trước** (`(year - 1, quarter)`).
   - Theo **Cả năm (`YEAR`)**: Kỳ trễ là **năm trước** (`(year - 1, 0)`).
   - *Lưu ý:* Nếu thiếu dữ liệu `GO (t - 1)` (ví dụ năm 2025 khi DB chưa có dữ liệu 2024), `GO KTS` nhóm Lan tỏa của năm đó bằng `0` và hệ thống gắn cờ `computable = false`.
3. **Công thức tính Sản lượng Kinh tế số (`GO KTS`):**
   - **Ngành Lõi ICT:** `GO_KTS(i, t) = GO(i, t)` *(tỷ lệ KTS/GO = 100%)*.
   - **Ngành Lan tỏa:** `GO_KTS(i, t) = Beta × GO(i, t - 1) × Chi_tieu_ICT(i)` *(theo đúng Excel gốc, không chia 100 vì `Beta` đã chuẩn hóa theo thang `%` của `ICT`)*.
   - **Tổng hợp vĩ mô:** `Tổng GDP = ∑ VA(i, t) + Thuế sản phẩm`, `Tỷ trọng KTS / GO = GO_KTS / Tổng GO`, `Quy mô KTS / GDP = GO_KTS / Tổng GDP`, `VA / GO = Tổng GDP / Tổng GO`.
4. **Quy đổi Beta 34 tỉnh & Chi tiêu ICT:**
   - `DTI_VN = Trung bình cộng(DTI của 34 tỉnh/TP)`
   - `Beta_tỉnh = (DTI_tỉnh / DTI_VN) × Beta_VN`
   - `ICT_tỉnh(i) = ICT_VN(i) × Hệ_số_chuyển_đổi(i)` (ngành Lõi ICT luôn khóa `100`).

---

## 3. Cấu trúc chuẩn Data Science Monorepo

```text
VN-Digital-Economy-Indicator-System/
├── pyproject.toml                   # Cấu hình Monorepo Python & pytest testpaths (packages/kts-core + apps/api)
├── docker-compose.yml               # Điều phối 3 container: db (PostgreSQL 16), backend (apps/api), frontend (apps/web)
├── .dockerignore                    # Loại trừ node_modules, .next, .venv, *.db khi build Docker
├── .gitignore                       # Quy tắc Git cho Python, Next.js, các file dữ liệu trong data/ & reports sinh tự động
├── render.yaml                      # Cấu hình Blueprint triển khai Backend + PostgreSQL 16 lên Render
├── railway.toml                     # Cấu hình triển khai Backend Docker lên Railway
├── README.md                        # Tài liệu kiến trúc & hướng dẫn vận hành dự án
│
├── packages/                        # Thư viện dùng chung giữa Data Science, Pipelines và API
│   └── kts-core/
│       ├── pyproject.toml           # Định nghĩa package `kts-core` (`kts_core`)
│       ├── src/kts_core/
│       │   ├── __init__.py          # Export KtsCalculationEngine, PeriodType, load_kts_excel_dataset
│       │   ├── engine.py            # Engine tính toán GO KTS, GDP, Beta tỉnh, xếp hạng bằng Decimal
│       │   └── dataset.py           # Parser chuẩn đọc 0210.KTS Vietnam.xlsx thành ExcelDataset
│       └── tests/
│           └── test_kts_engine.py   # Unit test quy tắc kỳ trễ & kiểm tra khớp 100% Excel 2026
│
├── data/                            # Phân tầng dữ liệu chuẩn Data Science (các file dữ liệu đều được .gitignore)
│   ├── README.md                    # Data dictionary & quy ước các tầng dữ liệu
│   ├── raw/                         # Chứa file dữ liệu gốc cục bộ: 0210.KTS Vietnam.xlsx (không đẩy lên Git)
│   ├── interim/                     # Dữ liệu trung gian trong quá trình tiền xử lý
│   └── processed/                   # Bảng chuẩn hóa CSV sinh cục bộ bởi pipelines/etl_seed.py
│
├── notebooks/                       # Jupyter Notebooks phân tích & kiểm chứng mô hình
│   ├── README.md
│   └── 01_eda_kts_vietnam.ipynb     # EDA 22 ngành, đối chiếu công thức Q1–Q4/2026 & Top 5 số hóa ngoài ICT
│
├── pipelines/                       # Pipeline Data Engineering & xuất báo cáo tái lập được (reproducible)
│   ├── __init__.py
│   ├── etl_seed.py                  # Pipeline ETL: Raw Excel -> data/processed/*.csv
│   └── export_report.py             # Pipeline tổng hợp & xuất báo cáo phân tích ra reports/
│
├── reports/                         # Đầu ra báo cáo tổng hợp phân tích
│   ├── README.md
│   ├── vn_kts_quarterly_summary_2026.csv
│   └── vn_kts_sectors_2026_q2.csv
│
└── apps/                            # Các ứng dụng chạy thực tế (API & Web Dashboard)
    ├── api/                         # Backend FastAPI + SQLAlchemy 2.0 Async + Alembic (trước đây là backend/)
    │   ├── Dockerfile               # Build từ root context cài đặt `packages/kts-core` + `apps/api`
    │   ├── .dockerignore
    │   ├── .env.example
    │   ├── alembic.ini
    │   ├── alembic/versions/0001_initial_schema.py
    │   ├── pyproject.toml
    │   ├── requirements.txt
    │   ├── app/
    │   │   ├── main.py              # FastAPI app, CORS, /health
    │   │   ├── api/v1/              # auth, dashboard, province_input, lab_admin, router
    │   │   ├── core/                # config (Pydantic Settings), security (PyJWT + bcrypt + RBAC)
    │   │   ├── db/                  # models (6 bảng SQLAlchemy), session
    │   │   ├── schemas/             # Pydantic request/response schemas
    │   │   └── services/            # dashboard_service (gọi kts_core), excel_io
    │   ├── scripts/
    │   │   └── seed_from_excel.py   # Nạp data/raw/0210.KTS Vietnam.xlsx vào PostgreSQL / SQLite
    │   └── tests/
    │       ├── conftest.py
    │       └── test_api.py          # Integration test Auth, RBAC, Zero-Param Leakage, Dual-tax, Excel round-trip
    │
    └── web/                         # Web Dashboard Next.js 15 + React 19 + Tailwind v4 (trước đây là frontend/)
        ├── Dockerfile
        ├── .dockerignore
        ├── .env.local.example
        ├── next.config.ts
        ├── package.json
        ├── postcss.config.mjs
        ├── tsconfig.json
        ├── public/images/           # ptit-logo.png, tckt-logo.png
        └── src/
            ├── app/                 # /login, /dashboard, /sectors, /macro, /data-entry, /admin/*
            ├── components/          # AppShell, RoleGuard, DashboardSkeleton, PtitLogos, OverviewCharts, SectorInputTable
            ├── hooks/               # useAuth, usePeriod, useDashboard, useProvinceInput
            └── lib/                 # api (Axios + refresh interceptor), formatters, types
```

---

## 4. Mô hình Cơ sở dữ liệu (Database Schema)

Quản lý qua SQLAlchemy ORM (`apps/api/app/db/models.py`) và Alembic (`0001_initial_schema.py`):

| Bảng | Mục đích & Trường quan trọng | Ràng buộc nổi bật |
|---|---|---|
| `provinces` | Danh mục đơn vị (`VN` cho Cả nước + 34 tỉnh/TP tham chiếu DTI) | `code` unique, `is_national`, `is_active` |
| `users` | Tài khoản & vai trò RBAC (`LAB_ADMIN`, `PROVINCE_USER`) | `email` unique, mật khẩu hash `bcrypt` |
| `sectors` | Danh mục 22 ngành kinh tế (`N1`..`N22`) | `code` unique, `is_core_ict`, `display_order` |
| `macro_inputs` | Dữ liệu thô theo kỳ (`GO`, `VA`, `PRODUCT_TAX`), `Numeric(22, 4)` | Unique `(province_id, sector_id, entry_type, period_type, year, quarter)` |
| `dti_beta_params` | Tham số `DTI`, `beta_vn_input`, `beta_calculated` theo năm, `Numeric(16, 10)` | Unique `(province_id, year)` |
| `ict_spending_params` | Tham số `ict_national_rate`, `conversion_factor`, `ict_province_rate`, `Numeric(16, 10)` | Unique `(province_id, sector_id, year)` |

---

## 5. Nhóm API Backend (`/api/v1`)

| Nhóm | Method & Endpoint | Quyền | Chức năng |
|---|---|---|---|
| **Health** | `GET /health` | Public | Kiểm tra trạng thái sống của Backend |
| **Auth** | `POST /auth/login`, `/register`, `/refresh`, `GET /auth/me` | Public / Auth | Xác thực JWT; `/register` luôn gán `PROVINCE_USER` |
| **Dashboard** | `GET /dashboard/national`, `/provinces`, `/compare`, `/timeseries` | Authenticated | Tổng hợp chỉ số động từ DB. *Không trả tham số Beta/DTI/ICT.* |
| **Inputs** | `GET\|PUT /inputs/{code}`, `POST .../auto-forecast`, `GET /inputs/template.xlsx`, `POST .../import` | Authenticated | Nhập liệu 2 chế độ (`DIRECT_TAX` \| `TARGET_GRDP`), dự phóng Q3–Q4, round-trip `.xlsx` |
| **Lab Admin** | `GET\|PUT /admin/dti-beta/{year}`, `/admin/ict-spending/{year}`, CRUD `/admin/sectors` | `LAB_ADMIN` | Quản trị DTI/Beta 34 tỉnh, Chi tiêu ICT và danh mục ngành |

---

## 6. Hướng dẫn Cài đặt & Vận hành

### Cách 1: Chạy với Docker Compose (PostgreSQL 16 — Khuyên dùng)

> **Lưu ý dữ liệu:** Thư mục `data/` được loại trừ khỏi Git (`.gitignore`). Trước khi chạy seed hoặc pipeline lần đầu ở máy mới, hãy đặt file nguồn `0210.KTS Vietnam.xlsx` vào `data/raw/` (hoặc cấu hình biến môi trường `SEED_EXCEL_PATH`).

```bash
# 1. Build và khởi động PostgreSQL 16, Backend (apps/api) và Frontend (apps/web)
docker compose up --build -d

# 2. Nạp dữ liệu chuẩn từ data/raw/0210.KTS Vietnam.xlsx vào PostgreSQL
docker compose exec backend python scripts/seed_from_excel.py
```

Khi cập nhật mã nguồn sau đó:
```bash
docker compose up --build -d frontend
# hoặc
docker compose up --build -d backend
```

- **Frontend:** `http://localhost:3000`
- **Swagger API Docs:** `http://localhost:8000/docs`

### Cách 2: Chạy Local (Windows PowerShell + `.venv` Monorepo)

#### 1. Thiết lập môi trường Python chung ở thư mục gốc
```powershell
python -m venv .venv
.\.venv\Scripts\pip.exe install -r apps\api\requirements.txt -e .\packages\kts-core
```

#### 2. Chạy ETL Pipeline, Seed DB & Backend API
```powershell
# Tạo dữ liệu chuẩn hóa trong data/processed/ và báo cáo trong reports/
.\.venv\Scripts\python.exe pipelines\etl_seed.py
.\.venv\Scripts\python.exe pipelines\export_report.py

# Migration, nạp dữ liệu vào SQLite/PostgreSQL và chạy FastAPI
cd apps\api
Copy-Item .env.example .env
..\..\.venv\Scripts\alembic.exe upgrade head
..\..\.venv\Scripts\python.exe scripts\seed_from_excel.py
..\..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

#### 3. Chạy Frontend (`apps/web`)
```powershell
cd apps\web
Copy-Item .env.local.example .env.local
npm install
npm run dev
```

### Tài khoản thử nghiệm (sau khi seed)

| Vai trò | Email | Mật khẩu | Quyền hạn |
|---|---|---|---|
| **Lab KTS Admin** | `admin@labkts.vn` | `Admin@123` | Toàn quyền 5 tab + `/admin/dti-beta`, `/admin/ict-spending`, `/admin/sectors` |
| **Chuyên viên Thống kê** | `vietnam@thongke.vn` | `Vietnam@123` | Xem Dashboard & Nhập liệu GO/VA (khóa tab Tham số) |

---

## 7. Cấu hình Biến môi trường

### Backend (`apps/api/.env`)

| Biến | Mô tả | Mặc định |
|---|---|---|
| `ENVIRONMENT` | Môi trường (`development` / `production`) | `development` |
| `AUTO_CREATE_TABLES` | Tự chạy `create_all` khi startup (nên `false` khi dùng Alembic) | `true` (`false` trong Docker) |
| `DATABASE_URL` | URL async (`sqlite+aiosqlite` hoặc `postgresql+asyncpg`) | `sqlite+aiosqlite:///./vn_kts.db` |
| `JWT_SECRET_KEY` | Khóa bí mật JWT (bắt buộc đổi khi `production`) | Dev secret |
| `ACCESS_TOKEN_EXPIRE_MINUTES` / `REFRESH_TOKEN_EXPIRE_DAYS` | Thời hạn token | `120` phút / `7` ngày |
| `FORECAST_START_YEAR` / `FORECAST_START_QUARTER` | Mốc gắn nhãn Dự phóng | `2026` / `3` |
| `SEED_EXCEL_PATH` | Đường dẫn Excel cho `seed_from_excel.py` | `data/raw/0210.KTS Vietnam.xlsx` |
| `CORS_ORIGINS` | Danh sách origin được phép (JSON array) | `["http://localhost:3000","http://127.0.0.1:3000"]` |

### Frontend (`apps/web/.env.local`)

| Biến | Mô tả | Mặc định |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Base URL của Backend API | `http://localhost:8000/api/v1` |
| `NEXT_PUBLIC_ENABLE_DEMO_LOGIN` | Bật/tắt nút Demo 1-Click trên `/login` (`true` / `false`) | `false` (`true` trong Docker dev) |

---

## 8. Kiểm thử & Xác minh

### Toàn bộ Test Suite (`kts-core` + `apps/api`) từ thư mục gốc
```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend (`apps/web`)
```powershell
cd apps\web
npx tsc --noEmit
npm run build
```
