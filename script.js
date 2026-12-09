const STORAGE_KEY = 'cts_v1';

// Hàm băm mật khẩu một chiều theo thuật toán DJB2 (Daniel J. Bernstein)
const hashPassword = str => {
  let hash = 5381;
  for (const ch of str) {
    hash = (hash * 33 ^ ch.charCodeAt(0)) >>> 0;
  }
  return hash.toString(36);
};

// Hàm thoát ký tự HTML đặc biệt nhằm ngăn chặn lỗ hổng bảo mật XSS
const escapeHtml = str => String(str).replace(/[&<>"']/g, ch => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[ch]));

// Hàm định dạng số tiền theo chuẩn tiền tệ Việt Nam (VNĐ)
const formatCurrency = num => Number(num).toLocaleString('vi-VN') + ' ₫';

// Hàm lấy ngày hiện tại theo định dạng YYYY-MM-DD
const getToday = () => new Date().toISOString().slice(0, 10);

let appData;

function seedData() {
  return {
    users: [
      {
        u: 'admin',
        p: hashPassword('admin123'),
        name: 'Quản trị viên',
        email: 'admin@chitieu.vn',
        phone: '',
        role: 'admin',
        lock: false,
        at: getToday()
      }
    ],
    cats: [
      ...['Ăn uống', 'Tiền trọ', 'Đi lại', 'Mua sắm', 'Giải trí', 'Khác'].map(n => ({ n, t: 'chi' })),
      ...['Lương', 'Tiền gia đình', 'Làm thêm'].map(n => ({ n, t: 'thu' }))
    ],
    tx: [],
    bud: {},
    me: null
  };
}

try {
  appData = JSON.parse(localStorage.getItem(STORAGE_KEY));
} catch (e) {}

if (!appData || !appData.users) {
  appData = seedData();
}

const saveData = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
  } catch (e) {}
};

let page = 'home';
let msg2 = '';
let mode = 'login';
let err = '';
let month = getToday().slice(0, 7);
let q = '';
let fcat = '';
let editId = null;
let pend = null;
let f = { t: 'chi', c: '', a: '', d: getToday(), n: '' };
let amsg = '';

const currentUser = () => appData.users.find(u => u.u === appData.me);

function render() {
  const m = currentUser();
  const appEl = document.getElementById('app');
  if (!m) {
    appEl.innerHTML = authView();
    return;
  }
  appEl.innerHTML = `
    <header>
      <h1>💜 Quản lý chi tiêu</h1>
      <div class="row">
        <button class="g s" onclick="page='home';render()">Trang chính</button>
        <button class="g s" onclick="page='profile';msg2='';render()">Hồ sơ</button>
        <span class="av">${escapeHtml(m.name.trim().charAt(0).toUpperCase())}</span>
        <span>${escapeHtml(m.name)} ${m.role === 'admin' ? '<span class="tag">Quản trị</span>' : ''}</span>
        <button class="g s" onclick="logout()">Đăng xuất</button>
      </div>
    </header>
    <main>${page === 'profile' ? profileView(m) : m.role === 'admin' ? adminView() : userView(m)}</main>
    ${footer()}
  `;
  if (m.role !== 'admin' && page === 'home') {
    renderList();
    drawCharts();
  }
}

