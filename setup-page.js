// Trang hướng dẫn hiện trong VS Code, kèm mã QR chứa địa chỉ kênh.
const qrcode = require('./media/qrcode');

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function setupPage(address) {
  const qr = qrcode(0, 'M');
  qr.addData(address);
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 6, margin: 24, scalable: false });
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
<p>Mã của bạn: <code>${esc(address.split('/').pop().replace(/^clip-/, ''))}</code> (nhập mã này khi cài ở máy khác)</p>
<p>Địa chỉ kênh:</p>
<p><code>${esc(address)}</code></p>
<div class="qr">${svg}</div>
<p>Địa chỉ này là chìa khóa: ai biết đều gửi và đọc được. Đừng chụp màn hình gửi cho người khác.</p>
<p>Nội dung đi qua server ${esc(new URL(address).host)} và được lưu tạm ở đó vài giờ. Đừng gửi mật khẩu hay mã OTP.</p>
<h2>1. Lấy địa chỉ sang iPhone</h2>
<p>Mở Camera, quét mã QR, nhấn giữ đường link hiện ra rồi chọn sao chép.</p>
<h2>2. Tạo phím tắt</h2>
<p>Mở app Phím tắt (Shortcuts), bấm +, thêm lần lượt 3 tác vụ:</p>
<ol>
  <li><b>Lấy bảng nhớ tạm</b> (Get Clipboard)</li>
  <li><b>Văn bản</b> (Text): trong ô chỉ chèn biến Bảng nhớ tạm (Clipboard)</li>
  <li><b>Lấy nội dung của URL</b> (Get Contents of URL): dán địa chỉ kênh, mở phần chi tiết rồi chọn
    <ul>
      <li>Phương thức (Method): <b>POST</b></li>
      <li>Nội dung yêu cầu (Request Body): <b>Tệp (File)</b>, chọn biến <b>Văn bản (Text)</b> ở bước 2</li>
    </ul>
  </li>
</ol>
<h2>3. Gán vào mặt lưng iPhone</h2>
<p>Cài đặt &gt; Trợ năng &gt; Cảm ứng &gt; Chạm vào mặt sau (Back Tap) &gt; Chạm hai lần, chọn phím tắt vừa tạo.</p>
</body></html>`;
}

module.exports = { setupPage };
