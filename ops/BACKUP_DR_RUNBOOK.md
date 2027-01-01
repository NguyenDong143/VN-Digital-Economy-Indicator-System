# Runbook Sao lưu & Khôi phục Thảm họa PostgreSQL (Backup & DR Runbook)

**Hệ thống:** VN-Digital-Economy-Indicator-System (VN-KTS)  
**Tham chiếu tiêu chuẩn:** ISO/IEC 27001:2022 — Phụ lục A.8.13 (Information Backup)  
**Đối tượng áp dụng:** Đội vận hành (DevOps / SysAdmin / Backend Lead)

---

## 1. Mục tiêu Khôi phục (RPO & RTO)

| Chỉ số | Mục tiêu | Diễn giải |
| :--- | :--- | :--- |
| **RPO** (Recovery Point Objective) | **≤ 24 giờ** | Dữ liệu tối đa có thể mất khi xảy ra sự cố là 1 ngày (chu kỳ sao lưu hằng ngày). |
| **RTO** (Recovery Time Objective) | **≤ 2 giờ** | Thời gian tối đa từ lúc xác nhận sự cố đến khi khôi phục dịch vụ API & DB hoạt động bình thường. |
| **Thời gian lưu trữ (Retention)** | **30 ngày** | Tự động xoay vòng và xóa các bản sao lưu cũ hơn 30 ngày (`RETENTION_DAYS=30`). |

---

## 2. Chiến lược Sao lưu Tự động (Automated Backups)

1. **Sao lưu cấp hạ tầng (Primary — Production):**
   - Khuyến nghị nâng cấp cơ sở dữ liệu PostgreSQL trên **Render** từ gói Free lên gói **Paid (Basic/Standard)** để kích hoạt:
     - Daily automated backups & Point-in-Time Recovery (PITR).
     - Không tự động hết hạn dữ liệu sau 30 ngày (giới hạn của Render Free PostgreSQL).
2. **Sao lưu ngoài hệ thống (Off-site Encrypted Backup):**
   - Lập lịch cron hằng ngày (khuyến nghị `03:00 UTC`) chạy `ops/backup_postgres.sh` từ runner bảo mật hoặc máy chủ quản trị.
   - Đồng bộ file `.dump` và `.dump.sha256` sang kho lưu trữ đối tượng độc lập (S3 / R2 / GCS) có bật **server-side encryption (AES-256)** và **versioning/immutability** theo nguyên tắc 3-2-1.
   - Kiểm soát quyền truy cập kho backup theo nguyên tắc *least privilege* (chỉ tài khoản vận hành được ủy quyền).

---

## 3. Quy trình Sao lưu Thủ công / Định kỳ

> **Cảnh báo bảo mật:** Không bao giờ truyền hoặc ghi `DATABASE_URL` chứa mật khẩu vào Git, log CI, hoặc lịch sử terminal công khai. Sử dụng biến môi trường hoặc Secret Manager.

### Linux / macOS / CI (`ops/backup_postgres.sh`)

```bash
export DATABASE_URL="postgresql://user:pass@host:5432/vn_kts"
export BACKUP_DIR="/secure/backups/vn_kts"
export RETENTION_DAYS=30

chmod +x ops/backup_postgres.sh
./ops/backup_postgres.sh
```

Script thực hiện:
- Xuất dữ liệu định dạng `custom` (`pg_dump --format=custom --no-owner --no-acl`).
- Tự động tạo file kiểm tra toàn vẹn `.sha256`.
- Không in `DATABASE_URL` ra stdout/stderr.
- Tự động xóa các bản sao lưu cũ hơn `RETENTION_DAYS`.

### Windows PowerShell (`ops/backup_postgres.ps1`)

```powershell
$env:DATABASE_URL = "postgresql://user:pass@host:5432/vn_kts"
.\ops\backup_postgres.ps1 -BackupDir ".\backups" -RetentionDays 30
```

---

## 4. Quy trình Khôi phục Dữ liệu (Restore Procedure)

