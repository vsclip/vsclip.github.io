// Trang hiện trong VS Code, kèm mã QR để iPhone quét một lần.
const qrcode = require('./media/qrcode');

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function setupPage(code, server) {
  const qr = qrcode(0, 'M');
  qr.addData('phoneclip:' + code); // không phải link hay chữ trơn, để Camera không đem đi tìm trên web
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 7, margin: 28, scalable: false });
  return `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  body { max-width: 640px; margin: 24px auto; padding: 0 16px; line-height: 1.6; font-size: 14px; }
  .qr { background: #fff; display: inline-block; line-height: 0; }
  code { font-size: 15px; user-select: all; overflow-wrap: anywhere; }
  li { margin: 6px 0; }
</style></head><body>
<h1>Thiết lập iPhone</h1>
<ol>
  <li>Trên iPhone, chạy phím tắt <b>Phone Clip QR</b> rồi quét mã này. Đừng quét bằng app Camera.</li>
  <li>Sao chép một đoạn chữ, chạy phím tắt <b>Phone Clip</b> rồi chọn Cho phép nếu được hỏi.</li>
  <li>Quét xong thì đóng trang này.</li>
</ol>
<div class="qr">${svg}</div>
<p>Cài thêm máy khác thì nhập mã này: <code>${esc(code.match(/.{1,5}/g).join('-'))}</code></p>
<p>Ai có mã hoặc ảnh QR này đều đọc được nội dung bạn gửi. Đừng chụp màn hình gửi cho người khác.</p>
<p>Nội dung được mã hóa trên iPhone trước khi gửi qua ${esc(new URL(server).host)}, và chỉ mở được bằng mã này.</p>
</body></html>`;
}

module.exports = { setupPage };
