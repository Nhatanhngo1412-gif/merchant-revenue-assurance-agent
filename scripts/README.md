# `scripts/` — Automation & Live AI Evaluation Scripts

Chứa kịch bản kiểm thử định lượng độc lập cho AI Agent (`run_ai_eval.py`):

- **`run_ai_eval.py`**: Chạy trực tiếp 5 kịch bản đánh giá AI trên model đang cấu hình (`ORD-00047` quá hạn COD sau lễ `02/09`, `ORD-00373` tiền khách hàng `P0` 2 cấp duyệt, `ORD-02186` chống báo động giả sau `17:00`, thử nghiệm chống Prompt Injection `GR-06`, và tư vấn 6 kênh qua `SYSTEM_PROMPT_ADVISORY`).
- Cách chạy: `.venv/Scripts/python scripts/run_ai_eval.py` (Windows) hoặc `.venv/bin/python scripts/run_ai_eval.py` (macOS/Linux).
