/* Estore v4 — auth.js: satu modal sederhana: Masuk · Daftar · Kode Email (OTP). Sesi persisten. Akun & perangkat admin. */
(() => {
const { $, $$, esc, fmtDate, val, ic, chk, toast, run, Modal, S, act, emailOk, dh } = ES;
const AU = { tab: 'login', step: 'form', kind: 'otp', email: '', name: '', pw: '', cb: null, cool: 0, iv: 0, busy: false };
const pwScore = p => (p.length >= 8) + (/[a-z]/.test(p) && /[A-Z]/.test(p)) + (/\d/.test(p)) + (/[^A-Za-z0-9]/.test(p) || p.length >= 12);
const pwOk = p => p.length >= 8 && p.length <= 72 && /[A-Za-z]/.test(p) && /\d/.test(p);
const needOtp = () => S.store.require_otp_signup !== false;
const pwField = (id, label, ac) => `<label class="fld" for="${id}"><span>${label}</span><span class="pwf"><input class="inp" id="${id}" type="password" autocomplete="${ac}" placeholder="••••••••"><button type="button" class="eye" data-a="eye" data-t="${id}" aria-label="Tampilkan password">${ic('eye')}</button></span></label>`;
const emailField = (v = '') => `<label class="fld" for="au_e"><span>Email</span><input class="inp" id="au_e" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" placeholder="email@anda.com" value="${esc(v)}"></label><div class="hint" id="h_e"></div>`;
const rem = () => chk('au_r', 'Ingat saya di perangkat ini', API.remember());
const head = (icn, t, p) => `<div class="authx">${ic(icn)}</div><h3 class="center" style="font-size:20px">${t}</h3><p class="center muted small" style="margin:4px 0 16px">${p}</p>`;
const tabs = () => `<div class="seg" role="tablist">${[['login', 'Masuk'], ['signup', 'Daftar']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${AU.tab === k}" class="${AU.tab === k ? 'on' : ''}" data-a="atab" data-t="${k}">${l}</button>`).join('')}</div>`;

function pane() {
  const a = AU;
  if (a.step === 'form') {
    if (a.tab === 'login') return tabs() + emailField(a.email) + pwField('au_p', 'Password', 'current-password') + '<div class="row sp" style="margin:-2px 0 14px">' + rem() + '<button type="button" class="link" data-a="aforgot">Lupa password?</button></div><button type="button" class="btn lg block" data-a="alogin">Masuk</button><div class="or">atau</div><button type="button" class="btn ghost block" data-a="afast">' + ic('bolt') + ' Masuk cepat dengan kode email</button>';
    return tabs() + `<label class="fld" for="au_n"><span>Nama lengkap</span><input class="inp" id="au_n" autocomplete="name" placeholder="Nama Anda" value="${esc(a.name)}"></label>` + emailField(a.email) + pwField('au_p', 'Password', 'new-password') + '<div class="pwm" id="pwm" data-s="0"><i></i><i></i><i></i><i></i></div><div class="hint" id="h_p">Minimal 8 karakter, kombinasi huruf & angka.</div>' + rem() + `<button type="button" class="btn lg block" data-a="asignup">${needOtp() ? 'Daftar & kirim kode' : 'Daftar sekarang'}</button>` + (needOtp() ? '' : '<p class="small dim center mt">Langsung masuk setelah daftar — tanpa menunggu email.</p>');
  }
  if (a.step === 'fast') return head('bolt', 'Masuk cepat', 'Kami kirim kode 6 digit ke email Anda. Akun dibuat otomatis bila belum ada.') + emailField(a.email) + rem() + '<button type="button" class="btn lg block" data-a="aotp">Kirim kode</button><button type="button" class="link center block mt" style="display:block;width:100%" data-a="aback">Kembali</button>';
  if (a.step === 'forgot') return head('lock', 'Atur ulang password', 'Masukkan email akun Anda. Kami kirim kode verifikasi.') + emailField(a.email) + '<button type="button" class="btn lg block" data-a="areset">Kirim kode</button><button type="button" class="link center block mt" style="display:block;width:100%" data-a="aback">Kembali</button>';
  const adm = a.kind === 'admin';
  return head(adm ? 'shield' : 'mail', adm ? 'Verifikasi perangkat admin' : 'Masukkan kode', adm ? `Kode dikirim ke <b>${esc(a.email)}</b>. Perangkat ini diingat — hanya sekali.` : `Kode 6 digit dikirim ke <b>${esc(a.email)}</b>. Berlaku 5 menit.`)
    + `<div class="otp" id="otp" role="group" aria-label="Kode verifikasi">${[0, 1, 2, 3, 4, 5].map(i => `<input inputmode="numeric" pattern="[0-9]*" maxlength="1" aria-label="Digit ${i + 1}" ${i === 0 ? 'autocomplete="one-time-code"' : 'autocomplete="off"'}>`).join('')}</div>`
    + (a.kind === 'reset' ? pwField('au_np', 'Password baru', 'new-password') + '<div class="hint">Minimal 8 karakter, huruf & angka.</div>' : '')
    + `<button type="button" class="btn lg block" data-a="averify">Verifikasi</button><div class="row sp mt"><button type="button" class="link" data-a="aback">Ganti email</button><button type="button" class="link" data-a="aresend" id="ars" ${a.cool ? 'disabled' : ''}>${a.cool ? `Kirim ulang (${a.cool}d)` : 'Kirim ulang kode'}</button></div>`;
}
const TITLES = { form: 'Masuk atau daftar', fast: 'Masuk cepat', forgot: 'Lupa password', code: 'Verifikasi' };
function render(first) {
  const html = dh(`<span id="atitle">${TITLES[AU.step]}</span>`) + `<div class="db"><div id="apane">${pane()}</div></div>`;
  if (first || !Modal.isOpen) Modal.open(html, { label: 'Masuk atau daftar', onClose: () => { clearInterval(AU.iv); AU.iv = 0; } });
  else { const t = $('#atitle'); if (t) t.textContent = TITLES[AU.step]; const p = $('#apane'); if (p) { p.innerHTML = pane(); Motion.fade(p); } }
  const f = $('#apane input:not([type=checkbox])'); if (f) setTimeout(() => f.focus({ preventScroll: true }), 60);
}
function startCool(n = 60) {
  AU.cool = n; clearInterval(AU.iv);
  AU.iv = setInterval(() => { AU.cool = Math.max(0, AU.cool - 1); const b = $('#ars'); if (b) { b.disabled = AU.cool > 0; b.textContent = AU.cool ? `Kirim ulang (${AU.cool}d)` : 'Kirim ulang kode'; } if (!AU.cool) clearInterval(AU.iv); }, 1000);
}
function open(o = {}) {
  Object.assign(AU, { tab: o.tab || 'login', step: 'form', kind: 'otp', email: o.email || '', name: '', pw: '', cb: o.cb || null, cool: 0 });
  render(true);
}
async function done(me) {
  S.me = me; ES.updateHeader(); ES.renderMenu(); Modal.close();
  toast(me.role === 'admin' ? 'Selamat datang, admin' : 'Berhasil masuk', 'ok');
  const cb = AU.cb; AU.cb = null;
  ES.refreshAdminCounts && ES.refreshAdminCounts();
  if (['orders', 'help', 'admin'].includes(S.page)) ES.route();
  if (cb) setTimeout(cb, DUR_AFTER);
}
const DUR_AFTER = 360; // beri waktu animasi tutup selesai sebelum overlay berikutnya dibuka
function mail(v) { const e = String(v || '').trim().toLowerCase(); if (!emailOk(e)) { Motion.shake($('#au_e')); throw new Error('Masukkan email yang valid'); } AU.email = e; return e; }
const codeBoxes = () => $$('#otp input');
const codeVal = () => codeBoxes().map(i => i.value).join('');

act.atab = b => { AU.email = val('au_e') || AU.email; AU.name = val('au_n') || AU.name; AU.tab = b.dataset.t; AU.step = 'form'; render(); };
act.aback = () => { AU.step = 'form'; AU.kind = 'otp'; render(); };
act.afast = () => { AU.email = val('au_e') || AU.email; AU.step = 'fast'; render(); };
act.aforgot = () => { AU.email = val('au_e') || AU.email; AU.step = 'forgot'; render(); };
act.eye = b => { const i = $('#' + b.dataset.t), s = i.type === 'password'; i.type = s ? 'text' : 'password'; b.innerHTML = ic(s ? 'eyeoff' : 'eye'); };
act.alogin = b => run(async () => {
  const e = mail(val('au_e')), p = val('au_p'); if (!p) { Motion.shake($('#au_p')); throw new Error('Masukkan password Anda'); }
  API.setRemember(val('au_r'));
  const me = await API.passwordLogin(e, p);
  if (me.role === 'admin' && !me.adminOk) { S.me = me; ES.updateHeader(); ES.renderMenu(); await API.adminOtp(); Object.assign(AU, { kind: 'admin', step: 'code', email: me.email }); startCool(); render(); toast('Kode verifikasi perangkat dikirim ke email admin'); return; }
  await done(me);
}, b);
act.aotp = b => run(async () => {
  const e = mail(val('au_e')); API.setRemember(val('au_r')); await API.buyerSend(e);
  Object.assign(AU, { kind: 'otp', step: 'code' }); startCool(); render(); toast('Kode dikirim — cek email Anda', 'ok');
}, b);
act.asignup = b => run(async () => {
  const n = val('au_n').trim(), e = mail(val('au_e')), p = val('au_p');
  if (n.length < 2) { Motion.shake($('#au_n')); throw new Error('Nama minimal 2 karakter'); }
  if (!pwOk(p)) { Motion.shake($('#au_p')); throw new Error('Password minimal 8 karakter, mengandung huruf dan angka'); }
  API.setRemember(val('au_r'));
  const r = await API.register(n, e, p); AU.name = n;
  if (r.needOtp) { Object.assign(AU, { kind: 'signup', step: 'code', pw: p }); startCool(); render(); toast('Kode verifikasi dikirim', 'ok'); }
  else await done(await API.passwordLogin(e, p));   // OTP dimatikan: langsung masuk
}, b);
act.areset = b => run(async () => {
  const e = mail(val('au_e'));
  try { await API.passwordSend(e); Object.assign(AU, { kind: 'reset', step: 'code' }); startCool(); render(); toast('Kode verifikasi dikirim', 'ok'); }
  catch (err) { if (/admin/i.test(err.message)) { await API.forgotPassword(e); toast('Tautan reset password dikirim ke email admin', 'ok'); Modal.close(); } else throw err; }
}, b);
act.aresend = b => run(async () => {
  if (AU.kind === 'admin') await API.adminOtp();
  else if (AU.kind === 'signup') await API.register(AU.name, AU.email, AU.pw);
  else if (AU.kind === 'reset') await API.passwordSend(AU.email);
  else await API.buyerSend(AU.email);
  startCool(); toast('Dikirim ulang', 'ok');
}, b);
async function verify() {
  if (AU.busy) return; const code = codeVal(); if (code.length < 6) return toast('Masukkan 6 digit kode', 'err');
  AU.busy = true; codeBoxes().forEach(i => { i.disabled = true; });
  try {
    let me;
    if (AU.kind === 'admin') { me = await API.adminVerify(code); if (!me || !me.adminOk) throw new Error('Verifikasi perangkat gagal'); }
    else if (AU.kind === 'signup') { await API.registerVerify(AU.name, AU.email, code, AU.pw); me = await API.passwordLogin(AU.email, AU.pw); }
    else if (AU.kind === 'reset') {
      const pw = val('au_np'); if (!pwOk(pw)) throw Object.assign(new Error('Password baru minimal 8 karakter, mengandung huruf dan angka'), { keep: 1 });
      await API.passwordVerify(AU.email, code, pw); me = await API.passwordLogin(AU.email, pw);
    } else me = await API.buyerVerify(AU.email, code);
    await done(me);
  } catch (e) {
    toast(e.message, 'err'); Motion.shake($('#otp'));
    codeBoxes().forEach(i => { i.disabled = false; if (!e.keep) { i.value = ''; i.classList.remove('f'); } }); const f = codeBoxes()[0]; f && f.focus();
  } finally { AU.busy = false; }
}
act.averify = b => { if (b.dataset.busy) return; verify(); };

document.addEventListener('input', e => {
  const t = e.target;
  if (t.closest && t.closest('#otp')) {
    t.value = t.value.replace(/\D/g, '').slice(-1); t.classList.toggle('f', !!t.value);
    const i = codeBoxes(), n = i.indexOf(t);
    if (t.value && n < 5) i[n + 1].focus();
    if (i.every(x => x.value)) setTimeout(() => (AU.kind === 'reset' ? i[5].blur() : verify()), 60);
    return;
  }
  if (t.id === 'au_e') {
    const v = t.value.trim(), h = $('#h_e'), ok = v ? emailOk(v) : null;
    if (ok === null) t.removeAttribute('aria-invalid'); else t.setAttribute('aria-invalid', String(!ok));
    if (h) { h.className = 'hint ' + (ok === false ? 'err' : ok ? 'ok' : ''); h.textContent = ok === false ? 'Format email belum benar' : ok ? 'Email valid' : ''; }
  }
  if (t.id === 'au_p' && $('#pwm')) { const sc = t.value ? pwScore(t.value) : 0; $('#pwm').dataset.s = sc; const h = $('#h_p'); h.className = 'hint ' + (t.value && !pwOk(t.value) ? 'err' : ''); h.textContent = !t.value ? 'Minimal 8 karakter, kombinasi huruf & angka.' : pwOk(t.value) ? ['', 'Lemah', 'Cukup', 'Kuat', 'Sangat kuat'][Math.max(1, sc)] : 'Minimal 8 karakter dengan huruf dan angka'; }
});
document.addEventListener('keydown', e => {
  const t = e.target;
  if (t.closest && t.closest('#otp')) {
    const i = codeBoxes(), n = i.indexOf(t);
    if (e.key === 'Backspace' && !t.value && n > 0) { i[n - 1].value = ''; i[n - 1].classList.remove('f'); i[n - 1].focus(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' && n > 0) { i[n - 1].focus(); e.preventDefault(); }
    else if (e.key === 'ArrowRight' && n < 5) { i[n + 1].focus(); e.preventDefault(); }
    else if (e.key === 'Enter') { verify(); e.preventDefault(); }
    return;
  }
  if (e.key === 'Enter' && $('#apane') && $('#apane').contains(t) && t.tagName === 'INPUT' && t.type !== 'checkbox') {
    const b = $('#apane .btn.lg'); if (b) { e.preventDefault(); b.click(); }
  }
});
document.addEventListener('paste', e => {
  if (!(e.target.closest && e.target.closest('#otp'))) return;
  const d = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, 6); if (!d) return; e.preventDefault();
  const i = codeBoxes(); d.split('').forEach((c, k) => { i[k].value = c; i[k].classList.add('f'); }); i[Math.min(d.length, 5)].focus();
  if (d.length === 6 && AU.kind !== 'reset') verify();
});

/* ---------- akun & perangkat ---------- */
const uaInfo = () => { const u = navigator.userAgent; const b = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser'; const o = /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iOS' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : 'Perangkat'; return b + ' · ' + o; };
const devicesHTML = (d, cur) => (d || []).length ? d.map(x => `<div class="lrow" style="margin:0 0 8px;padding:11px 13px"><div class="lm"><b class="small">${ic('device')} ${esc(x.device_id.slice(0, 8))}…${x.device_id === cur ? ' <span class="tag ok">Perangkat ini</span>' : ''}</b><small>Diverifikasi ${fmtDate(x.created_at)}</small></div>${x.device_id === cur ? '' : `<button type="button" class="btn sm ghost" data-a="ddel" data-id="${esc(x.device_id)}">Cabut</button>`}</div>`).join('') : '<p class="small muted">Belum ada perangkat terverifikasi.</p>';
function openAccount() {
  const m = S.me, adm = m.role === 'admin';
  Modal.open(`${dh('Akun')}<div class="db"><div class="row"><span class="av" style="width:46px;height:46px;font-size:19px">${esc((m.name || m.email || '?')[0].toUpperCase())}</span><div class="grow">${m.name ? `<b>${esc(m.name)}</b><br>` : ''}<span class="small muted" style="word-break:break-all">${esc(m.email)}</span><div class="row" style="margin-top:4px"><span class="tag ${adm ? 'gold' : ''}">${adm ? 'Admin' : 'Pembeli'}</span></div></div></div>
