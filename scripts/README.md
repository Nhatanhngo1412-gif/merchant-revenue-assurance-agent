# `scripts/` — Automation & 10-Scenario Live AI Evaluation Scripts

Chứa kịch bản kiểm thử định lượng độc lập cho AI Agent (`run_ai_eval.py`):

- **`run_ai_eval.py`**: Chạy trực tiếp **10 kịch bản đánh giá AI** trên model đang cấu hình (trên DB tạm độc lập): `ORD-00047` (COD quá hạn sau lễ `02/09`), `ORD-00373` (tiền khách hàng `P0` 2 cấp duyệt), `ORD-02186` (chống báo động giả sau `17:00`), `ORD-01267` (thu vượt phí), `ORD-00315` (lệch sổ nội bộ), `ORD-00020` (hạn phản hồi Chargeback), `ORDER_MAPPING_ERROR`, `TRANSFER_UNMATCHED`, thử nghiệm tấn công Prompt Injection `GR-06`, và Live Channel Advisory (`SYSTEM_PROMPT_ADVISORY`).
- Cách chạy: `.venv/Scripts/python scripts/run_ai_eval.py` (Windows) hoặc `.venv/bin/python scripts/run_ai_eval.py` (macOS/Linux).
