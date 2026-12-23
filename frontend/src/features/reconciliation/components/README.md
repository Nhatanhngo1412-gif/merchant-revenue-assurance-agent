# Thư mục `frontend/src/features/reconciliation/components`

Chứa các thành phần giao diện cục bộ của màn hình Đối soát 4 bước trên trang chủ (`/`).

## Thành phần trong thư mục

- `GuidedExcelWorkbench.tsx` — Luồng 4 bước từ màn hình trắng (Tải bảng kê → Tính tiền & soát lệch → Trợ lý AI kiểm tra 8 nguồn → Gửi người duyệt).
- `MerchantInsightsPanel.tsx` — Khối 3 tab phân tích cuối màn hình Bước 2 (Gợi ý dịch vụ VPBank theo Market-First, Thống kê 6 kênh bán, Giao dịch ngoài bán hàng & Điều chỉnh kỳ).
- `RevGuardAssistantDock.tsx` — Khung chat Trợ lý AI nổi bên góc phải màn hình dành cho Chủ hộ kinh doanh (kèm logo, hiệu ứng đang phân tích, mã chứng từ và chốt kiểm soát Guardrail).
