# On The Rocks POS

App bán hàng cài được trên Android, iPhone và iPad (PWA), dùng chung Google Sheet với bản web OTR.

- `config.js`: địa chỉ web app của script OTR.
- `theme.js`: chọn giao diện sáng, tối trước khi vẽ. `fonts/`: chữ tiêu đề đã cắt gọn (giấy phép OFL). `splash/`: màn hình chờ khi mở app trên iPhone, iPad.
- `sw.js`: tăng `VERSION` mỗi lần đổi giao diện, để máy đã cài nhận bản mới.
- `apps-script/gateway.js`: cổng kết nối, nằm ở tệp `app-gateway.gs` riêng trong script. Bản web cũ đã tắt, `doGet` chỉ còn một dòng chữ. Không có hàm cài đặt nào.
- Báo cáo ngày cũ: app gửi `report` kèm `day`, `dayReport_` trong cổng chỉ đọc, không tạo dòng mới.
- Tên khách: app gửi `customer` (tối đa 60 ký tự, có thể trống) khi lưu hoặc thu tiền. `Mã.gs` ghi vào cột U `Customer` của bảng Orders, đừng xóa cột này.
- `apps-script/cash-balance.js`: tiền đầu ngày, cuối ngày (cột I:S của Daily_Reports), nằm ở tệp `cash-balance.gs` riêng trong script.

Không đưa dữ liệu bán hàng, mã PIN hay Script Properties vào repo này.
