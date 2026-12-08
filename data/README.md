# Data Directory (Data Science Tiers)

- `raw/`: Dữ liệu thô gốc bất biến (immutable), không chỉnh sửa trực tiếp — chứa `0210.KTS Vietnam.xlsx`.
- `interim/`: Dữ liệu trung gian đã làm sạch/chuẩn hóa một phần trong quá trình xử lý.
- `processed/`: Bảng dữ liệu chuẩn hóa dạng `.csv` / `.parquet` được sinh tự động bởi `pipelines/etl_seed.py` để phục vụ phân tích Notebook và kiểm chứng.
