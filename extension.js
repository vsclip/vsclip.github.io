const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Receiver } = require('./receiver');
const { setupPage } = require('./setup-page');
const { LENGTH, randomCode, isCode, topicOf, Opener } = require('./secret');

// Mã bí mật nằm trong file này. Máy nào nhập cùng mã thì cùng nhận từ một iPhone.
const CODE_FILE = path.join(os.homedir(), '.phone-clip');
let receiver, statusBar, panel, current, asking;
let history = [];

const config = () => vscode.workspace.getConfiguration('phoneClip');
const server = () => config().get('server').replace(/\/+$/, '');

// Có "key:" ở đầu để bản cũ (trước 0.5.0) không đọc nhầm mã thành tên kênh rồi gửi nó lên mạng
function readCode() {
  try {
    const s = fs.readFileSync(CODE_FILE, 'utf8').trim();
    return s.startsWith('key:') && isCode(s.slice(4)) ? s.slice(4) : null;
  } catch { return null; }
}

const saveCode = (code) => fs.writeFileSync(CODE_FILE, 'key:' + code, { mode: 0o600 });

// Người dùng gõ sao cũng được: chữ hoa, dấu cách, gạch nối
const cleanCode = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// Hộp nhập mã. Tự hiện sau khi cài, hoặc mở bằng lệnh "Phone Clip: Nhập mã".
async function askCode() {
  if (asking) return;
  asking = new vscode.CancellationTokenSource();
  const old = readCode();
  try {
    const typed = await vscode.window.showInputBox({
      title: 'Phone Clip',
      prompt: old ? `Nhập mã mới gồm ${LENGTH} ký tự.` : `Để trống rồi Enter để tạo mã. Đã có mã ở máy khác thì nhập vào đây (${LENGTH} ký tự).`,
      ignoreFocusOut: true,
      validateInput: (s) => {
        const code = cleanCode(s);
        if (isCode(code) || (!code && !old)) return null;
        return code.length === LENGTH ? 'Mã không có các ký tự 0 o 1 l i.' : `Mã phải có ${LENGTH} ký tự (đang có ${code.length}).`;
      },
    }, asking.token);
    if (typed === undefined) return;
    const code = cleanCode(typed);
    saveCode(code || randomCode());
    connect();
    if (!code) openSetup(); // mã mới tạo thì iPhone chưa biết, mở luôn trang hướng dẫn
  } finally {
    asking = null;
  }
}

function showNoCode() {
  statusBar.text = '$(key) Phone Clip: nhập mã';
  statusBar.tooltip = 'Bấm để nhập mã.';
  statusBar.command = 'vsclip.setCode';
  statusBar.show();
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
  const code = current = readCode();
  if (!code) return showNoCode();
  if (asking) asking.cancel(); // mã vừa được nhập ở cửa sổ khác
  statusBar.hide(); // có mã rồi thì chạy ngầm, không hiện gì
  const opener = new Opener(code);
  receiver = new Receiver({
    server: server(),
    channel: topicOf(code),
    onText: (msg) => onText(msg === null ? null : opener.open(msg)),
    onStatus: () => {},
    onError: (err) => vscode.window.showWarningMessage('Phone Clip: ' + err.message),
  });
  receiver.start();
  if (panel) panel.webview.html = setupPage(code, server());
}

function openSetup() {
  const code = readCode();
  if (!code) return askCode();
  if (!panel) {
    panel = vscode.window.createWebviewPanel('phoneClip', 'Phone Clip', vscode.ViewColumn.Active, {});
    panel.onDidDispose(() => { panel = undefined; });
  }
  panel.webview.html = setupPage(code, server());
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

async function newCode() {
  const ok = await vscode.window.showWarningMessage(
    'Đổi mã thì iPhone phải quét lại mã QR, các máy khác phải nhập mã mới.',
    { modal: true },
    'Đổi mã'
  );
  if (!ok) return;
  saveCode(randomCode());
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
    vscode.commands.registerCommand('vsclip.setup', openSetup),
    vscode.commands.registerCommand('vsclip.setCode', askCode),
    vscode.commands.registerCommand('vsclip.history', openHistory),
    vscode.commands.registerCommand('vsclip.newChannel', newCode),
    vscode.window.onDidChangeWindowState(askOnce),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('phoneClip.server')) connect(); }),
    { dispose: () => { fs.unwatchFile(CODE_FILE); if (receiver) receiver.stop(); } }
  );

  connect();
  askOnce();
  // Đổi mã ở cửa sổ khác thì tự nối lại
  fs.watchFile(CODE_FILE, { interval: 2000 }, (now) => {
    if (now.mtimeMs === 0) {
      if (!current) return; // chưa từng nhập mã
      // file bị xóa, tức là vừa chạy lệnh gỡ: ngừng nhận ngay
      if (receiver) receiver.stop();
      current = null;
      statusBar.hide();
      return;
    }
    const code = readCode();
    if (code && code !== current) connect();
  });
}

module.exports = { activate, deactivate() {} };
