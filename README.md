# On The Rocks POS

App bán hàng cài được trên Android, iPhone và iPad (PWA), dùng chung Google Sheet với bản web OTR.

- `config.js`: địa chỉ web app của script OTR.
- `sw.js`: tăng `VERSION` mỗi lần đổi giao diện, để máy đã cài nhận bản mới.
- `apps-script/gateway.js`: cổng kết nối, nằm ở tệp `app-gateway.gs` riêng trong script. Không thay `doGet` và không có hàm cài đặt nào.

Không đưa dữ liệu bán hàng, mã PIN hay Script Properties vào repo này.
