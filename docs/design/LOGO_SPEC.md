# Quy chuẩn Thiết kế Logo RevGuard × VPBank (`LOGO_SPEC.md`)

Tài liệu đặc tả cấu trúc hình học, ý nghĩa biểu tượng và quy tắc hiển thị của bộ Logo vector chính thức tại:
- Bản đầy đủ (Biểu tượng + Wordmark): [logo.svg](../../frontend/public/logo.svg)
- Bản thu gọn (Icon / Favicon): [logo-mark.svg](../../frontend/public/logo-mark.svg)

---

## 1. Ý nghĩa Hình học (`Prosperity Ledger Lotus`)

Biểu tượng được dựng nguyên bản trên hệ tọa độ vector `32 × 32` (không dùng hình chữ cái đơn điệu hay icon ngôi sao AI):
1. **Khối Khiên Lục Bảo VPBank (`#00A859` → `#045D56`, bo góc `7.5px`)**: Đại diện cho hạ tầng ngân hàng số bảo mật và chuẩn mực kiểm soát rủi ro tài chính dành cho hộ kinh doanh & doanh nghiệp SME.
2. **Bốn Cánh Hoa Thịnh Vượng Đối Xứng (`#E30613`, viền trắng `1.15px`)**: Kế thừa hình tượng bông hoa thịnh vượng vươn lên đặc trưng của VPBank.
3. **Trục Sổ Cái Cân Bằng ở Tâm (`x = 15.25 .. 16.75`)**: Đường rãnh trắng thẳng đứng chia đôi đối xứng hoàn hảo hai nửa cánh hoa trái – phải, tượng trưng cho hai nguồn dữ liệu **Bán hàng (POS / Sàn / Vận đơn)** và **Dòng tiền thực (Quyết toán / Sao kê ngân hàng)** được đối chiếu khớp 1:1 tới từng đồng VND.

---

## 2. Cấu trúc Tỷ lệ & Vùng An toàn (Clearspace)

```text
  32px Icon Grid                  Full Lockup (212 × 36)
┌────────────────┐     ┌────────┬─────────────────────────────────┐
│   ╱╲    ╱╲     │     │        │  RevGuard        (16.5px Bold)  │
│  ╱  ╲  ╱  ╲    │     │ 32×32  │  VPBANK SME ASSURANCE  (10px)   │
│ ╲    ╲╱    ╱   │     └────────┴─────────────────────────────────┘
│  ╲   ││   ╱    │       ^ 10px optical gap
└────────────────┘
```

- **Vùng an toàn tối thiểu**: Bằng `25%` chiều cao biểu tượng (`8px` ở kích thước chuẩn `32px`) tính từ mép ngoài cùng của khiên lục bảo.
- **Kích thước hiển thị tối thiểu**:
  - `logo-mark.svg`: `16 × 16 px` (Favicon trình duyệt) và `28 × 28 px` (Mobile Topbar).
  - `logo.svg` / `<BrandLogo />`: chiều cao `32 px` trên thanh điều hướng Desktop.
- **Thích ứng Sáng / Tối**: Trong ứng dụng React, component `<BrandLogo />` sử dụng biến màu ngữ nghĩa `var(--fg-primary)` cho chữ `RevGuard` và `var(--brand-primary)` cho dòng phụ đề để tự động đảo tương phản sắc nét khi người dùng chuyển giữa **Light Mode** và **Dark Mode**.