function authView() {
  const r = mode === 'register';
  return `
    <div class="hero">
      <h1>💜 Quản lý chi tiêu cá nhân</h1>
      <p>Ghi chép thu chi hằng ngày, đặt hạn mức theo tháng và xem biểu đồ để biết tiền của bạn đang đi đâu.</p>
      <div class="feat">
        <span>📝 Ghi thu chi</span>
        <span>🎯 Hạn mức & cảnh báo</span>
        <span>📊 Biểu đồ trực quan</span>
        <span>🔎 Tìm kiếm lịch sử</span>
      </div>
    </div>
    <div class="auth card f">
      <h2>${r ? 'Đăng ký tài khoản' : 'Đăng nhập'}</h2>
      ${r ? '<label>Họ và tên</label><input id="a_n"><label>Email</label><input id="a_e" type="email" autocomplete="email"><label>Số điện thoại</label><input id="a_t" type="tel" inputmode="tel">' : ''}
      <label>${r ? 'Tên đăng nhập' : 'Tên đăng nhập hoặc email'}</label><input id="a_u" autocomplete="username">
      <label>Mật khẩu</label><input id="a_p" type="password" autocomplete="current-password">
      ${r ? '<label>Nhập lại mật khẩu</label><input id="a_p2" type="password" autocomplete="new-password">' : ''}
      <div class="msg">${escapeHtml(err)}</div>
      <div class="row">
        <button onclick="auth()">${r ? 'Đăng ký' : 'Đăng nhập'}</button>
        <button class="g" onclick="mode='${r ? 'login' : 'register'}';err='';render()">${r ? 'Đã có tài khoản?' : 'Tạo tài khoản mới'}</button>
      </div>
      <p style="color:var(--mu);font-size:13px">Tài khoản quản trị mẫu: admin / admin123</p>
    </div>
    ${footer()}
  `;
}

function auth() {
  const u = document.getElementById('a_u').value.trim().toLowerCase();
  const p = document.getElementById('a_p').value;
  if (mode === 'register') {
    const getVal = id => document.getElementById(id).value.trim();
    const n = getVal('a_n');
    const em = getVal('a_e').toLowerCase();
    const ph = getVal('a_t').replace(/[\s.]/g, '');
    if (!n || u.length < 3 || u.includes('@') || p.length < 6) {
      err = 'Cần họ tên, tên đăng nhập ≥ 3 ký tự (không chứa @), mật khẩu ≥ 6 ký tự.';
      return render();
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      err = 'Email không hợp lệ.';
      return render();
    }
    if (!/^0\d{9}$/.test(ph)) {
      err = 'Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0.';
      return render();
    }
    if (p !== document.getElementById('a_p2').value) {
      err = 'Mật khẩu nhập lại không khớp.';
      return render();
    }
    if (appData.users.some(x => x.u === u || x.email === em)) {
      err = 'Tên đăng nhập hoặc email đã được đăng ký.';
      return render();
    }
    appData.users.push({ u, p: hashPassword(p), name: n, email: em, phone: ph, role: 'user', lock: false, at: getToday() });
    appData.me = u;
  } else {
    const x = appData.users.find(x => (x.u === u || (x.email || '') === u) && x.p === hashPassword(p));
    if (!x) {
      err = 'Sai tên đăng nhập hoặc mật khẩu.';
      return render();
    }
    if (x.lock) {
      err = 'Tài khoản đã bị khóa.';
      return render();
    }
    appData.me = x.u;
  }
  err = '';
  page = 'home';
  saveData();
  render();
}

function logout() {
  appData.me = null;
  page = 'home';
  saveData();
  render();
}

