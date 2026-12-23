# Hệ thống Design Tokens & CSS Theo Module (`src/styles`)

Định nghĩa hệ thống thiết kế **VPBank Prosperity Financial Ledger** (Light/Dark) tách rõ theo từng lớp giao diện để dễ bảo trì và tránh xung đột khi làm việc nhóm.

## Thành phần trong thư mục

- `tokens.css`: Biến màu ngữ nghĩa VPBank, thang khoảng cách `4px`, bo góc đồng tâm và đổ bóng.
- `base.css`: Reset, thanh cuộn dọc/ngang tùy chỉnh, typography 2-font và khung `app-shell` + `sidebar`.
- `controls.css`: Input, `CustomSelect` combobox, `Checkbox` tickbox/pill, hệ nút 4 tầng `.btn`, `.seg-tabs` và `.prio-badge`.
- `ledger.css`: Bảng đối soát `.ledger-table`, dải KPI `.summary-strip`, luồng 4 bước `.guided-workbench` và ngăn điều tra `<dialog>` `.drawer-dialog`.
- `assistant.css`: Nút kích hoạt và khung chat hỏi đáp chủ hộ kinh doanh góc phải (`.rg-chat-fab`, `.rg-chat-dock`).
- `global.css`: Manifest `@import` hợp nhất toàn bộ các module trên cho `main.tsx`.
