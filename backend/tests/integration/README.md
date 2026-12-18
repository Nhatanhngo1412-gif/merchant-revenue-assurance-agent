# Backend Integration Tests (`tests/integration`)

Kiểm thử xuyên suốt các luồng HTTP `/api/v1`: 5 tình huống chuẩn, khóa khiếu nại P4, vòng lặp Agent gọi `tool_calls` nhiều bước, chặn 403 chéo tenant, chặn 409 tự duyệt 2 bước, chặn 403 Consent và nạp CSV/XLSX.

## Thành phần trong thư mục

- `test_api_flows_and_agent.py`
