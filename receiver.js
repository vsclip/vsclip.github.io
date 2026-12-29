// Phần nhận tin từ ntfy. Không phụ thuộc VS Code nên chạy thử riêng được.
const https = require('https');
const http = require('http');

const MAX_BYTES = 2 * 1024 * 1024; // bỏ qua văn bản lớn hơn 2 MB
const SILENCE_MS = 120 * 1000;     // ntfy gửi tín hiệu ~45 giây/lần; im quá 2 phút là mất mạng

const clientFor = (url) => (url.startsWith('http:') ? http : https);

function download(url) {
  return new Promise((resolve, reject) => {
    const req = clientFor(url).get(url, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        const hint = res.statusCode === 404 ? '. Nếu phím tắt có header Cache = no thì hãy bỏ đi' : '';
        return reject(new Error('Không tải được văn bản dài: HTTP ' + res.statusCode + hint));
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_BYTES) return req.destroy(new Error('Văn bản quá lớn'));
        chunks.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    req.setTimeout(20000, () => req.destroy(new Error('Tải văn bản dài quá lâu')));
    req.on('error', reject);
  });
}

// Đổi một tin của ntfy thành văn bản. Trả về null nếu iPhone gửi rỗng.
async function textOf(msg, server) {
  const file = msg.attachment;
  if (file) {
    if (new URL(file.url).origin !== new URL(server).origin) throw new Error('File không đến từ server đã chọn');
    if (!/^text\//.test(file.type || '')) throw new Error('Chỉ nhận văn bản, không nhận ' + (file.type || 'file lạ'));
    if (file.size > MAX_BYTES) throw new Error('Văn bản quá lớn');
    return download(file.url);
  }
  // ntfy tự điền chữ "triggered" khi nội dung gửi lên trống
  if (!msg.message || msg.message === 'triggered') return null;
  return msg.message;
}

// Giữ một kết nối luôn mở tới kênh, tự nối lại khi rớt mạng.
class Receiver {
  constructor({ server, channel, onText, onStatus, onError }) {
    Object.assign(this, { server, channel, onText, onStatus, onError });
    this.stopped = false;
    this.retry = 0;
    this.queue = Promise.resolve(); // xử lý lần lượt để đúng thứ tự
  }

  start() {
    this.onStatus('connecting');
    const url = `${this.server}/${this.channel}/json`;
    let done = false;
    const again = () => {
      if (done || this.stopped) return;
      done = true;
      clearTimeout(this.watchdog);
      this.onStatus('offline');
      const wait = Math.min(30000, 1000 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.start(), wait);
    };
    const alive = () => {
      clearTimeout(this.watchdog);
      this.watchdog = setTimeout(() => this.req.destroy(), SILENCE_MS);
    };

    this.req = clientFor(url).get(url, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        this.req.destroy();
        return again();
      }
      res.setEncoding('utf8');
      let buffer = '';
      res.on('data', (chunk) => {
        alive();
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) if (line.trim()) this.handle(line);
      });
      res.on('end', again);
      res.on('close', again);
      res.on('error', again);
    });
    this.req.on('error', again);
    this.req.on('close', again);
    alive();
  }

  handle(line) {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    if (msg.event === 'open') {
      this.retry = 0;
      this.onStatus('online');
    }
    if (msg.event !== 'message') return;
    this.queue = this.queue
      .then(() => textOf(msg, this.server))
      .then((text) => { if (!this.stopped) return this.onText(text); })
      .catch((err) => { this.onError(err); }); // không trả về gì, kẻo phải chờ người dùng đóng cảnh báo mới nhận tiếp
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.watchdog);
    if (this.req) this.req.destroy();
  }
}

module.exports = { Receiver };