function userView(m) {
  const all = appData.tx.filter(x => x.u === m.u);
  const mt = all.filter(x => x.d.startsWith(month));
  const inc = mt.filter(x => x.t === 'thu').reduce((s, x) => s + x.a, 0);
  const exp = mt.filter(x => x.t === 'chi').reduce((s, x) => s + x.a, 0);
  const bud = appData.bud[m.u + '|' + month] || 0;
  const pct = bud ? (exp / bud) * 100 : 0;
  const warn = !bud ? '' : pct >= 100
    ? `<div class="al n">⚠ Bạn đã vượt hạn mức ${formatCurrency(exp - bud)}!</div>`
    : pct >= 80
      ? `<div class="al w">⚠ Sắp vượt hạn mức: đã dùng ${pct.toFixed(0)}%.</div>`
      : '';
  const cats = appData.cats.filter(c => c.t === f.t);

  return `
    <div class="row" style="margin-bottom:12px">
      <label style="margin:0">Tháng</label>
      <input type="month" value="${month}" onchange="month=this.value||month;render()">
    </div>
    <div class="stats">
      <div class="stat"><small>Tổng thu</small><b class="in">${formatCurrency(inc)}</b></div>
      <div class="stat"><small>Tổng chi</small><b class="out">${formatCurrency(exp)}</b></div>
      <div class="stat"><small>Số dư tháng</small><b>${formatCurrency(inc - exp)}</b></div>
    </div>
    <div class="grid">
      <div class="card f">
        <h2>Hạn mức chi tiêu tháng ${month.slice(5)}/${month.slice(0, 4)}</h2>
        <div class="row">
          <input id="bud" type="number" min="0" value="${bud || ''}" placeholder="Nhập hạn mức (₫)" style="flex:1">
          <button onclick="setBud()">Lưu</button>
        </div>
        ${bud ? `<div class="bar"><i style="width:${Math.min(pct, 100)}%;background:${pct >= 100 ? 'var(--no)' : pct >= 80 ? 'var(--wa)' : 'var(--ok)'}"></i></div><small>${formatCurrency(exp)} / ${formatCurrency(bud)} (${pct.toFixed(0)}%)</small>` : ''}
        ${warn}
      </div>
      <div class="card f">
        <h2>${editId ? 'Sửa giao dịch' : 'Thêm khoản thu / chi'}</h2>
        <div class="row">
          <select id="f_t" onchange="readForm();f.c='';render()" style="flex:1">
            <option value="chi" ${f.t === 'chi' ? 'selected' : ''}>Chi</option>
            <option value="thu" ${f.t === 'thu' ? 'selected' : ''}>Thu</option>
          </select>
          <select id="f_c" style="flex:2">
            ${cats.map(c => `<option ${f.c === c.n ? 'selected' : ''}>${escapeHtml(c.n)}</option>`).join('')}
          </select>
        </div>
        <label>Số tiền (₫)</label><input id="f_a" type="number" min="1" value="${escapeHtml(f.a)}">
        <label>Ngày</label><input id="f_d" type="date" value="${f.d}">
        <label>Ghi chú</label><input id="f_n" value="${escapeHtml(f.n)}">
        <div class="msg" id="fm"></div>
        <div class="row">
          <button onclick="saveTx()">${editId ? 'Cập nhật' : 'Thêm'}</button>
          ${editId ? '<button class="g" onclick="cancelEdit()">Hủy</button>' : ''}
        </div>
      </div>
    </div>
    <div class="grid">
      <div class="card"><h2>Chi tiêu theo nhóm</h2><canvas id="c1" width="360" height="240"></canvas></div>
      <div class="card"><h2>Thu / chi 6 tháng gần nhất</h2><canvas id="c2" width="360" height="240"></canvas></div>
    </div>
    <div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:12px">
        <h2 style="margin:0">Lịch sử giao dịch</h2>
        <span class="row">
          <button class="g s" onclick="demo(1)">Nạp dữ liệu mẫu</button>
          <button class="g s" onclick="demo(0)">Xóa dữ liệu mẫu</button>
        </span>
      </div>
      <div class="row" style="margin-bottom:8px">
        <input placeholder="Tìm theo ghi chú / nhóm..." value="${escapeHtml(q)}" oninput="q=this.value;renderList()" style="flex:1;min-width:160px">
        <select onchange="fcat=this.value;renderList()">
          <option value="">Tất cả nhóm</option>
          ${[...new Set(appData.cats.map(c => c.n))].map(n => `<option ${fcat === n ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}
        </select>
      </div>
      <div class="sc" id="list"></div>
    </div>
  `;
}

function readForm() {
  const g = id => document.getElementById(id);
  if (!g('f_t')) return;
  f = { t: g('f_t').value, c: g('f_c').value, a: g('f_a').value, d: g('f_d').value, n: g('f_n').value };
}

function setBud() {
  const v = Math.max(0, +document.getElementById('bud').value || 0);
  appData.bud[appData.me + '|' + month] = v;
  saveData();
  render();
}

function saveTx() {
  readForm();
  const a = Math.round(+f.a);
  if (!f.c || !(a > 0) || !f.d) {
    document.getElementById('fm').textContent = 'Vui lòng nhập đủ nhóm, số tiền > 0 và ngày.';
    return;
  }
  if (editId) {
    const x = appData.tx.find(x => x.id === editId);
    Object.assign(x, { t: f.t, c: f.c, a, d: f.d, n: f.n.trim() });
  } else {
    appData.tx.push({ id: Date.now(), u: appData.me, t: f.t, c: f.c, a, d: f.d, n: f.n.trim() });
  }
  month = f.d.slice(0, 7);
  editId = null;
  f = { t: f.t, c: '', a: '', d: getToday(), n: '' };
  saveData();
  render();
}

function editTx(id) {
  const x = appData.tx.find(x => x.id === id);
  editId = id;
  f = { t: x.t, c: x.c, a: x.a, d: x.d, n: x.n };
  render();
  scrollTo(0, 0);
}

function cancelEdit() {
  editId = null;
  f = { t: 'chi', c: '', a: '', d: getToday(), n: '' };
  render();
}

function delTx(id) {
  if (pend === id) {
    appData.tx = appData.tx.filter(x => x.id !== id);
    pend = null;
    saveData();
    render();
  } else {
    pend = id;
    renderList();
    setTimeout(() => {
      if (pend === id) {
        pend = null;
        renderList();
      }
    }, 3000);
  }
}

function renderList() {
  const el = document.getElementById('list');
  if (!el) return;
  const k = q.toLowerCase();
  const rows = appData.tx
    .filter(x => x.u === appData.me && (!k || (x.n + ' ' + x.c).toLowerCase().includes(k)) && (!fcat || x.c === fcat))
    .sort((a, b) => b.d.localeCompare(a.d) || b.id - a.id);

  el.innerHTML = rows.length
    ? `<table>
        <tr><th>Ngày</th><th>Nhóm</th><th>Ghi chú</th><th>Số tiền</th><th></th></tr>
        ${rows.map(x => `
          <tr>
            <td>${x.d.split('-').reverse().join('/')}</td>
            <td>${escapeHtml(x.c)}</td>
            <td>${escapeHtml(x.n)}</td>
            <td class="${x.t === 'thu' ? 'in' : 'out'}">${x.t === 'thu' ? '+' : '−'}${formatCurrency(x.a)}</td>
            <td>
              <button class="g s" onclick="editTx(${x.id})">Sửa</button>
              <button class="d s" onclick="delTx(${x.id})">${pend === x.id ? 'Chắc chắn?' : 'Xóa'}</button>
            </td>
          </tr>
        `).join('')}
      </table>`
    : '<p style="color:var(--mu)">Chưa có giao dịch nào phù hợp.</p>';
}

const CHART_COLORS = ['#8b5cf6', '#e879f9', '#f472b6', '#a78bfa', '#c084fc', '#fb7185', '#818cf8', '#d8b4fe'];

function drawCharts() {
  const cs = getComputedStyle(document.documentElement);
  const tx = cs.getPropertyValue('--tx');
  const mu = cs.getPropertyValue('--mu');
  const bd = cs.getPropertyValue('--bd');
  const mine = appData.tx.filter(x => x.u === appData.me);

  let c = document.getElementById('c1');
  let g = c.getContext('2d');
  g.clearRect(0, 0, 360, 240);
  const by = {};
  mine.filter(x => x.t === 'chi' && x.d.startsWith(month)).forEach(x => {
    by[x.c] = (by[x.c] || 0) + x.a;
  });
  const ent = Object.entries(by).sort((a, b) => b[1] - a[1]);
  const tot = ent.reduce((s, e) => s + e[1], 0);
  g.font = '13px system-ui';
  g.textBaseline = 'middle';

  if (!tot) {
    g.fillStyle = mu;
    g.textAlign = 'center';
    g.fillText('Chưa có khoản chi trong tháng này', 180, 120);
  } else {
    let st = -Math.PI / 2;
    ent.forEach((e, i) => {
      const an = (e[1] / tot) * Math.PI * 2;
      g.beginPath();
      g.arc(95, 120, 85, st, st + an);
      g.arc(95, 120, 48, st + an, st, true);
      g.closePath();
      g.fillStyle = CHART_COLORS[i % 8];
      g.fill();
      st += an;
      g.fillStyle = CHART_COLORS[i % 8];
      g.fillRect(200, 22 + i * 26, 12, 12);
      g.fillStyle = tx;
      g.textAlign = 'left';
      g.fillText(`${e[0]} ${((e[1] / tot) * 100).toFixed(0)}%`, 218, 29 + i * 26);
    });
  }

  c = document.getElementById('c2');
  g = c.getContext('2d');
  g.clearRect(0, 0, 360, 240);
  const ms = [];
  let [y, mo] = month.split('-').map(Number);
  for (let i = 0; i < 6; i++) {
    ms.unshift(y + '-' + String(mo).padStart(2, '0'));
    mo--;
    if (!mo) {
      mo = 12;
      y--;
    }
  }
  const dat = ms.map(k => ['thu', 'chi'].map(t => mine.filter(x => x.t === t && x.d.startsWith(k)).reduce((s, x) => s + x.a, 0)));
  const mx = Math.max(1, ...dat.flat());
  g.strokeStyle = bd;
  g.beginPath();
  g.moveTo(10, 200);
  g.lineTo(350, 200);
  g.stroke();

  dat.forEach((d, i) => {
    const x = 22 + i * 56;
    d.forEach((v, j) => {
      const hh = (v / mx) * 170;
      g.fillStyle = j ? '#f472b6' : '#a78bfa';
      g.fillRect(x + j * 18, 200 - hh, 16, hh);
    });
    g.fillStyle = mu;
    g.textAlign = 'center';
    g.fillText(ms[i].slice(5) + '/' + ms[i].slice(2, 4), x + 17, 215);
  });

  g.fillStyle = '#a78bfa';
  g.fillRect(10, 6, 10, 10);
  g.fillStyle = tx;
  g.textAlign = 'left';
  g.fillText('Thu', 24, 11);
  g.fillStyle = '#f472b6';
  g.fillRect(70, 6, 10, 10);
  g.fillStyle = tx;
  g.fillText('Chi', 84, 11);
}

function demo(on) {
  appData.tx = appData.tx.filter(x => !(x.u === appData.me && x.demo));
  if (on) {
    const [y0, m0] = getToday().slice(0, 7).split('-').map(Number);
    const factors = [1, 0.9, 1.1, 0.95, 1.05, 1];
    const round10k = n => Math.round(n / 10000) * 10000;
    let id = Date.now();
    for (let i = 0; i < 6; i++) {
      let y = y0;
      let mo = m0 - 5 + i;
      if (mo < 1) {
        mo += 12;
        y--;
      }
      const k = y + '-' + String(mo).padStart(2, '0');
      const fac = factors[i];
      const add = (t, c, a, day, n) => appData.tx.push({
        id: id++,
        u: appData.me,
        t,
        c,
        a: round10k(a * fac),
        d: k + '-' + String(day).padStart(2, '0'),
        n,
        demo: true
      });
      add('thu', 'Tiền gia đình', 4000000, 3, 'Gia đình gửi');
      add('thu', 'Làm thêm', 1500000, 15, 'Dạy kèm');
      add('chi', 'Tiền trọ', 1500000, 2, 'Tiền phòng');
      add('chi', 'Ăn uống', 1200000, 10, 'Ăn uống nửa đầu tháng');
      add('chi', 'Ăn uống', 800000, 22, 'Ăn uống nửa cuối tháng');
      add('chi', 'Đi lại', 350000, 12, 'Xăng xe');
      add('chi', 'Mua sắm', 600000, 18, 'Mua quần áo');
      add('chi', 'Giải trí', 300000, 25, 'Xem phim');
    }
    month = getToday().slice(0, 7);
  }
  saveData();
  render();
}

function footer() {
  return `<footer><b>💜 Quản lý chi tiêu cá nhân</b><br>Tiểu luận môn Lập trình Web · Sinh viên: Lê Thị Hồng Nhung · MSSV 231A290003 · Lớp 231A029 · Ngành Hệ thống thông tin<br>© 2026 · Dữ liệu được lưu trên trình duyệt của bạn</footer>`;
}

function profileView(m) {
  const mine = appData.tx.filter(x => x.u === m.u);
  const sumByType = t => mine.filter(x => x.t === t).reduce((s, x) => s + x.a, 0);
  return `
    <div class="grid">
      <div class="card f">
        <h2>Hồ sơ cá nhân</h2>
        <div class="row">
          <span class="av big">${escapeHtml(m.name.trim().charAt(0).toUpperCase())}</span>
          <div>
            <b>${escapeHtml(m.name)}</b><br>
            <small style="color:var(--mu)">@${escapeHtml(m.u)} · tham gia ${(m.at || '—').split('-').reverse().join('/')}</small>
          </div>
        </div>
        <label>Họ và tên</label><input id="p_n" value="${escapeHtml(m.name)}">
        <label>Email</label><input id="p_e" type="email" value="${escapeHtml(m.email || '')}">
        <label>Số điện thoại</label><input id="p_t" type="tel" value="${escapeHtml(m.phone || '')}">
        <label>Mục tiêu tài chính</label><input id="p_b" value="${escapeHtml(m.bio || '')}" placeholder="VD: tiết kiệm mua laptop">
        <div class="msg" id="pm">${escapeHtml(msg2)}</div>
        <button onclick="saveProfile()">Lưu thay đổi</button>
      </div>
      <div class="card f">
        <h2>Đổi mật khẩu</h2>
        <label>Mật khẩu hiện tại</label><input id="o_p" type="password">
        <label>Mật khẩu mới</label><input id="n_p" type="password">
        <label>Nhập lại mật khẩu mới</label><input id="n_p2" type="password">
        <div class="msg" id="pw"></div>
        <button onclick="changePw()">Đổi mật khẩu</button>
        ${m.role === 'admin' ? '' : `<h2 style="margin-top:20px">Thống kê của bạn</h2><p>Số giao dịch: <b>${mine.length}</b><br>Tổng thu: <b class="in">${formatCurrency(sumByType('thu'))}</b><br>Tổng chi: <b class="out">${formatCurrency(sumByType('chi'))}</b></p>`}
      </div>
    </div>
  `;
}

function saveProfile() {
  const m = currentUser();
  const g = id => document.getElementById(id).value.trim();
  const n = g('p_n');
  const em = g('p_e').toLowerCase();
  const ph = g('p_t').replace(/[\s.]/g, '');
  const pm = document.getElementById('pm');
  pm.style.color = 'var(--no)';
  if (!n) return pm.textContent = 'Họ tên không được để trống.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return pm.textContent = 'Email không hợp lệ.';
  if (ph && !/^0\d{9}$/.test(ph)) return pm.textContent = 'Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0.';
  if (appData.users.some(x => x.u !== m.u && x.email === em)) return pm.textContent = 'Email đã được tài khoản khác sử dụng.';
  Object.assign(m, { name: n, email: em, phone: ph, bio: g('p_b') });
  saveData();
  msg2 = '✓ Đã lưu thông tin.';
  render();
  document.getElementById('pm').style.color = 'var(--ok)';
}

function changePw() {
  const m = currentUser();
  const v = id => document.getElementById(id).value;
  const e = document.getElementById('pw');
  e.style.color = 'var(--no)';
  if (hashPassword(v('o_p')) !== m.p) return e.textContent = 'Mật khẩu hiện tại không đúng.';
  if (v('n_p').length < 6) return e.textContent = 'Mật khẩu mới phải từ 6 ký tự.';
  if (v('n_p') !== v('n_p2')) return e.textContent = 'Mật khẩu nhập lại không khớp.';
  m.p = hashPassword(v('n_p'));
  saveData();
  ['o_p', 'n_p', 'n_p2'].forEach(i => document.getElementById(i).value = '');
  e.style.color = 'var(--ok)';
  e.textContent = '✓ Đã đổi mật khẩu.';
}

function adminView() {
  return `
    <div class="stats">
      <div class="stat"><small>Tổng tài khoản</small><b>${appData.users.length}</b></div>
      <div class="stat"><small>Đang bị khóa</small><b>${appData.users.filter(u => u.lock).length}</b></div>
      <div class="stat"><small>Tổng giao dịch</small><b>${appData.tx.length}</b></div>
      <div class="stat"><small>Số danh mục</small><b>${appData.cats.length}</b></div>
    </div>
    <div class="card">
      <h2>Quản lý tài khoản đăng ký</h2>
      <div class="sc">
        <table>
          <tr><th>Tên đăng nhập</th><th>Họ tên</th><th>Email</th><th>SĐT</th><th>Ngày đăng ký</th><th>Vai trò</th><th>Số giao dịch</th><th>Trạng thái</th><th></th></tr>
          ${appData.users.map(u => `
            <tr>
              <td>${escapeHtml(u.u)}</td>
              <td>${escapeHtml(u.name)}</td>
              <td>${escapeHtml(u.email || '—')}</td>
              <td>${escapeHtml(u.phone || '—')}</td>
              <td>${(u.at || '—').split('-').reverse().join('/')}</td>
              <td>${u.role === 'admin' ? 'Quản trị' : 'Người dùng'}</td>
              <td>${appData.tx.filter(x => x.u === u.u).length}</td>
              <td>${u.lock ? 'Đã khóa' : 'Hoạt động'}</td>
              <td>${u.role === 'admin' ? '' : `<button class="g s" onclick="lockUser('${escapeHtml(u.u)}')">${u.lock ? 'Mở khóa' : 'Khóa'}</button> <button class="d s" onclick="delUser('${escapeHtml(u.u)}')">${pend === u.u ? 'Chắc chắn?' : 'Xóa'}</button>`}</td>
            </tr>
          `).join('')}
        </table>
      </div>
    </div>
    <div class="card f">
      <h2>Danh mục chi tiêu mặc định</h2>
      <div class="row">
        <select id="nt"><option value="chi">Chi</option><option value="thu">Thu</option></select>
        <input id="nn" placeholder="Tên danh mục mới" style="flex:1">
        <button onclick="addCat()">Thêm</button>
      </div>
      <div class="msg">${escapeHtml(amsg)}</div>
      <div class="row">
        ${appData.cats.map((c, i) => `<span class="tag">${c.t === 'thu' ? 'Thu' : 'Chi'} · ${escapeHtml(c.n)} <a href="#" onclick="delCat(${i});return false" style="color:var(--no);text-decoration:none">✕</a></span>`).join('')}
      </div>
    </div>
  `;
}

function lockUser(u) {
  const x = appData.users.find(x => x.u === u);
  x.lock = !x.lock;
  saveData();
  render();
}

function delUser(u) {
  if (pend === u) {
    appData.users = appData.users.filter(x => x.u !== u);
    appData.tx = appData.tx.filter(x => x.u !== u);
    pend = null;
    saveData();
    render();
  } else {
    pend = u;
    render();
    setTimeout(() => {
      if (pend === u) {
        pend = null;
        render();
      }
    }, 3000);
  }
}

function addCat() {
  const n = document.getElementById('nn').value.trim();
  const t = document.getElementById('nt').value;
  if (!n) {
    amsg = 'Nhập tên danh mục.';
    return render();
  }
  if (appData.cats.some(c => c.n.toLowerCase() === n.toLowerCase() && c.t === t)) {
    amsg = 'Danh mục đã tồn tại.';
    return render();
  }
  appData.cats.push({ n, t });
  amsg = '';
  saveData();
  render();
}

function delCat(i) {
  appData.cats.splice(i, 1);
  saveData();
  render();
}

render();
