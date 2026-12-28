# MindMap Studio

Trang sơ đồ tư duy cá nhân để học và ôn tập. Chạy hoàn toàn trong trình duyệt, không có máy chủ riêng.

**Kho này chỉ chứa mã trang.** Sơ đồ, ghi chú và ảnh nằm trong trình duyệt và Google Drive của người dùng. Không đưa tệp `.mindmap.json` hay `.library.json` vào đây.

Trước khi đẩy bản mới lên: `node tests/version.mjs` (gắn số hiệu phiên bản để trình duyệt không dùng lại mã cũ).

## Các phần
- `core.js`: đọc Markdown và khối `MINDMAP_UPDATE_V1`, bố cục, gộp ba chiều, lịch ôn L0–L5
- `drive.js`: đồng bộ Google Drive, quyền `drive.file`
- `stickers.js`: bộ sticker; mỗi nhánh lưu `icons` (mã sticker) và `task` (`todo`, `done`)
- `store.js`: lưu trong IndexedDB
- `app.js`, `app.css`, `index.html`: giao diện
- `sw.js`: mở được khi mất mạng

## Tệp trên Drive
- `<tên>.mindmap.json`: sơ đồ đầy đủ, cùng định dạng với bản cũ (`schemaVersion` 1)
- `<tên>.cay.json`: cây gọn không ảnh, có `revision`, KID và mã nhánh, để Claude đọc; trang tự ghi lại, không sửa tay
- thư mục `Ghi âm`: mỗi bản ghi một tệp; sơ đồ chỉ giữ đường dẫn
- `MindMap Studio - Tiến độ ôn tập.json`: mức nhớ và lịch ôn

## Khối nhập
Ngoài `KID:` và `Nguồn: [nhãn](url)`, ghi chú nhận thêm cặp `> Hỏi: …` và `> Đáp: …` để làm thẻ ôn.
- Tình huống trên một dòng: `> Ca: … | Hỏi: … | Đáp: … | Thêm: … | Hỏi: … | Đáp: …`
- Đường nối: `> Nối: gây ra → <KID, mã nhánh hoặc tên nhánh>`, đích có thể ở sơ đồ khác. Lưu ở `links` của nhánh nguồn.

Khi nhập có ba lựa chọn cho nhánh đã có ghi chú:
- **Bổ sung**: chỉ thêm, không đổi gì đã có.
- **Đính chính**: thay ghi chú; thay `Đáp` của câu trùng câu hỏi; thay `Ca` trùng dữ kiện mở đầu; chuyển `Nguồn` cùng nhãn, cùng tài liệu sang điểm đánh dấu mới; đổi tên nhánh cùng KID dưới cùng cha. Ghi chú mở đầu bằng `Bổ sung (ngày)` thì nối thêm. Câu hỏi bị viết lại thì thêm câu mới và báo câu cũ vẫn còn. Xem trước hiện đủ cũ và mới.
- **Giữ**: chỉ thêm link và nhánh.

Nhập tệp JSON trùng mã sơ đồ là gộp hai bản, không phải đính chính: câu hỏi có hai đáp án khác nhau được giữ thành hai câu, câu sau ghi "(bản khác)".

## Kiểm thử
```
node --test tests/core.test.mjs
node tests/e2e.mjs            # cần Playwright; Drive được giả lập
```
