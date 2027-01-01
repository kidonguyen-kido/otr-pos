# On The Rocks POS

App bán hàng cài được trên Android, iPhone và iPad (PWA), dùng chung Google Sheet với bản web OTR.

- `config.js`: địa chỉ web app của script OTR.
- `theme.js`: chọn giao diện sáng, tối trước khi vẽ. `fonts/`: chữ tiêu đề đã cắt gọn (giấy phép OFL). `splash/`: màn hình chờ khi mở app trên iPhone, iPad.
- `sw.js`: tăng `VERSION` mỗi lần đổi giao diện, để máy đã cài nhận bản mới.
- `apps-script/gateway.js`: cổng kết nối, nằm ở tệp `app-gateway.gs` riêng trong script. Bản web cũ đã tắt, `doGet` chỉ còn một dòng chữ. Không có hàm cài đặt nào.
- Đơn đang làm (v1.1.0): màn hình Sales hiện đơn chưa xong của mọi máy, không có tiền. `making` đọc danh sách, `made` ghi dấu tích vào thuộc tính `made` của script (không ghi vào sheet, sang ca mới thì trống), `pulse` cho các máy biết có gì mới. `itemSign` trong `app.js` và `itemSign_` trong `gateway.js` phải giống nhau.
- Báo cáo ngày cũ: app gửi `report` kèm `day`, `dayReport_` trong cổng chỉ đọc, không tạo dòng mới.
- Tên khách: app gửi `customer` (tối đa 60 ký tự, có thể trống) khi lưu hoặc thu tiền. `Mã.gs` ghi vào cột U `Customer` của bảng Orders, đừng xóa cột này.
- Tùy chọn theo nhóm món (v1.2.1): quản lý ở Menu > Categories, mỗi nhóm một dòng `menuOptions` trong bảng Settings. Tên tùy chọn nằm trong `pref`, đơn giá đã cộng tùy chọn. Máy chủ tính lại giá ở `priced_` và `pricedEdit_` trong cổng, `Mã.gs` gọi hai hàm này khi ghi đơn và khi sửa bill.
- Từ v1.2.1 chỉ đếm tiền mặt lúc chốt ca, số dư ngân hàng không còn được điền.
- `apps-script/cash-balance.js`: tiền đầu ngày, cuối ngày (cột I:S của Daily_Reports), nằm ở tệp `cash-balance.gs` riêng trong script.

Không đưa dữ liệu bán hàng, mã PIN hay Script Properties vào repo này.
- Từ v1.2.2: cổng chỉ đọc 400 dòng cuối của bảng đơn và bảng món cộng với những dòng cũ cần tìm (`near_` trong `apps-script/gateway.js`). Chốt ca, hủy, hoàn, xóa bill vẫn đọc đủ.
- Danh sách máy đang dùng (Settings > Devices): app gọi `beat`, máy chủ giữ mỗi máy một thuộc tính `dev.<mã máy>`, bỏ sau 7 ngày không thấy.
- Tiền đầu ngày sửa được một lần mỗi ngày bán hàng (`fixOpening`), lần sửa nằm trong thuộc tính `openFix` và ghi chú của ô.
- Ca tự đóng lúc 02:00: `Mã.gs` gọi `autoSlip_` trong cổng ngay sau khi ghi dòng chốt. Tiền cuối ngày là số tính ra, không phải số đếm; `autoCheck_` tự kiểm số và ghi vào phiếu.
