# Sơ đồ Quy trình Nghiệp vụ (Business Flow: As-is & To-be)

Các sơ đồ dưới đây được thiết kế theo chuẩn **Swimlane** (mỗi vai trò/bộ phận một làn) để đưa vào Phụ lục BRD và dễ dàng vẽ lại trên `draw.io` (chọn template *BPMN 2.0* / *Cross-functional Flowchart*).

---

## 1. Quy trình Hiện tại (As-is Process)

```mermaid
flowchart LR
    subgraph L1["Kế toán cửa hàng (Merchant Finance)"]
        A1([Bắt đầu: Cuối ngày/kỳ]) --> A2[Tải sổ đơn từ OMS / POS]
        A2 --> A3[Tải sao kê ngân hàng & báo cáo payout từ các cổng/sàn/COD]
        A3 --> A4[VLOOKUP thủ công trên Excel theo mã đơn]
        A4 --> A5{Khớp tiền & phí?}
        A5 -- "Không khớp (mã lệch, thiếu ship, chưa về)" --> A6[Tự tra hợp đồng giấy & lịch sử giao dịch]
        A6 --> A7{Quá hạn chưa?}
        A7 -- "Không rõ SLA/ngày lễ" --> A8[Gửi ticket/email hỏi nhầm hoặc bỏ sót lỗi phí]
        A5 -- "Khớp" --> A9([Đóng sổ kỳ])
    end

    subgraph L2["Cổng thanh toán / Hãng vận chuyển / Sàn"]
        B1[Trừ phí, hoa hồng, phạt, giữ tiền hold] --> A3
        A8 --> B2[Phản hồi chậm / Từ chối do còn trong hạn SLA]
    end

    subgraph L3["Quản lý cửa hàng"]
        A8 --> C1[Không có góc nhìn tổng thể rủi ro theo từng kênh]
    end
```

**Nhược điểm của As-is:**
- Tốn nhiều giờ đối soát thủ công cho 2.400+ đơn đa kênh.
- Dễ sai khi `channel_order_ref` có khoảng trắng thừa, cổng gắn nhầm `order_id`, hoặc đổi biểu phí giữa kỳ (MoMo 15/10/2026).
- Dễ báo động giả với các khoản `IN_TRANSIT` (còn trong SLA + ân hạn).

---

## 2. Quy trình Đề xuất (To-be Process với AI Agent)

```mermaid
flowchart LR
    subgraph S1["Hệ thống ETL & Reconciliation Engine"]
        T1([Kích hoạt: Batch hoặc Chọn đơn]) --> T2[Chuẩn hóa khóa nối: strip, ưu tiên provider_order_ref]
        T2 --> T3[Tính Net hợp đồng & Ngày payout kỳ vọng có SLA/lễ]
        T3 --> T4[Đối soát Payment - Settlement - Bank - AR/GL - Cash Drawer]
        T4 --> T5[Tách dòng phi doanh thu & gắn 1/22 mã root_cause]
    end

    subgraph S2["ML Module & AI Agent"]
        T5 --> M1{Mã là TRANSFER_UNMATCHED?}
        M1 -- "Có" --> M2[ML Smart Matching: Gợi ý top 3 sao kê khớp nhất]
        M1 -- "Không" --> M3[AI Agent: Tổng hợp bằng chứng JSON & giải thích]
        M2 --> M3
        M3 --> M4[Đề xuất hành động + default_owner + kiểm tra ngưỡng > 1M VND]
    end

    subgraph S3["Người duyệt (Officer / Manager)"]
        M4 --> H1{Cần mở case? is_exception = 1}
        H1 -- "Không (NONE / IN_TRANSIT)" --> H2([Theo dõi tự động, không báo động giả])
        H1 -- "Có" --> H3[Xem bằng chứng & giải thích trên UI]
        H3 --> H4{Quyết định Approve / Reject}
        H4 -- "Approve (Nếu >1M hoặc sửa sổ: Duyệt cấp 2)" --> H5[Thực hiện thủ công ngoài hệ thống: khiếu nại/ghi sổ/hoàn tiền]
        H4 -- "Reject" --> H6[Nhập lý do từ chối để điều chỉnh]
    end

    subgraph S4["Audit Log & VPBank Advisory"]
        H4 --> L1[(Ghi Audit Log bất biến)]
        T5 --> L2[Phân tích sức khỏe Merchant & Đề xuất kênh VPBank]
    end
```

**Điểm cải tiến của To-be:**
- **Tự động 100%** khâu tính toán tiền & ngày hạn → **0% báo động giả** cho đơn `IN_TRANSIT`.
- **An toàn tuyệt đối (BR-01, BR-03):** Agent chỉ đề xuất kèm bằng chứng; con người giữ toàn quyền **Approve/Reject** và ghi **Audit Log**.
