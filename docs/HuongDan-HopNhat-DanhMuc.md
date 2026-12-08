# Hướng dẫn hợp nhất 3 file danh mục trong Excel

Mục tiêu: gộp 3 file của khoa thành **1 file** để tải lên app (Khác → **Danh mục chung** → "Tải file danh mục"). Thuốc thiếu thông tin thì ô để **trống**, và app cũng hiện ô trống (dấu "—").

| File | Cột dùng | Khóa nối |
| --- | --- | --- |
| A. Danh mục đầy đủ (bảng chính) | Mã thuốc, Tên thuốc, Đơn vị tính, Đã có mã QR | Mã thuốc = Mã OH |
| B. Bảng giá | Giá ngoại trú (gồm VAT), Tỉ lệ VAT, Giá ngoại trú (chưa VAT), Ghi chú | Mã OH / OH Code |
| C. Mã SAP ↔ OH | Material Number in SAP | Old Material Number OH |

Bảng chính là **A** vì A có đủ mọi thuốc. Thuốc chỉ có trong A mà không có trong B thì không có giá, và chỉ vào Danh mục thuốc vay.

## Bước 1 – Đưa 3 file vào 1 workbook

1. Mở file A, rồi lưu thành tên mới, VD `Danh-muc-hop-nhat.xlsx`.
2. Mở file B, nhấp chuột phải vào tên sheet → **Move or Copy…** → chọn `Danh-muc-hop-nhat.xlsx`, tick **Create a copy**. Đổi tên sheet thành `Gia`.
3. Làm tương tự với file C, đổi tên sheet thành `SAP`.
4. Đổi tên sheet của file A thành `DanhMuc`.

> Nếu tiêu đề nằm ở dòng 2–3 (VD tiêu đề song ngữ), các công thức dưới vẫn chạy. Chỉ cần sửa số dòng trong vùng `Gia!$A:$A`… cho khớp, hoặc để nguyên cả cột như dưới.

## Bước 2 – Dựng bảng kết quả (sheet `DanhMuc`)

Sắp lại tiêu đề **dòng 1** đúng như sau (app đọc theo tên cột, thứ tự không bắt buộc, nhưng giữ thế này cho dễ soát):

| A | B | C | D | E | F | G | H | I | J |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mã OH | Mã SAP | Tên thuốc | Đơn vị tính | Nhóm hàng | Giá ngoại trú (gồm VAT) | Tỉ lệ VAT | Giá ngoại trú (chưa VAT) | Đã có mã QR | Ghi chú |

- Cột A, C, D, I lấy thẳng từ file A: Mã thuốc → đổi tiêu đề thành **Mã OH**, Tên thuốc, Đơn vị tính, Đã có mã QR.
- Cột **Nhóm hàng** có thể để trống: app tự xếp nhóm theo tiền tố mã OH (`AA.` Thuốc · `AC.` TPCN · `AE.` Vật tư · `AD.` / `AG.` Khác).

## Bước 3 – Công thức (gõ ở dòng 2 rồi kéo xuống hết)

Trong sheet `Gia`, giả sử **cột A = Mã OH**. Trong sheet `SAP`, giả sử **cột C = Old Material Number OH** và **cột B = Material Number in SAP**. Nếu cột thực tế khác thì đổi chữ cột cho khớp.

**Mã SAP (B2):**

```
=IFERROR(XLOOKUP(TRIM(A2), TRIM(SAP!$C:$C), SAP!$B:$B), "")
```

**Giá gồm VAT (F2):** thay `G` bằng cột "Giá ngoại trú (gồm VAT)" trong sheet `Gia`.

```
=IFERROR(XLOOKUP(TRIM(A2), TRIM(Gia!$A:$A), Gia!$G:$G), "")
```

**Tỉ lệ VAT (G2), Giá chưa VAT (H2), Ghi chú (J2):** dùng cùng công thức, chỉ đổi cột trả về (`Gia!$E:$E`, `Gia!$F:$F`, `Gia!$H:$H`…).

Giải thích:

- `XLOOKUP` tìm Mã OH của dòng này trong file kia và lấy ô cùng hàng.
- `TRIM` bỏ dấu cách thừa, để mã gõ dư dấu cách vẫn khớp.
- `IFERROR(…, "")` → **không tìm thấy thì để trống** (đây là "null"). App đọc ô trống là "chưa có", hiện "—".
- Excel cũ (2016 trở về trước) không có XLOOKUP. Khi đó dùng `=IFERROR(INDEX(Gia!$G:$G, MATCH(A2, Gia!$A:$A, 0)), "")`.

> XLOOKUP trả về **0** khi ô nguồn trống. Muốn ô vẫn trống thì bọc thêm: `=LET(v, XLOOKUP(…), IF(v="", "", v))`.

## Bước 4 – Soát lỗi nhanh

1. **Mã OH trùng:** chọn cột A → Home → Conditional Formatting → Highlight Duplicates. Mỗi mã chỉ nên có 1 dòng (app giữ dòng đầu, báo dòng sau).
2. **Thuốc có giá nhưng không có trong danh mục đầy đủ:** trong sheet `Gia`, thêm cột `=ISNA(MATCH(A2, DanhMuc!$A:$A, 0))`. Dòng ra `TRUE` thì dán thêm vào cuối `DanhMuc`.
3. **Thuốc thiếu Mã SAP:** lọc cột B = trống. Có thể để vậy; app vẫn nhận và dùng Mã OH làm mã SAP khi xuất file điều chuyển.

## Bước 5 – Chốt giá trị rồi lưu

1. Chọn toàn bộ sheet `DanhMuc` → Copy → **Paste Special → Values**. Làm vậy để công thức thành giá trị và không còn phụ thuộc 2 sheet kia.
2. Xóa sheet `Gia` và `SAP` (không bắt buộc, nhưng file nhẹ hơn).
3. Lưu `.xlsx`. **Không** đưa file này vào git hay thư mục `app/` (dữ liệu thật).

## Bước 6 – Tải lên app

Khác → **Danh mục chung** → **Tải file danh mục** → chọn file. Hộp xem trước ghi rõ:

- **Danh mục thuốc vay**: mọi thuốc (Mã OH · Tên · ĐVT · Mã SAP).
- **Danh mục hàng bán lẻ**: chỉ thuốc **có giá** (thuốc chưa có giá bị bỏ qua và được báo số lượng).
- Các cột không lưu (VAT, giá chưa VAT, QR, Ghi chú…).

Muốn lấy mẫu đúng tên cột thì bấm **File mẫu** trên cùng màn đó.