> **Cảnh báo:** Khôi phục sẽ ghi đè dữ liệu hiện tại trong database đích (`--clean --if-exists`). Luôn xác nhận đúng môi trường (staging/production) và đảm bảo biến `CONFIRM_RESTORE=YES` chỉ được đặt khi đã được phê duyệt.

### Bước 1: Chuẩn bị file sao lưu và môi trường
- Tải file `vn_kts_<timestamp>.dump` và file `vn_kts_<timestamp>.dump.sha256` tương ứng từ kho lưu trữ off-site.
- Nếu khôi phục lên máy chủ mới, đảm bảo đã cài `postgresql-client` (phiên bản tương thích PostgreSQL 16).

### Bước 2: Thực thi khôi phục có kiểm tra checksum (`ops/restore_postgres.sh`)

```bash
export DATABASE_URL="postgresql://user:pass@target-host:5432/vn_kts"
export CONFIRM_RESTORE=YES

chmod +x ops/restore_postgres.sh
./ops/restore_postgres.sh /secure/backups/vn_kts/vn_kts_20270101T030000Z.dump
```

Script sẽ:
1. Kiểm tra `CONFIRM_RESTORE=YES`.
2. Xác minh mã băm **SHA-256** trước khi chạm vào database (dừng ngay nếu file lỗi hoặc bị chỉnh sửa).
3. Chạy `pg_restore --clean --if-exists --no-owner --no-acl`.

### Bước 3: Kiểm tra sau khôi phục (Post-Restore Verification)
1. Kiểm tra kết nối API: `GET /health` trả về `200 OK`.
2. Chạy `alembic current` đảm bảo revision schema khớp phiên bản ứng dụng hiện tại.
3. Đối chiếu số lượng bản ghi các bảng cốt lõi (`users`, `indicators`, `metric_values`, v.v.).
4. Xác nhận đăng nhập, tra cứu bảng chỉ tiêu và xuất báo cáo trên giao diện Web.
5. Ghi nhận sự cố, thời gian bắt đầu/kết thúc (RTO thực tế), và dữ liệu mất mát nếu có (RPO thực tế).

---

## 5. Diễn tập Khôi phục Định kỳ Hàng tháng (Monthly Restore Drill)

Thực hiện vào **tuần đầu tiên mỗi tháng** trên môi trường **Staging / Local Docker cô lập** (tuyệt đối không chạy thử nghiệm lên Production):

1. Chọn bản sao lưu tự động mới nhất (hoặc một bản ngẫu nhiên trong 30 ngày qua).
2. Khởi tạo một instance PostgreSQL 16 tạm thời (ví dụ container Docker cục bộ).
3. Chạy `ops/restore_postgres.sh` với `CONFIRM_RESTORE=YES` trỏ vào instance tạm.
4. Đo thời gian khôi phục thực tế và đối chiếu với **RTO ≤ 2 giờ**.
5. Chạy bộ kiểm tra tính toàn vẹn dữ liệu:
   - Xác minh checksum SHA-256 **PASS**.
   - Kiểm tra schema migration (`alembic current`) và số lượng bản ghi.
   - Chạy thử API `apps/api` kết nối DB vừa khôi phục và kiểm tra `/health`.
6. Xóa instance PostgreSQL tạm và ghi kết quả vào bảng nhật ký bên dưới.

---

## 6. Nhật ký Kiểm thử Phục hồi (ISO A.8.13 Recovery Test Log)

| Ngày diễn tập (UTC) | Người thực hiện | File backup / Timestamp | Checksum SHA-256 | Thời gian khôi phục (RTO) | RPO thực tế | Kết quả (PASS/FAIL) | Ghi chú / Hành động khắc phục |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| *YYYY-MM-DD* | *Họ tên / Vai trò* | `vn_kts_YYYYMMDDTHHMMSSZ.dump` | *PASS / FAIL* | *xx phút* | *xx giờ* | *PASS / FAIL* | *Ví dụ: Đủ bảng & dữ liệu, API /health OK* |
