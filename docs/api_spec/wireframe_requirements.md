# Thiết kế Khung màn hình & Giao diện Hành trình Người dùng — RevGuard

- **Đội dự thi:** IDA MCP — VPBank Hack4Biz 2026 (Topic 2)
- **Tài liệu đầy đủ (6 trang có sơ đồ luồng, bản vẽ khung bố cục & 7 màn hình thực tế):**
  - `docs/Wireframe_UI_Mockup_RevGuard.pdf`
  - `docs/Wireframe_UI_Mockup_RevGuard.docx`
- **Bản chạy thực tế:** https://merchant-revenue-assurance-agent.vercel.app/ui/

## Tóm tắt 6 màn hình chính trong hành trình sử dụng

1. **Tổng quan tiền hàng (`docs/screenshots/01_merchant_command_center.png`):** Nắm ngay 4 con số (Tiền phải thu về, Đã vào tài khoản, Đang thiếu/lệch, Đơn về đúng hẹn), biểu đồ vòng 6 kênh bán hàng, tách khoản tiền cá nhân chuyển chung và so sánh khách quan kênh thu ngoài thị trường với gói VPBank gần nhất (theo tài liệu ngày 07/12/2026).
2. **Đơn lệch cần đòi & Tải bảng kê:** Lọc nhanh đơn hàng theo 5 mức dễ hiểu (*Khẩn cấp, Ưu tiên cao, Cảnh báo, Nhắc sổ sách, Đơn ổn định*), nạp file `.csv/.xlsx` và xuất danh sách đơn thiếu tiền ra bảng tính Excel.
3. **Ngăn kiểm tra chi tiết đơn hàng & Trợ lý AI (`docs/screenshots/02_ai_investigation_drawer.png`):**
   - *Nhánh đơn thiếu tiền (`ORD-00047`):* Hộp tóm tắt 3 giây + tách thuế GTGT, sơ đồ 5 bước đường đi của tiền, 4 nút hỏi nhanh AI và tin nhắn đòi tiền J&T soạn sẵn có nút sao chép.
   - *Nhánh đơn đang chờ tiền về trong hạn (`ORD-02186` — không hành động, chỉ theo dõi):* Báo hộp xanh an toàn và khóa nút tạo yêu cầu đòi tiền để tránh khiếu nại nhầm.
4. **Hồ sơ chờ duyệt xử lý 2 người độc lập (`docs/screenshots/03_maker_checker_approvals.png`):** Kiểm soát an toàn trên đơn `ORD-00373` (khách bị trừ tiền 2 lần `922.807đ` tại `Denim Dust Studio`), yêu cầu Kế toán duyệt bước 1 và Chủ cửa hàng duyệt chốt bước 2 trước khi hoàn tiền.
5. **Mở khóa vay vốn & Lịch sử thao tác (`docs/screenshots/05_consent_and_audit.png`):** Chủ cửa hàng toàn quyền bật/tắt chia sẻ doanh thu thật để xét vay vốn; bảng lịch sử lưu cố định mọi thao tác không ai sửa xóa được.
6. **Danh mục 40 Cửa hàng cho Chuyên viên VPBank (`docs/screenshots/04_bank_rm_portfolio.png`):** Bức tranh toàn cảnh 2.400 đơn hàng của 40 cửa hàng, nhận diện điểm nghẽn theo 6 kênh để tư vấn gói thu hộ phù hợp và tôn trọng trạng thái khóa dữ liệu vay vốn của từng quán.
