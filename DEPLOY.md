# Hướng dẫn Public Hệ thống VN-KTS lên Cloud (24/7)

Hệ thống được cấu hình sẵn để triển khai chuẩn Production với:
- **Backend FastAPI + PostgreSQL 16**: **Render** (qua Blueprint `render.yaml`) hoặc **Railway** (qua `railway.toml`).
- **Frontend Next.js 15**: **Vercel** (tắt nút đăng nhập Demo 1-Click, bảo mật chuẩn Production).

---

## Bước 1: Đưa mã nguồn lên GitHub

1. Tạo một repository mới trên GitHub (ví dụ `vn-digital-economy-indicator-system`).
2. Từ thư mục gốc dự án trên máy, chạy:
```powershell
git init
git add .
git commit -m "chore: prepare VN-KTS for cloud production deployment"
git branch -M main
git remote add origin https://github.com/<USERNAME>/<REPO_NAME>.git
git push -u origin main
```

> Lưu ý: Tệp `.gitignore` đã tự động loại trừ `.env`, `.env.local`, `*.db`, `.venv/`, `node_modules/` và `.next/`.

---

## Bước 2: Triển khai Backend + PostgreSQL 16 lên Render (Khuyên dùng)

1. Đăng nhập [Render Dashboard](https://dashboard.render.com/) → chọn **New +** → **Blueprint**.
2. Chọn repository GitHub vừa đẩy. Render sẽ tự đọc tệp `render.yaml` ở thư mục gốc và tạo đồng thời:
   - Cơ sở dữ liệu **PostgreSQL 16** (`vn-kts-db`, khu vực Singapore).
   - Dịch vụ **FastAPI Docker** (`vn-kts-api`, tự sinh `JWT_SECRET_KEY` bảo mật mạnh, tự chạy `alembic upgrade head` và tự nạp dữ liệu `0210.KTS Vietnam.xlsx` một lần duy nhất khi DB trống).
3. Nhập các biến môi trường Render yêu cầu:
   - `CORS_ORIGINS`: Tạm điền `http://localhost:3000` (sẽ cập nhật thêm domain Vercel ở Bước 4).
   - `SEED_ADMIN_PASSWORD`: Đặt mật khẩu mạnh cho tài khoản `admin@labkts.vn`.
   - `SEED_USER_PASSWORD`: Đặt mật khẩu mạnh cho tài khoản `vietnam@thongke.vn`.
4. Nhấn **Apply** và chờ build xong. Kiểm tra endpoint sống:
   - `https://<ten-service-render>.onrender.com/health` → trả về `{"status":"ok"}`.

*(Nếu dùng **Railway**: Tạo Project → Add PostgreSQL → Add Service from GitHub repo, Railway tự đọc `railway.toml`; cấu hình `ENVIRONMENT=production`, `AUTO_CREATE_TABLES=false`, `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `JWT_SECRET_KEY` sinh ngẫu nhiên 64 ký tự, `CORS_ORIGINS`, `SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD`).*

---

## Bước 3: Triển khai Frontend Next.js lên Vercel

1. Đăng nhập [Vercel Dashboard](https://vercel.com/) → **Add New...** → **Project** → Import repository GitHub.
2. Cấu hình quan trọng:
   - **Root Directory**: chọn `apps/web`
   - **Framework Preset**: `Next.js`
3. Thêm **Environment Variables**:
   - `NEXT_PUBLIC_API_URL` = `https://<ten-service-render>.onrender.com/api/v1`
   - `NEXT_PUBLIC_ENABLE_DEMO_LOGIN` = `false` *(tắt hoàn toàn nút đăng nhập demo 1-Click)*
4. Nhấn **Deploy** để nhận domain công khai dạng `https://<ten-du-an>.vercel.app`.

---

## Bước 4: Cập nhật CORS & Kiểm tra sau triển khai

1. Quay lại Render → chọn service `vn-kts-api` → **Environment** → cập nhật:
   - `CORS_ORIGINS` = `https://<ten-du-an>.vercel.app`
   *(hỗ trợ nhập dạng chuỗi phân tách dấu phẩy hoặc mảng JSON; Render tự khởi động lại service)*.
2. **Checklist xác minh sau khi public**:
   - [ ] Mở `https://<ten-du-an>.vercel.app/login`: Xác nhận **không hiển thị** nút đăng nhập Demo 1-Click.
   - [ ] Đăng nhập bằng `admin@labkts.vn` + mật khẩu `SEED_ADMIN_PASSWORD` vừa đặt.
   - [ ] Kiểm tra tab Tổng quan (Q2/2026: `2.103.708.827` triệu VNĐ), 22 Ngành, Vĩ mô, Nhập liệu và Tham số Beta & ICT.
   - [ ] Kiểm tra tài khoản `vietnam@thongke.vn` bị khóa tab Tham số và API `/api/v1/admin/*` trả về `403`.
