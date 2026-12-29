const vscode = require('vscode');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Receiver } = require('./receiver');
const { setupPage } = require('./setup-page');

// Mã kênh nằm trong file này. Máy nào nhập cùng mã thì cùng nhận từ một iPhone.
const CHANNEL_FILE = path.join(os.homedir(), '.phone-clip');
let receiver, statusBar, panel, current, asking;
let history = [];

const config = () => vscode.workspace.getConfiguration('phoneClip');
const server = () => config().get('server').replace(/\/+$/, '');

// Mã kênh là chìa khóa: 8 ký tự ngẫu nhiên, bỏ các chữ dễ nhìn nhầm (0 o 1 l i)
function randomChannel() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return 'clip-' + Array.from({ length: 8 }, () => abc[crypto.randomInt(abc.length)]).join('');
}

function readChannel() {
  try {
    const s = fs.readFileSync(CHANNEL_FILE, 'utf8').trim();
    return /^[-_A-Za-z0-9]{10,64}$/.test(s) ? s : null;
  } catch { return null; }
}

const saveChannel = (channel) => fs.writeFileSync(CHANNEL_FILE, channel, { mode: 0o600 });

// Người dùng gõ sao cũng được: chữ hoa, dấu cách, có hay không có "clip-" ở đầu
const cleanCode = (s) => s.toLowerCase().replace(/^\s*clip-/, '').replace(/[^a-z0-9]/g, '');

// Hộp nhập mã. Tự hiện sau khi cài, hoặc mở bằng lệnh "Phone Clip: Nhập mã".
async function askCode() {
  if (asking) return;
  asking = new vscode.CancellationTokenSource();
  const old = readChannel();
  try {
    const typed = await vscode.window.showInputBox({
      title: 'Phone Clip',
      prompt: old ? 'Nhập mã mới gồm 8 chữ hoặc số.' : 'Nhập mã gồm 8 chữ hoặc số. Chưa có mã thì để trống rồi Enter để tạo mã.',
      ignoreFocusOut: true,
      validateInput: (s) => {
        const n = cleanCode(s).length;
        return n === 8 || (n === 0 && !old) ? null : `Mã phải có 8 chữ hoặc số (đang có ${n}).`;
      },
    }, asking.token);
    if (typed === undefined) return;
    const code = cleanCode(typed);
    saveChannel(code ? 'clip-' + code : randomChannel());
    connect();
    if (!code) openSetup(); // mã mới tạo thì iPhone chưa biết, mở luôn trang hướng dẫn
  } finally {
    asking = null;
  }
}

function showNoCode() {
  statusBar.text = '$(key) Phone Clip: nhập mã';
  statusBar.tooltip = 'Bấm để nhập mã.';
  statusBar.command = 'phoneClip.setCode';
  statusBar.show();
}

function showStatus(state) {
  const icon = { online: '$(device-mobile)', connecting: '$(sync~spin)', offline: '$(debug-disconnect)' }[state];
  const note = { online: 'sẵn sàng nhận', connecting: 'đang kết nối', offline: 'mất kết nối, đang thử lại' }[state];
  statusBar.text = icon + ' Phone Clip';
  statusBar.tooltip = 'Phone Clip: ' + note + '. Bấm để xem cách thiết lập iPhone.';
  statusBar.command = 'phoneClip.setup';
}

// ===== Muốn đổi cách xử lý văn bản nhận được thì sửa hàm này =====
async function onText(text) {
  if (text === null) {
    vscode.window.setStatusBarMessage('$(warning) iPhone gửi clipboard rỗng', 4000);
    return;
  }
  await vscode.env.clipboard.writeText(text);

  const size = config().get('historySize');
  history = [{ text, time: new Date() }, ...history].slice(0, size);

  // Mở nhiều cửa sổ VS Code thì chỉ cửa sổ đang dùng mới chèn
  const editor = vscode.window.activeTextEditor;
  if (config().get('insertAtCursor') && editor && vscode.window.state.focused) {
    await editor.edit((e) => editor.selections.forEach((s) => e.replace(s, text)));
  }
}

function connect() {
  if (receiver) receiver.stop();
  const channel = current = readChannel();
  if (!channel) return showNoCode();
  if (asking) asking.cancel(); // mã vừa được nhập ở cửa sổ khác
  statusBar.show();
  receiver = new Receiver({
    server: server(),
    channel,
    onText,
    onStatus: showStatus,
    onError: (err) => vscode.window.showWarningMessage('Phone Clip: ' + err.message),
  });
  receiver.start();
  if (panel) panel.webview.html = setupPage(`${server()}/${channel}`);
}

function openSetup() {
  const channel = readChannel();
  if (!channel) return askCode();
  if (!panel) {
    panel = vscode.window.createWebviewPanel('phoneClip', 'Phone Clip', vscode.ViewColumn.Active, {});
    panel.onDidDispose(() => { panel = undefined; });
  }
  panel.webview.html = setupPage(`${server()}/${channel}`);
  panel.reveal();
}

async function openHistory() {
  if (!history.length) return vscode.window.showInformationMessage('Phone Clip: chưa nhận đoạn nào.');
  const picked = await vscode.window.showQuickPick(
    history.map((h) => ({
      label: h.text.replace(/\s+/g, ' ').trim().slice(0, 80) || '(khoảng trắng)',
      description: h.time.toLocaleTimeString('vi-VN'),
      text: h.text,
    })),
    { placeHolder: 'Chọn một đoạn để đưa lại vào clipboard' }
  );
  if (picked) await vscode.env.clipboard.writeText(picked.text);
}

async function newChannel() {
  const ok = await vscode.window.showWarningMessage(
    'Đổi kênh thì phím tắt trên iPhone và các máy khác sẽ ngừng chạy cho đến khi bạn sửa lại địa chỉ.',
    { modal: true },
    'Đổi kênh'
  );
  if (!ok) return;
  saveChannel(randomChannel());
  connect();
  openSetup();
}

function activate(context) {
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right);

  // Mở nhiều cửa sổ thì chỉ cửa sổ đang dùng hỏi mã, và chỉ tự hỏi một lần
  let asked = false;
  const askOnce = () => {
    if (asked || current || !vscode.window.state.focused) return;
    asked = true;
    askCode();
  };

  context.subscriptions.push(
    statusBar,
    vscode.commands.registerCommand('phoneClip.setup', openSetup),
    vscode.commands.registerCommand('phoneClip.setCode', askCode),
    vscode.commands.registerCommand('phoneClip.history', openHistory),
    vscode.commands.registerCommand('phoneClip.newChannel', newChannel),
    vscode.window.onDidChangeWindowState(askOnce),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('phoneClip.server')) connect(); }),
    { dispose: () => { fs.unwatchFile(CHANNEL_FILE); if (receiver) receiver.stop(); } }
  );

  connect();
  askOnce();
  // Đổi mã ở cửa sổ khác thì tự nối sang kênh mới
  fs.watchFile(CHANNEL_FILE, { interval: 2000 }, (now) => {
    if (now.mtimeMs === 0) {
      if (!current) return; // chưa từng nhập mã
      // file bị xóa, tức là vừa chạy lệnh gỡ: ngừng nhận ngay
      if (receiver) receiver.stop();
      current = null;
      statusBar.hide();
      return;
    }
    const channel = readChannel();
    if (channel && channel !== current) connect();
  });
}

module.exports = { activate, deactivate() {} };
