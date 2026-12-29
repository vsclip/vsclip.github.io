// Một mã bí mật sinh ra hai thứ: tên kênh (ai xem mạng cũng thấy) và chìa khóa (không bao giờ gửi đi).
const crypto = require('crypto');
const nacl = require('./media/nacl.min.js');

const ABC = 'abcdefghjkmnpqrstuvwxyz23456789'; // bỏ các chữ dễ nhìn nhầm (0 o 1 l i)
const LENGTH = 26; // khoảng 128 bit, không dò được
const MAX_AGE_MS = 10 * 60 * 1000;

const randomCode = () => Array.from({ length: LENGTH }, () => ABC[crypto.randomInt(ABC.length)]).join('');
const isCode = (s) => s.length === LENGTH && [...s].every((c) => ABC.includes(c));

// Phím tắt trên iPhone tính y hệt hai dòng này, sửa thì phải sửa cả hai nơi
const topicOf = (code) => crypto.createHash('sha256').update('phone-clip topic ' + code).digest('hex');
const keyOf = (code) => new Uint8Array(crypto.createHash('sha512').update('phone-clip key ' + code).digest().subarray(0, 32));

// Mở gói do iPhone khóa. Sai chìa, bị sửa, quá cũ hoặc gửi lại đều bị từ chối.
class Opener {
  constructor(code) {
    this.key = keyOf(code);
    this.seen = new Map();
  }

  open(msg, now = Date.now()) {
    if (!msg.startsWith('e1:')) throw new Error('Bỏ qua một tin không được mã hóa.');
    const raw = new Uint8Array(Buffer.from(msg.slice(3).trim(), 'base64'));
    const nonce = raw.subarray(0, 24);
    const plain = raw.length > 40 && nacl.secretbox.open(raw.subarray(24), nonce, this.key);
    if (!plain) throw new Error('Không mở được tin. Hãy quét lại mã QR bằng iPhone.');
    const { t, s } = JSON.parse(Buffer.from(plain).toString('utf8'));
    if (!(Math.abs(now - t) <= MAX_AGE_MS)) throw new Error('Bỏ qua một tin quá cũ. Nếu bạn vừa gửi thì kiểm tra giờ của hai máy.');
    for (const [n, at] of this.seen) if (now - at > 2 * MAX_AGE_MS) this.seen.delete(n);
    const id = Buffer.from(nonce).toString('hex');
    if (this.seen.has(id)) throw new Error('Bỏ qua một tin bị gửi lại.');
    this.seen.set(id, now);
    return s;
  }
}

module.exports = { LENGTH, randomCode, isCode, topicOf, keyOf, Opener };