<div class="soft mt" style="padding:14px"><div class="k">Perangkat ini</div><div class="row sp fw" style="margin-top:6px"><span>${ic('device')} ${esc(uaInfo())}</span><span class="tag ${API.remember() ? 'ok' : ''}">${API.remember() ? 'Sesi diingat' : 'Sesi sementara'}</span></div></div>
${adm ? `<div class="k mt2">Perangkat admin terverifikasi</div><div class="mt" id="acd"><div class="sk" style="height:50px"></div></div>` : ''}
<div class="k mt2">Ubah password</div><div class="pwf mt"><input class="inp" id="ac_p" type="password" autocomplete="new-password" placeholder="Password baru (min. 8 karakter)"><button type="button" class="eye" data-a="eye" data-t="ac_p" aria-label="Tampilkan">${ic('eye')}</button></div><button type="button" class="btn ghost block mt" data-a="acpw">Simpan password</button>
<div class="col mt2"><button type="button" class="btn ghost block" data-a="toorders">${ic('receipt')} Pesanan saya</button><button type="button" class="btn ghost block" data-a="alogout">${ic('logout')} Keluar dari perangkat ini</button><button type="button" class="btn danger block" data-a="alogoutall">Keluar dari semua perangkat</button></div></div>`, { label: 'Akun' });
  if (adm && m.adminOk) API.devices().then(r => { const b = $('#acd'); if (b) b.innerHTML = devicesHTML(r.devices, r.current); }).catch(() => { const b = $('#acd'); if (b) b.innerHTML = '<p class="small muted">Gagal memuat perangkat.</p>'; });
  else if (adm) { const b = $('#acd'); if (b) b.innerHTML = '<p class="small muted">Verifikasi perangkat ini dulu di menu Admin.</p>'; }
}
const afterOut = () => { S.me = null; ES.updateHeader(); ES.renderMenu(); Modal.close(); if (['orders', 'admin'].includes(S.page)) ES.go('home'); else ES.route(); };
act.prof = () => (S.me ? openAccount() : open());
act.alogout = b => run(async () => { await API.logout(); afterOut(); toast('Anda telah keluar'); }, b);
act.alogoutall = b => run(async () => { await API.logoutAll(); afterOut(); toast('Keluar dari semua perangkat'); }, b);
act.acpw = b => run(async () => { await API.changePassword(val('ac_p')); $('#ac_p').value = ''; toast('Password diperbarui', 'ok'); }, b);
act.ddel = b => run(async () => { await API.delDevice(b.dataset.id); const r = await API.devices(); const x = $('#acd') || $('#adv'); if (x) x.innerHTML = devicesHTML(r.devices, r.current); toast('Perangkat dicabut'); }, b);
ES.adminCode = () => { Object.assign(AU, { tab: 'login', step: 'code', kind: 'admin', email: S.me.email, cb: null }); startCool(); render(true); };
Object.assign(ES, { openAuth: open, openAccount, devicesHTML });
})();
