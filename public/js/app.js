/* Estore v4 — app.js: shell, routing, banner, katalog, varian, keranjang, checkout (wajib nama), multi-gateway, pesanan, cek invoice, ulasan, tiket. */
(() => {
const { $, $$, esc, rp, fmtDate, val, debounce, load, save, ic, pic, chk, tagStatus, skel, copy, toast, run, Modal, Drawer, dh, S, act, views } = ES;

const NAV = [['home', 'Beranda', 'home'], ['cats', 'Katalog', 'grid'], ['track', 'Cek Pesanan', 'search'], ['orders', 'Pesanan', 'receipt'], ['help', 'Bantuan', 'help'], ['admin', 'Admin', 'shield']];
const PAGES = NAV.map(n => n[0]);
const TITLES = Object.fromEntries(NAV.map(n => [n[0], n[1]]));
const CATS = { pembayaran: 'Kendala Pembayaran', produk: 'Produk / Lisensi', umum: 'Pertanyaan Umum' };
const FAQ = [
  ['Berapa lama produk dikirim?', 'Otomatis. Begitu pembayaran terverifikasi, status pesanan menjadi Selesai dan produk (kode, akun, file, atau link) langsung muncul di halaman pesanan serta dikirim ke email Anda. Pembayaran manual menunggu konfirmasi admin.'],
  ['Bagaimana mengambil produk saya?', 'Buka menu Pesanan, atau gunakan Cek Pesanan dengan Nomor Invoice + Email — tanpa perlu login.'],
  ['Metode pembayaran apa saja yang tersedia?', 'QRIS, e-wallet, Virtual Account, minimarket, PayPal/crypto, atau transfer manual — tergantung gateway yang diaktifkan toko.'],
  ['Apakah ada update gratis?', 'Ya. Produk dengan auto-update memberi tahu Anda lewat email saat ada versi baru.'],
  ['Pesanan bermasalah, harus bagaimana?', 'Buat tiket di halaman Bantuan dan sertakan nomor invoice. Balasan admin tampil langsung di tiket Anda.']
];
const st = () => S.store || {};
const prod = id => S.products.find(p => p.id === id);
const isAdmin = () => S.me && S.me.role === 'admin';
const urlOk = v => /^https?:\/\/\S+$/i.test(v || '');
const gws = () => S.gws || [];

/* ---------- harga & varian ---------- */
const vars = p => p.variants || [];
const unit = (p, v) => (v ? v.price : p.price);
const strikeOf = (p, v) => (v ? v.strike_price : p.strike_price);
const stockOf = (p, v) => (v ? v.stock : p.stock);
const minPrice = p => (vars(p).length ? Math.min(...vars(p).map(v => v.price)) : p.price);
const pctOf = (price, strike) => (strike && strike > price ? Math.round((1 - price / strike) * 100) : 0);
const soldOut = p => (vars(p).length ? vars(p).every(v => v.stock === 0) : p.stock === 0);
const stockTag = (p, v) => {
  const n = v ? v.stock : vars(p).length ? (vars(p).some(x => x.stock === -1) ? -1 : vars(p).reduce((a, x) => a + x.stock, 0)) : p.stock;
  return n === -1 ? '<span class="tag info">Tersedia</span>' : n === 0 ? '<span class="tag bad">Habis</span>' : n <= 3 ? `<span class="tag gold">Sisa ${n}</span>` : `<span class="tag">Stok ${n}</span>`;
};
const rate = p => (p.rating ? `<span class="stars">★ ${p.rating}</span><span>(${p.rcount})</span>` : '');
const cats = () => { const m = {}; S.products.forEach(p => { m[p.category] = (m[p.category] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
const tkCode = t => '#TKT-' + String(t.ticket_no || 0).padStart(4, '0');

/* ====================== shell ====================== */
function applyBrand() {
  const s = st(), name = s.store_name || 'Estore';
  $('#brand').innerHTML = (s.store_logo_url && urlOk(s.store_logo_url) ? `<img class="logo" src="${esc(s.store_logo_url)}" alt="" data-n="${esc(name)}" data-c="logo">` : `<span class="logo">${esc(name[0].toUpperCase())}</span>`) + `<span>${esc(name)}</span>`;
  document.title = name + ' — ' + (TITLES[S.page] || 'Beranda');
}
function renderMenu() {
  const items = NAV.filter(n => n[0] !== 'admin' || isAdmin()), c = S.adminCounts ? S.adminCounts.pending + S.adminCounts.tickets : 0;
  $('#menu').innerHTML = items.map(([p, l, i]) => `<button type="button" class="mi ${p === S.page ? 'on' : ''}" data-a="nav" data-p="${p}" aria-label="${l}"${p === S.page ? ' aria-current="page"' : ''}><span class="ic">${ic(i)}</span><span>${l}</span>${p === 'admin' && c ? `<span class="nb">${c > 99 ? '99+' : c}</span>` : ''}</button>`).join('');
}
const markNav = () => $$('#menu .mi').forEach(b => { const on = b.dataset.p === S.page; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
async function refreshAdminCounts() {
  if (!(isAdmin() && S.me.adminOk)) { S.adminCounts = null; return renderMenu(); }
  try { S.adminCounts = await API.counts(); } catch { /* abaikan */ }
  renderMenu();
}
function updateBadges(bump) {
  const n = cartCount(), e = $('#hcc'); if (!e) return;
  const was = e.textContent; e.textContent = n > 99 ? '99+' : n; e.hidden = !n; if (bump && n && was !== e.textContent) Motion.bump(e);
}
function updateHeader() {
  const m = S.me, b = $('#hprof');
  b.textContent = m ? 'Akun' : 'Masuk'; b.setAttribute('aria-label', m ? 'Akun ' + m.email : 'Masuk atau daftar');
}
function setNet(s) {
  const n = $('#net'); if (!n) return;
  n.className = 'net ' + (s === 'off' ? 'off' : s === 'wait' ? 'wait' : ''); n.title = s === 'off' ? 'Tidak terhubung ke server' : s === 'wait' ? 'Menyambung' : 'Terhubung';
}

/* ====================== routing ====================== */
let rt = 0;
const pageFromHash = () => { const m = /^#\/([a-z]+)/.exec(location.hash); return m && PAGES.includes(m[1]) ? m[1] : 'home'; };
function go(p) { const h = '#/' + p; if (location.hash === h) route(); else location.hash = h; }
async function route() {
  const id = ++rt, page = pageFromHash(), v = $('#view');
  if (S.cleanup) { S.cleanup(); S.cleanup = null; }
  S.page = page; markNav(); document.title = (st().store_name || 'Estore') + ' — ' + TITLES[page];
  const ctx = { id, ok: () => id === rt, paint(html, after) { if (id !== rt) return; v.innerHTML = html; after && after(v); Motion.page(v); } };
  window.scrollTo(0, 0);
  try { if (!views[page]) throw new Error('Modul halaman belum dimuat'); await views[page](ctx); }
  catch (e) { console.error(e); ctx.paint(`<div class="empty" data-s>${ic('x')}<b>Gagal memuat halaman</b><p>${esc(e.message)}</p><button type="button" class="btn" data-a="retry">Coba lagi</button></div>`); }
}
act.retry = () => route();
act.nav = b => { go(b.dataset.p); };
function fatal(msg) { $('#view').innerHTML = `<div class="fatal">${ic('x')}<h2>Toko belum bisa dibuka</h2><p class="muted mt">${esc(msg)}</p><button type="button" class="btn mt" data-a="reload">Muat ulang</button></div>`; setNet('off'); }
act.reload = () => location.reload();

/* ====================== katalog ====================== */
function filtered() {
  const q = S.q.trim().toLowerCase();
  const l = S.products.filter(p => (!S.cat || p.category === S.cat) && (!S.fav || S.wish.includes(p.id)) && (!q || (p.name + ' ' + p.category + ' ' + (p.description || '') + ' ' + (p.compat || '')).toLowerCase().includes(q)));
  const by = { lo: (a, b) => minPrice(a) - minPrice(b), hi: (a, b) => minPrice(b) - minPrice(a), rate: (a, b) => (b.rating || 0) - (a.rating || 0) }[S.sort];
  return by ? l.sort(by) : l;
}
function pcard(p) {
  const w = S.wish.includes(p.id), mv = vars(p).length ? vars(p).reduce((a, v) => (v.price < a.price ? v : a)) : null, price = mv ? mv.price : p.price, strike = strikeOf(p, mv), d = pctOf(price, strike), so = soldOut(p);
  return `<article class="pc" data-a="pv" data-id="${p.id}" role="button" tabindex="0" aria-label="${esc(p.name)}, ${rp(price)}">
<div class="pm">${pic(p)}<div class="pb">${p.badge ? `<span class="bdg">${esc(p.badge)}</span>` : ''}${d ? `<span class="bdg">-${d}%</span>` : ''}</div><button type="button" class="hb ${w ? 'on' : ''}" data-a="wish" data-id="${p.id}" aria-label="Favorit" aria-pressed="${w}">${ic('heart')}</button></div>
<div class="pt"><span class="cat">${esc(p.category)}</span><h3>${esc(p.name)}</h3><div class="meta">${rate(p)}${p.version ? `<span>v${esc(p.version)}</span>` : ''}${stockTag(p)}</div>
<div class="pf"><div class="pr"><b>${vars(p).length > 1 ? 'Mulai ' : ''}${rp(price)}</b>${strike > price ? `<s>${rp(strike)}</s>` : ''}</div>
<button type="button" class="btn sm" data-a="${vars(p).length ? 'pv' : 'add'}" data-id="${p.id}" ${so ? 'disabled' : ''} aria-label="Tambah ${esc(p.name)}">${ic('plus')}<span class="lb">${vars(p).length ? 'Pilih' : 'Keranjang'}</span></button></div></div></article>`;
}
const chipsHTML = () => `<button type="button" class="chip ${!S.cat && !S.fav ? 'on' : ''}" data-a="setcat" data-c="">Semua</button>` + cats().map(([c, n]) => `<button type="button" class="chip ${S.cat === c && !S.fav ? 'on' : ''}" data-a="setcat" data-c="${esc(c)}">${esc(c)} <span class="dim">${n}</span></button>`).join('') + `<button type="button" class="chip ${S.fav ? 'on' : ''}" data-a="favs">${ic('heart')} Favorit <span class="dim">${S.wish.filter(id => prod(id)).length}</span></button>`;
function updateGrid() {
  const g = $('#grid'); if (!g) return; const l = filtered();
  $('#chips').innerHTML = chipsHTML(); $('#cnt').textContent = l.length + ' produk';
  g.innerHTML = l.length ? l.map(pcard).join('') : `<div class="empty" style="grid-column:1/-1">${ic('search')}<b>Tidak ada produk</b><p>${S.q ? 'Coba kata kunci lain.' : S.fav ? 'Belum ada favorit — tekan ikon hati pada produk.' : 'Belum ada produk di kategori ini.'}</p>${S.q || S.cat || S.fav ? '<button type="button" class="btn ghost" data-a="reset">Reset filter</button>' : ''}</div>`;
}
const footHTML = () => `<footer class="foot"><span>© ${new Date().getFullYear()} ${esc(st().store_name || 'Estore')}</span><span class="row fw" style="gap:16px"><button type="button" data-a="terms">Syarat & Ketentuan</button>${st().whatsapp_url ? `<a href="${esc(st().whatsapp_url)}" target="_blank" rel="noopener" data-native>WhatsApp</a>` : ''}${st().discord_invite_url ? `<a href="${esc(st().discord_invite_url)}" target="_blank" rel="noopener" data-native>Discord</a>` : ''}</span></footer>`;

function bannerHTML() {
  const B = (S.banners || []).filter(b => b.title);
  if (!B.length) return '';
  const one = B.length < 2;
  return `<section class="bn" data-s aria-roledescription="carousel" aria-label="Promo"><div class="bn-track">${B.map((b, i) => {
    const ext = urlOk(b.cta_url);
    return `<div class="bn-s">${urlOk(b.image_url) ? `<img src="${esc(b.image_url)}" alt="" ${i ? 'loading="lazy"' : ''} decoding="async">` : ''}<div class="bn-c"><span class="eyebrow">${ic('sparkle')} Promo</span><h2>${esc(b.title)}</h2>${b.subtitle ? `<p>${esc(b.subtitle)}</p>` : ''}${b.cta_label && b.cta_url ? `<a class="btn" href="${esc(b.cta_url)}" ${ext ? 'target="_blank" rel="noopener"' : ''} data-native>${esc(b.cta_label)} ${ic('arrowr')}</a>` : ''}</div></div>`;
  }).join('')}</div>${one ? '' : `<button type="button" class="bn-a l" data-bn="prev" aria-label="Sebelumnya">${ic('arrowl')}</button><button type="button" class="bn-a r" data-bn="next" aria-label="Berikutnya">${ic('arrowr')}</button><div class="bn-dots">${B.map((_, i) => `<button type="button" class="bn-dot" data-bn="${i}" aria-label="Slide ${i + 1}"></button>`).join('')}</div>`}</section>`;
}
views.home = ctx => {
  const s = st(), latest = S.products.slice(0, 6), bn = bannerHTML();
  ctx.paint(`${s.maintenance_mode ? `<div class="ann bad" data-s>${ic('lock')}<span>Toko sedang dalam pemeliharaan — pembelian dinonaktifkan sementara.</span></div>` : ''}
${s.banner_text ? `<div class="ann" data-s>${ic('sparkle')}<span>${esc(s.banner_text)}</span></div>` : ''}
${bn || `<section class="hero" data-s><span class="eyebrow">${ic('bolt')} ${esc(s.tagline || 'Produk digital premium, terkirim instan.')}</span><h1>${esc(s.store_name || 'Estore')}</h1><p>Plugin, resource pack, skript, akun, dan aset digital pilihan. Bayar, terima otomatis.</p><div class="row fw"><button type="button" class="btn lg" data-a="tocat">${ic('grid')} Jelajahi katalog</button><button type="button" class="btn ghost lg" data-a="nav" data-p="track">Cek pesanan</button></div><div class="trust"><span>${ic('bolt')} Auto-delivery</span><span>${ic('key')} Lisensi otomatis</span><span>${ic('refresh')} Update gratis</span><span>${ic('shield')} Pembayaran aman</span></div></section>`}
${latest.length ? `<div class="sec" data-s><h2>Rilisan terbaru</h2></div><div class="strip" data-s>${latest.map(p => `<button type="button" class="mini" data-a="pv" data-id="${p.id}">${pic(p)}<span class="grow"><b>${esc(p.name)}</b><span class="small muted" style="display:block">${rp(minPrice(p))}${p.version ? ' · v' + esc(p.version) : ''}</span></span></button>`).join('')}</div>` : ''}
<div class="sec" id="catalog" data-s><h2>Katalog</h2><span class="muted small" id="cnt"></span></div>
<div class="chips" id="chips" data-s></div>
<div class="tools" data-s><label class="sr" for="sort">Urutkan</label><select class="inp" id="sort"><option value="new">Terbaru</option><option value="lo">Termurah</option><option value="hi">Termahal</option><option value="rate">Rating tertinggi</option></select></div>
<div class="grid" id="grid"></div>${footHTML()}`, v => {
    $('#sort').value = S.sort; updateGrid();
    const sl = $('.bn', v); if (sl) S.cleanup = Motion.slider(sl);
    if (S.scrollTo) { const t = $('#' + S.scrollTo); S.scrollTo = null; setTimeout(() => t && t.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); }
  });
};
act.tocat = () => $('#catalog') && $('#catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
const toCatalog = () => { if (S.page === 'home') { updateGrid(); act.tocat(); } else { S.scrollTo = 'catalog'; go('home'); } };
act.setcat = b => { S.cat = b.dataset.c; S.fav = false; toCatalog(); };
act.favs = () => { S.fav = !S.fav; S.cat = ''; toCatalog(); };
act.reset = () => { S.q = ''; S.cat = ''; S.fav = false; $('#q').value = ''; updateGrid(); };
document.addEventListener('change', e => { if (e.target.id === 'sort') { S.sort = e.target.value; updateGrid(); } });

views.cats = ctx => {
  const c = cats(), n = S.wish.filter(id => prod(id)).length;
  ctx.paint(`<div class="pg"><h1 data-s>Katalog</h1><p class="sub" data-s>Pilih kategori untuk menyaring produk.</p><div class="tiles" data-s><button type="button" class="tile" data-a="setcat" data-c=""><span class="av">${ic('grid')}</span><b>Semua produk</b><span class="small muted">${S.products.length} produk</span></button>
${c.map(([k, v]) => `<button type="button" class="tile" data-a="setcat" data-c="${esc(k)}"><span class="av">${esc(k[0].toUpperCase())}</span><b>${esc(k)}</b><span class="small muted">${v} produk</span></button>`).join('')}<button type="button" class="tile" data-a="favs"><span class="av">${ic('heart')}</span><b>Favorit</b><span class="small muted">${n} produk</span></button></div></div>${footHTML()}`);
};

/* ====================== pencarian ====================== */
function suggest() {
  const q = S.q.trim().toLowerCase(), box = $('#sg'); if (!q) { box.hidden = true; return; }
  const l = S.products.filter(p => (p.name + ' ' + p.category).toLowerCase().includes(q)).slice(0, 5);
  box.innerHTML = l.length ? l.map(p => `<button type="button" data-a="pv" data-id="${p.id}"><span style="width:40px;height:40px;border-radius:10px;overflow:hidden;flex:none;display:block">${pic(p, 'thumb')}</span><span class="t">${esc(p.name)}</span><b class="small">${rp(minPrice(p))}</b></button>`).join('') : '<p class="small muted" style="padding:10px">Tidak ada hasil</p>';
  box.hidden = false;
}
act.search = () => { const b = $('#sbar'); b.hidden = !b.hidden; if (!b.hidden) { Motion.fade(b); $('#q').focus(); } else $('#sg').hidden = true; };
function bindShell() {
  const q = $('#q');
  q.addEventListener('input', debounce(() => { S.q = q.value; suggest(); if (S.page === 'home') updateGrid(); }, 110));
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { $('#sg').hidden = true; S.q = q.value; toCatalog(); q.blur(); } if (e.key === 'Escape') { $('#sg').hidden = true; $('#sbar').hidden = true; q.blur(); } });
  document.addEventListener('click', e => { if (!e.target.closest('.sbar') && !e.target.closest('[data-a=search]')) $('#sg').hidden = true; if (e.target.closest('#sg [data-a]')) { $('#sg').hidden = true; $('#sbar').hidden = true; } });
  document.addEventListener('keydown', e => { if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !Modal.isOpen) { e.preventDefault(); $('#sbar').hidden = false; q.focus(); } });
  API.bus.addEventListener('net', e => setNet(e.detail));
}

/* ====================== favorit ====================== */
act.wish = (b, e) => {
  e && e.stopPropagation();
  const id = b.dataset.id, i = S.wish.indexOf(id); i < 0 ? S.wish.push(id) : S.wish.splice(i, 1); save('estore.wish', S.wish);
  const on = i < 0; $$(`[data-a="wish"][data-id="${id}"]`).forEach(h => { h.classList.toggle('on', on); h.setAttribute('aria-pressed', on); Motion.bump(h); });
  if (S.page === 'home') { $('#chips').innerHTML = chipsHTML(); if (S.fav) updateGrid(); }
  toast(on ? 'Ditambahkan ke favorit' : 'Dihapus dari favorit');
};

/* ====================== detail produk + varian ====================== */
const selVar = p => vars(p).find(v => v.id === S.pvid) || null;
function priceBox(p) {
  const v = selVar(p), price = unit(p, v), strike = strikeOf(p, v), d = pctOf(price, strike);
  return `<div class="price"><b>${rp(price)}</b>${strike > price ? `<s class="old">${rp(strike)}</s><span class="disc">-${d}%</span>` : ''}</div>`;
}
function openProduct(id) {
  const p = prod(id); if (!p) return; S.pq = 1;
  S.pvid = vars(p).length ? (vars(p).find(v => v.stock !== 0) || vars(p)[0]).id : '';
  const gal = [p.image_url, ...(p.gallery || [])].filter(Boolean), w = S.wish.includes(id), so = soldOut(p);
  Modal.open(`${dh('Detail produk')}<div class="db"><div class="pvx">
<div><div class="pvm" id="pvm">${pic(p, '', true)}</div>${gal.length > 1 ? `<div class="pvt">${gal.map((g, i) => `<button type="button" class="${i ? '' : 'on'}" data-a="pth" data-src="${esc(g)}" aria-label="Foto ${i + 1}"><img src="${esc(g)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}</div>
<div class="pvi"><div class="row fw"><span class="tag gold">${esc(p.category)}</span>${p.badge ? `<span class="bdg">${esc(p.badge)}</span>` : ''}<span id="pvst">${stockTag(p, selVar(p))}</span></div>
<h2>${esc(p.name)}</h2><div class="meta">${rate(p)}</div><div id="pvp">${priceBox(p)}</div>
${vars(p).length ? `<div class="k">Pilih paket</div><div class="vr" id="pvv">${vars(p).map(v => varBtn(v)).join('')}</div>` : ''}
<div class="facts">${p.version ? `<span class="tag">v${esc(p.version)}</span>` : ''}${p.compat ? `<span class="tag">${esc(p.compat)}</span>` : ''}${p.has_license ? `<span class="tag info">${ic('key')} Lisensi</span>` : ''}<span class="tag ok">${ic('bolt')} Auto-delivery</span>${p.auto_update ? '<span class="tag">Update gratis</span>' : ''}</div>
${p.description ? `<p class="muted" style="white-space:pre-wrap">${esc(p.description)}</p>` : ''}
${p.changelog ? `<details class="acc"><summary>Changelog ${ic('chev')}</summary><p>${esc(p.changelog)}</p></details>` : ''}
<div class="row fw mt"><div class="qty"><button type="button" data-a="pq" data-d="-1" aria-label="Kurangi">${ic('minus')}</button><b id="pqv">1</b><button type="button" data-a="pq" data-d="1" aria-label="Tambah">${ic('plus')}</button></div>
<button type="button" class="btn grow" data-a="padd" data-id="${id}" ${so ? 'disabled' : ''}>${ic('bag')} Tambah ke keranjang</button>
<button type="button" class="btn ghost icon hb2 ${w ? 'on' : ''}" data-a="wish" data-id="${id}" aria-label="Favorit">${ic('heart')}</button></div>
<button type="button" class="btn ghost block mt" data-a="pbuy" data-id="${id}" ${so ? 'disabled' : ''}>${ic('bolt')} Beli sekarang</button></div>
<div class="pvr"><h3 style="margin-bottom:6px">Ulasan pembeli</h3><div id="pvrl">${skel(1)}</div></div></div></div>`, { wide: true, label: p.name });
  API.reviews(id).then(r => {
    const box = $('#pvrl'); if (!box || !Modal.isOpen) return;
    box.innerHTML = r.length ? r.map(x => `<div class="rv"><div class="row sp"><span class="stars">${'★'.repeat(x.rating)}${'☆'.repeat(5 - x.rating)}</span><span class="small dim">${esc(x.customer_name || x.email || 'Pembeli')} · ${fmtDate(x.created_at)}</span></div>${x.comment ? `<p class="small muted" style="margin-top:4px">${esc(x.comment)}</p>` : ''}</div>`).join('') : '<p class="small muted">Belum ada ulasan.</p>';
  }).catch(() => { const b = $('#pvrl'); if (b) b.innerHTML = '<p class="small muted">Ulasan tidak dapat dimuat.</p>'; });
}
const varBtn = v => `<button type="button" class="vo ${v.id === S.pvid ? 'on' : ''}" data-a="pvv" data-v="${v.id}" ${v.stock === 0 ? 'disabled' : ''}><span>${esc(v.name)} ${v.stock === 0 ? '<span class="tag bad">Habis</span>' : ''}</span><span><b>${rp(v.price)}</b>${v.strike_price > v.price ? `<s>${rp(v.strike_price)}</s>` : ''}</span></button>`;
act.pv = (b, e) => { e && e.stopPropagation(); openProduct(b.dataset.id); };
act.pvv = b => {
  const p = prod($('[data-a=padd]').dataset.id); S.pvid = b.dataset.v;
  $('#pvv').innerHTML = vars(p).map(varBtn).join(''); $('#pvp').innerHTML = priceBox(p); $('#pvst').innerHTML = stockTag(p, selVar(p)); S.pq = 1; $('#pqv').textContent = 1;
};
act.pth = b => { $$('.pvt button').forEach(x => x.classList.toggle('on', x === b)); const m = $('#pvm'); m.innerHTML = `<img src="${esc(b.dataset.src)}" alt="" data-n="foto" data-c="">`; Motion.fade(m.firstChild); };
act.pq = b => { const p = prod($('[data-a=padd]').dataset.id), s = p ? stockOf(p, selVar(p)) : -1, max = s === -1 ? 99 : Math.max(1, s); S.pq = Math.max(1, Math.min(max, S.pq + +b.dataset.d)); $('#pqv').textContent = S.pq; };
act.padd = b => { addCart(b.dataset.id, S.pvid, S.pq); Modal.close(); };
act.pbuy = b => { addCart(b.dataset.id, S.pvid, S.pq, true); Modal.close(); setTimeout(openCart, 360); };
act.add = (b, e) => { e && e.stopPropagation(); addCart(b.dataset.id, '', 1); };

/* ====================== keranjang ====================== */
const keyOf = (pid, vid) => (vid ? pid + '|' + vid : pid);
const cartLines = () => Object.entries(S.cart).map(([key, q]) => { const [pid, vid] = key.split('|'), p = prod(pid), v = vid && p ? vars(p).find(x => x.id === vid) : null; return { key, p, v, q, price: p ? unit(p, v) : 0 }; }).filter(x => x.p && x.q > 0 && (x.key.indexOf('|') < 0 || x.v));
const cartCount = () => cartLines().reduce((n, x) => n + x.q, 0);
const sub = () => cartLines().reduce((n, x) => n + x.price * x.q, 0);
const pruneCart = () => { const ok = new Set(cartLines().map(x => x.key)); Object.keys(S.cart).forEach(k => { if (!ok.has(k)) delete S.cart[k]; }); save('estore.cart', S.cart); };
function addCart(pid, vid, n = 1, silent) {
  const p = prod(pid); if (!p) return;
  const v = vid ? vars(p).find(x => x.id === vid) : null, s = stockOf(p, v), key = keyOf(pid, v ? v.id : '');
  if (s === 0) return toast('Stok habis', 'err');
  const max = s === -1 ? 99 : Math.min(99, s);
  let q = (S.cart[key] || 0) + n; if (q > max) { q = max; toast('Maksimal ' + max + ' untuk produk ini'); }
  q <= 0 ? delete S.cart[key] : (S.cart[key] = q);
  save('estore.cart', S.cart); updateBadges(true);
  if (!silent && n > 0) toast(p.name + ' masuk keranjang', 'ok');
  if (Drawer.isOpen) renderCart(); revalCoupon();
}
const offline = () => st().maintenance_mode || st().payments_enabled === false;
function cartHTML() {
  const L = cartLines(), s = sub(), d = S.coupon ? Math.min(S.coupon.discount, s) : 0;
  const body = L.length ? L.map(({ key, p, v, q, price }) => `<div class="ci card">${pic(p, '')}<div><b>${esc(p.name)}${v ? ' · ' + esc(v.name) : ''}</b><small>${rp(price)}</small></div>
<div class="col" style="align-items:flex-end;gap:4px"><div class="qty"><button type="button" data-a="cdec" data-k="${esc(key)}" aria-label="Kurangi">${ic('minus')}</button><b>${q}</b><button type="button" data-a="cinc" data-k="${esc(key)}" aria-label="Tambah">${ic('plus')}</button></div><button type="button" class="link" data-a="cdel" data-k="${esc(key)}">Hapus</button></div></div>`).join('')
    : `<div class="empty">${ic('bag')}<b>Keranjang kosong</b><p>Tambahkan produk dari katalog.</p><button type="button" class="btn" data-a="cshop">Lihat katalog</button></div>`;
  const cpn = L.length ? `<div class="cpn"><label class="sr" for="cp_c">Kode voucher</label><input class="inp" id="cp_c" placeholder="Kode voucher" value="${S.coupon ? esc(S.coupon.code) : ''}" ${S.coupon ? 'disabled' : ''} autocapitalize="characters"><button type="button" class="btn ghost" data-a="${S.coupon ? 'cprm' : 'cpap'}">${S.coupon ? 'Hapus' : 'Terapkan'}</button></div>` : '';
  const foot = L.length ? `<div class="df col"><div class="tot"><div><span class="muted">Subtotal</span><span>${rp(s)}</span></div>${d ? `<div><span class="muted">Voucher ${esc(S.coupon.code)}</span><span style="color:var(--ok)">-${rp(d)}</span></div>` : ''}<div class="g"><span>Total</span><span>${rp(s - d)}</span></div></div><button type="button" class="btn lg block" data-a="tocheckout" ${offline() ? 'disabled' : ''}>${offline() ? 'Pembayaran dinonaktifkan' : `${ic('lock')} Checkout`}</button></div>` : '';
  return `${dh('Keranjang', L.length ? `<span class="tag">${cartCount()} item</span>` : '')}<div class="db">${body}${cpn}</div>${foot}`;
}
function openCart() { Drawer.open(cartHTML(), { label: 'Keranjang' }); }
function renderCart() { Drawer.set(cartHTML()); }
let rvT;
function revalCoupon() {
  if (!S.coupon) return; clearTimeout(rvT);
  rvT = setTimeout(async () => {
    const L = cartLines(); if (!L.length) { S.coupon = null; return renderCart(); }
    try { const r = await API.couponCheck(S.coupon.code, L.map(x => ({ id: x.p.id, variant_id: x.v ? x.v.id : '', qty: x.q }))); S.coupon = { code: r.code, discount: r.discount }; }
    catch (e) { S.coupon = null; toast(e.message, 'err'); }
    if (Drawer.isOpen) renderCart();
  }, 350);
}
const items = () => cartLines().map(x => ({ id: x.p.id, variant_id: x.v ? x.v.id : '', qty: x.q }));
act.cinc = b => { const [pid, vid] = b.dataset.k.split('|'); addCart(pid, vid || '', 1, true); };
act.cdec = b => { const [pid, vid] = b.dataset.k.split('|'); addCart(pid, vid || '', -1, true); };
act.cdel = b => { delete S.cart[b.dataset.k]; save('estore.cart', S.cart); updateBadges(); renderCart(); revalCoupon(); };
act.cshop = () => { Drawer.close(); go('cats'); };
act.hcart = openCart;
act.cpap = b => run(async () => {
  const c = val('cp_c').trim(); if (!c) throw new Error('Masukkan kode voucher');
  const r = await API.couponCheck(c, items()); S.coupon = { code: r.code, discount: r.discount }; renderCart(); toast('Voucher dipakai — hemat ' + rp(r.discount), 'ok');
}, b);
act.cprm = () => { S.coupon = null; renderCart(); };
act.terms = () => Modal.open(`${dh('Syarat & Ketentuan')}<div class="db"><p class="muted" style="white-space:pre-wrap">${esc(st().terms_text || 'Produk digital bersifat final: tidak ada refund setelah file/lisensi dikirim.')}</p></div>`, { label: 'Syarat dan Ketentuan' });

/* ====================== checkout (wajib nama pembeli) ====================== */
const gwOf = id => gws().find(g => g.id === id);
function checkoutHTML() {
  const s = sub(), d = S.coupon ? Math.min(S.coupon.discount, s) : 0, g = gwOf(S.gw), L = cartLines(), uc = g && !['tripay', 'duitku', 'midtrans', 'pakasir', 'paypal'].includes(g.id);
  return `${dh('Checkout')}<div class="db">
<div class="soft" style="padding:12px;margin-bottom:14px">${L.map(x => `<div class="row sp small" style="padding:3px 0"><span>${esc(x.p.name)}${x.v ? ' · ' + esc(x.v.name) : ''} <span class="dim">×${x.q}</span></span><b>${rp(x.price * x.q)}</b></div>`).join('')}</div>
<label class="fld" for="co_name"><span>Nama lengkap pembeli <b style="color:var(--bad)">*</b></span><input class="inp" id="co_name" autocomplete="name" maxlength="80" placeholder="Nama sesuai identitas Anda" value="${esc(S.buyer.name)}"></label><div class="hint" id="h_co"></div>
<label class="fld" for="co_note"><span>Catatan / username game (opsional)</span><input class="inp" id="co_note" maxlength="120" placeholder="Contoh: Steve123 (Minecraft)" value="${esc(S.buyer.note)}"></label>
<div class="k">Metode pembayaran</div>
<div class="gwl">${gws().length ? gws().map(x => `<button type="button" class="gw ${x.id === S.gw ? 'on' : ''}" data-a="gwsel" data-g="${x.id}">${ic('wallet')}<span class="grow"><b>${esc(x.label)}</b><small>${esc(x.desc || '')}</small></span>${x.id === S.gw ? ic('check') : ''}</button>`).join('') : '<p class="small muted">Belum ada metode pembayaran aktif. Hubungi admin.</p>'}</div>
${g && g.methods && g.methods.length ? `<div class="chips">${g.methods.map(m => `<button type="button" class="chip ${S.method === m[0] ? 'on' : ''}" data-a="gwm" data-m="${esc(m[0])}">${esc(m[1])}</button>`).join('')}</div>` : ''}
${chk('cag', 'Saya setuju dengan <a href="#" data-a="terms">Syarat & Ketentuan</a>', S.agree)}
<div class="tot"><div><span class="muted">Subtotal</span><span>${rp(s)}</span></div>${d ? `<div><span class="muted">Voucher ${esc(S.coupon.code)}</span><span style="color:var(--ok)">-${rp(d)}</span></div>` : ''}${uc ? '<div><span class="muted small">Kode unik ditambahkan saat pembayaran</span><span></span></div>' : ''}<div class="g"><span>Total</span><span>${rp(s - d)}</span></div></div></div>
<div class="df"><button type="button" class="btn ghost" data-a="mx">Kembali</button><button type="button" class="btn" id="co_pay" data-a="pay" disabled>${ic('lock')} Bayar ${rp(s - d)}</button></div>`;
}
const coValid = () => val('co_name').trim().length >= 2 && !!$('#cag') && $('#cag').checked && !!gwOf(S.gw) && (!(gwOf(S.gw).methods || []).length || !!S.method) && cartLines().length > 0;
const coSync = () => { const b = $('#co_pay'); if (b && !b.dataset.busy) b.disabled = !coValid(); const h = $('#h_co'); if (h) { const n = val('co_name').trim(); h.className = 'hint ' + (n && n.length < 2 ? 'err' : ''); h.textContent = n && n.length < 2 ? 'Nama minimal 2 karakter' : ''; } };
const coKeep = () => { if ($('#co_name')) { S.buyer.name = val('co_name'); S.buyer.note = val('co_note'); S.agree = !!($('#cag') && $('#cag').checked); } };
function openCheckout() {
  if (!cartLines().length) return toast('Keranjang kosong', 'err');
  if (!S.buyer.name && S.me && S.me.name) S.buyer.name = S.me.name;
  if (!gwOf(S.gw)) { S.gw = gws()[0] ? gws()[0].id : ''; S.method = ((gwOf(S.gw) || {}).methods || [[]])[0][0] || ''; }
  Modal.open(checkoutHTML(), { label: 'Checkout' }); coSync();
}
const rerenderCo = () => { coKeep(); Modal.set(checkoutHTML()); coSync(); };
act.tocheckout = () => {
  if (offline()) return toast('Pembayaran sedang dinonaktifkan', 'err');
  Drawer.close();
  setTimeout(() => { if (!S.me) ES.openAuth({ tab: 'signup', cb: openCheckout }); else openCheckout(); }, 340);
};
act.gwsel = b => { coKeep(); S.gw = b.dataset.g; S.method = ((gwOf(S.gw) || {}).methods || [[]])[0][0] || ''; rerenderCo(); };
act.gwm = b => { S.method = b.dataset.m; rerenderCo(); };
document.addEventListener('input', e => { if (e.target.id === 'co_name' || e.target.id === 'co_note') coSync(); });
document.addEventListener('change', e => { if (e.target.id === 'cag') { S.agree = e.target.checked; coSync(); } });
act.pay = b => run(async () => {
  coKeep(); const name = S.buyer.name.trim();
  if (name.length < 2) { Motion.shake($('#co_name')); throw new Error('Nama pembeli wajib diisi (minimal 2 karakter)'); }
  if (!S.agree) throw new Error('Setujui Syarat & Ketentuan terlebih dulu');
  if (!gwOf(S.gw)) throw new Error('Pilih metode pembayaran');
  const { order } = await API.checkout({ items: items(), coupon: S.coupon ? S.coupon.code : '', agree: true, gateway: S.gw, method: S.method, customer_name: name, buyer_note: S.buyer.note.trim() });
  S.cart = {}; S.coupon = null; save('estore.cart', S.cart); updateBadges(); Modal.close(); setTimeout(() => openPay(order), 340);
}, b);

/* ====================== pembayaran & pengiriman otomatis ====================== */
let payT = 0, pollT = 0;
const stopPay = () => { clearInterval(payT); clearInterval(pollT); payT = pollT = 0; };
const deliveredHTML = o => (o.delivered || []).map(x => `<div class="mt"><div class="small muted">${ic('key')} ${esc(x.name || 'Produk')}</div><div class="dlv">${esc(x.content)}</div><button type="button" class="btn sm ghost mt" data-a="cpy" data-t="${esc(x.content)}">${ic('copy')} Salin</button></div>`).join('');
function payHTML(o) {
  const s = st(), pd = o.payment_data || {}, m = o.payment_mode, manual = ['manual', 'qris_auto', 'crypto'].includes(m);
  return `${dh('Pembayaran')}<div class="db"><div class="center"><span class="muted small">Invoice ${esc(o.reference)}</span><div style="font-size:30px;font-weight:600;letter-spacing:-.03em;margin:4px 0;color:var(--g1)">${rp(pd.pay_amount || o.total_amount)}</div>
<button type="button" class="link" data-a="cpy" data-t="${pd.pay_amount || o.total_amount}">${ic('copy')} Salin nominal</button>${o.unique_code ? `<p class="small muted">Termasuk kode unik ${o.unique_code} — bayar persis sesuai nominal.</p>` : ''}
<div class="tag gold mt" style="height:28px">${ic('clock')} Bayar dalam <b id="pcd">--:--</b></div></div>
${pd.qr_string ? '<div class="qr" id="qrbox"></div>' : pd.qr_url ? `<div class="qr"><img src="${esc(pd.qr_url)}" alt="QRIS" width="220" height="220"></div>` : ''}
${pd.va ? `<div class="soft mt2 center" style="padding:14px"><div class="small muted">${esc(pd.bank || 'Virtual Account')}</div><b style="font-size:22px;letter-spacing:.04em">${esc(pd.va)}</b><br><button type="button" class="link" data-a="cpy" data-t="${esc(pd.va)}">${ic('copy')} Salin nomor</button></div>` : ''}
${pd.pay_code && !pd.va ? `<div class="soft mt2 center" style="padding:14px"><div class="small muted">Kode pembayaran</div><b style="font-size:20px">${esc(pd.pay_code)}</b></div>` : ''}
${urlOk(o.payment_url) ? `<a class="btn lg block mt2" href="${esc(o.payment_url)}" target="_blank" rel="noopener" data-native>${ic('ext')} Buka halaman pembayaran</a>` : ''}
${(m === 'manual' || m === 'qris_auto') && s.manual_qris_url && urlOk(s.manual_qris_url) ? `<div class="qr"><img src="${esc(s.manual_qris_url)}" alt="QRIS pembayaran" width="240"></div>` : ''}
${(m === 'manual' || m === 'qris_auto') && s.manual_bank_info ? `<div class="soft mt" style="padding:14px;white-space:pre-wrap;font-size:14px">${esc(s.manual_bank_info)}</div>` : ''}
${m === 'crypto' && s.crypto_info ? `<div class="soft mt" style="padding:14px;white-space:pre-wrap;font-size:14px;word-break:break-all">${esc(s.crypto_info)}</div>` : ''}
${manual && m !== 'qris_auto' ? `<label class="fld mt2" for="pf_n"><span>Catatan pembayaran (opsional)</span><input class="inp" id="pf_n" placeholder="Nama pengirim / bank / TXID"></label><button type="button" class="btn ghost block" data-a="proof" data-id="${o.id}">Saya sudah membayar</button>` : ''}
<p class="small muted center mt">Status diperbarui otomatis. Anda boleh menutup jendela ini — produk tetap muncul di Pesanan setelah selesai.</p></div>`;
}
function paidHTML(o, lic) {
  return `${dh('Pembayaran berhasil')}<div class="db center"><div class="authx" style="color:var(--ok);border-color:rgba(111,207,151,.4);background:rgba(111,207,151,.1)">${ic('check')}</div><h3>Terima kasih, ${esc(o.customer_name || '')}!</h3><p class="muted small">Pesanan ${esc(o.reference)} selesai. Produk Anda siap.</p>
<div class="col mt" style="text-align:left">${o.items.map(i => `<div class="it" style="border:0;padding:4px 0"><span>${esc(i.name)}${i.variant_name ? ' · ' + esc(i.variant_name) : ''} ×${i.qty}</span>${i.delivery_type === 'stock' ? '' : `<button type="button" class="btn sm" data-a="dl" data-o="${o.id}" data-p="${i.id}">${ic('download')} Unduh</button>`}</div>`).join('')}${deliveredHTML(o)}
${(lic || []).filter(l => l.order_id === o.id).map(l => `<div class="lic soft">${ic('key')}<code>${esc(l.license_key)}</code><button type="button" class="btn sm ghost icon" data-a="cpy" data-t="${esc(l.license_key)}" aria-label="Salin lisensi">${ic('copy')}</button></div>`).join('')}</div>
<button type="button" class="btn ghost block mt2" data-a="toorders">Lihat semua pesanan</button></div>`;
}
function openPay(o) {
  stopPay(); Modal.open(payHTML(o), { label: 'Pembayaran', onClose: stopPay });
  const pd = o.payment_data || {}; if (pd.qr_string && window.QRCode && $('#qrbox')) { try { new QRCode($('#qrbox'), { text: pd.qr_string, width: 220, height: 220, correctLevel: QRCode.CorrectLevel.M }); } catch { /* QR gagal: nomor tetap tersedia */ } }
  const exp = o.expires_at ? new Date(o.expires_at).getTime() : 0;
  const tick = () => { const e = $('#pcd'); if (!e) return; const m = Math.max(0, exp - Date.now()); e.textContent = exp ? String(Math.floor(m / 6e4)).padStart(2, '0') + ':' + String(Math.floor(m % 6e4 / 1e3)).padStart(2, '0') : '--:--'; };
  tick(); payT = setInterval(tick, 1000);
  pollT = setInterval(async () => {
    try {
      const d = await API.my(), x = d.orders.find(z => z.id === o.id); S.my = d; if (!x || !Modal.isOpen) return;
      if (x.status === 'PAID') { stopPay(); Modal.set(paidHTML(x, d.licenses)); toast('Pembayaran diterima — pesanan selesai', 'ok'); if (S.page === 'orders') route(); }
      else if (x.status === 'EXPIRED') { stopPay(); Modal.set(`${dh('Pesanan kedaluwarsa')}<div class="db center"><div class="empty">${ic('clock')}<b>Waktu pembayaran habis</b><p>Silakan buat pesanan baru.</p><button type="button" class="btn" data-a="mx">Tutup</button></div></div>`); }
    } catch { /* jaringan putus: coba lagi di putaran berikutnya */ }
  }, 4000);
}
act.opay = b => { const o = (S.my?.orders || []).find(x => x.id === b.dataset.id); if (o) openPay(o); };
act.proof = b => run(async () => { await API.proof(b.dataset.id, val('pf_n')); toast('Terkirim — admin akan memeriksa pembayaran Anda', 'ok'); }, b);
act.cpy = b => copy(b.dataset.t);
act.toorders = () => { Modal.close(); go('orders'); };
act.dl = b => run(async () => {
  const url = await API.downloadUrl(b.dataset.o, b.dataset.p);
  const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
}, b);

/* ====================== pesanan, cek invoice ====================== */
const loginWall = (icn, t, p) => `<div class="empty" data-s>${ic(icn)}<b>${t}</b><p>${p}</p><button type="button" class="btn" data-a="login">${ic('user')} Masuk / Daftar</button></div>`;
act.login = () => ES.openAuth({});
function orderCard(o, L, opt = {}) {
  const step = o.status === 'PAID' ? 3 : o.status === 'PENDING' ? 1 : 0, lic = (L || []).filter(l => l.order_id === o.id), urls = opt.urls || {};
  const dlBtn = i => { if (o.status !== 'PAID' || i.delivery_type === 'stock') return ''; return opt.urls ? (urls[i.id] ? `<a class="btn sm" href="${esc(urls[i.id])}" target="_blank" rel="noopener" data-native>${ic('download')} Unduh</a>` : '') : `<button type="button" class="btn sm" data-a="dl" data-o="${o.id}" data-p="${i.id}">${ic('download')} Unduh</button>`; };
  return `<article class="oc card" data-s><div class="row sp fw"><div><b>${esc(o.reference)}</b><div class="small dim">${fmtDate(o.created_at)}${o.customer_name ? ' · ' + esc(o.customer_name) : ''}</div></div>${tagStatus(o.status)}</div>
<div class="steps ${o.status === 'EXPIRED' ? 'bad' : ''}"><div class="on">Dibuat</div><div class="${step >= 2 || o.status === 'EXPIRED' ? 'on' : ''}">${o.status === 'EXPIRED' ? 'Kedaluwarsa' : 'Dibayar'}</div><div class="${step >= 3 ? 'on' : ''}">Selesai</div></div>
${o.items.map(i => `<div class="it"><span>${esc(i.name)}${i.variant_name ? ' · ' + esc(i.variant_name) : ''} <span class="dim">×${i.qty}</span></span><span class="row">${dlBtn(i)}${o.status === 'PAID' && !opt.urls ? `<button type="button" class="btn sm ghost" data-a="rvw" data-o="${o.id}" data-p="${i.id}" data-n="${esc(i.name)}">${ic('star')} Ulas</button>` : ''}${o.status !== 'PAID' ? `<b class="small">${rp(i.price * i.qty)}</b>` : ''}</span></div>`).join('')}
${o.status === 'PAID' ? deliveredHTML(o) : ''}
${lic.map(l => { const nm = (o.items.find(i => i.id === l.product_id) || {}).name || 'Lisensi'; return `<div class="lic soft">${ic('key')}<span class="small muted">${esc(nm)}</span><code>${esc(l.license_key)}</code><button type="button" class="btn sm ghost icon" data-a="cpy" data-t="${esc(l.license_key)}" aria-label="Salin">${ic('copy')}</button></div>`; }).join('')}
${o.buyer_note ? `<p class="small muted mt">Catatan: ${esc(o.buyer_note)}</p>` : ''}
<div class="row sp fw mt"><span class="muted small">Total</span><b style="color:var(--g1)">${rp(o.total_amount)}</b></div>
${o.status === 'PENDING' && !opt.urls ? `<button type="button" class="btn block mt" data-a="opay" data-id="${o.id}">Lihat pembayaran</button>${o.proof_note ? `<p class="small muted mt">${esc(o.proof_note)}</p>` : ''}` : ''}</article>`;
}
function ordersHTML(d) {
  const f = S.of || '', os = d.orders.filter(o => !f || o.status === f);
  const chips = [['', 'Semua'], ['PAID', 'Selesai'], ['PENDING', 'Menunggu'], ['EXPIRED', 'Kedaluwarsa']].map(([k, l]) => `<button type="button" class="chip ${f === k ? 'on' : ''}" data-a="ofl" data-f="${k}">${l}</button>`).join('');
  return `<div class="pg"><h1 data-s>Pesanan Saya</h1><p class="sub" data-s>Unduh produk, lihat kode/akun, lisensi, dan riwayat pembelian.</p><div class="chips" data-s>${chips}</div>
${os.length ? os.map(o => orderCard(o, d.licenses)).join('') : `<div class="empty" data-s>${ic('receipt')}<b>${d.orders.length ? 'Tidak ada pesanan pada filter ini' : 'Belum ada pesanan'}</b>${d.orders.length ? '' : '<button type="button" class="btn" data-a="cshop">Mulai belanja</button>'}</div>`}</div>`;
}
views.orders = async ctx => {
  if (!S.me) return ctx.paint(loginWall('receipt', 'Masuk untuk melihat pesanan', 'Atau gunakan menu Cek Pesanan dengan nomor invoice + email.'));
  ctx.paint(`<div class="pg"><h1 data-s>Pesanan Saya</h1>${skel(3)}</div>`);
  const d = await API.my(); S.my = d; ctx.paint(ordersHTML(d));
  if (d.orders.some(o => o.status === 'PENDING')) {
    const t = setInterval(async () => { try { const n = await API.my(); if (JSON.stringify(n.orders.map(o => o.status)) !== JSON.stringify(S.my.orders.map(o => o.status))) { S.my = n; if (ctx.ok()) ctx.paint(ordersHTML(n)); } } catch { /* abaikan */ } }, 8000);
    S.cleanup = () => clearInterval(t);
  }
};
act.ofl = b => { S.of = b.dataset.f; if (S.my) { const v = $('#view'); v.innerHTML = ordersHTML(S.my); Motion.page(v, true); } };

views.track = ctx => {
  ctx.paint(`<div class="pg"><h1 data-s>Cek Pesanan</h1><p class="sub" data-s>Lacak status dan ambil produk digital Anda — tanpa login.</p>
<div class="card lookup" data-s><label class="fld" for="tr_ref"><span>Nomor Invoice</span><input class="inp" id="tr_ref" placeholder="INV-XXXXXXXX" autocapitalize="characters" autocomplete="off" value="${esc(S.trk ? S.trk.ref : '')}"></label>
<label class="fld" for="tr_em"><span>Email pembeli</span><input class="inp" id="tr_em" type="email" inputmode="email" placeholder="email@anda.com" value="${esc(S.trk ? S.trk.em : (S.me ? S.me.email : ''))}"></label><button type="button" class="btn lg block" data-a="trgo">${ic('search')} Cek pesanan</button></div><div id="trres" style="margin-top:16px"></div></div>${footHTML()}`);
};
act.trgo = b => run(async () => {
  const ref = val('tr_ref').trim().toUpperCase(), em = val('tr_em').trim();
  if (ref.length < 6) { Motion.shake($('#tr_ref')); throw new Error('Masukkan nomor invoice'); }
  if (!ES.emailOk(em)) { Motion.shake($('#tr_em')); throw new Error('Masukkan email yang valid'); }
  S.trk = { ref, em };
  const r = await API.lookup(ref, em), box = $('#trres'); S.trkO = r;
  box.innerHTML = orderCard(r.order, r.licenses, { urls: r.urls || {} }); Motion.page(box, true);
  if (r.order.status === 'PENDING') { clearInterval(S.trkT); S.trkT = setInterval(async () => { if (S.page !== 'track') return clearInterval(S.trkT); try { const n = await API.lookup(ref, em); if (n.order.status !== 'PENDING') { clearInterval(S.trkT); const bx = $('#trres'); if (bx) bx.innerHTML = orderCard(n.order, n.licenses, { urls: n.urls || {} }); } } catch { /* abaikan */ } }, 6000); }
}, b);

/* ====================== ulasan ====================== */
act.rvw = b => {
  S.rv = { o: b.dataset.o, p: b.dataset.p, r: 5 };
  Modal.open(`${dh('Beri ulasan')}<div class="db"><p class="muted small">${esc(b.dataset.n)}</p><div class="row mt mb" id="rvs">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="btn ghost icon rs" data-a="rvr" data-r="${n}" aria-label="${n} bintang">${ic('star')}</button>`).join('')}</div>
<label class="fld" for="rv_c"><span>Komentar (opsional)</span><textarea class="inp" id="rv_c" maxlength="500"></textarea></label><button type="button" class="btn block" data-a="rvsend">Kirim ulasan</button></div>`, { label: 'Ulasan' });
  paintStars();
};
const paintStars = () => $$('.rs').forEach((e, i) => { e.querySelector('svg').style.fill = i < S.rv.r ? 'currentColor' : 'none'; });
act.rvr = b => { S.rv.r = +b.dataset.r; paintStars(); };
act.rvsend = b => run(async () => { await API.addReview({ order_id: S.rv.o, product_id: S.rv.p, rating: S.rv.r, comment: val('rv_c') }); Modal.close(); toast('Terima kasih atas ulasan Anda!', 'ok'); loadData(); }, b);

/* ====================== bantuan & tiket ====================== */
const tkRow = t => `<button type="button" class="tki" data-a="tko" data-id="${t.id}"><span class="id">${tkCode(t)}</span>${tagStatus(t.status)}<b>${esc(t.subject)}</b><span class="tm"><span>${esc(CATS[t.category] || 'Umum')}</span><span>${fmtDate(t.updated_at || t.created_at)}</span></span></button>`;
views.help = async ctx => {
  const s = st(), top = `<div class="pg"><h1 data-s>Bantuan</h1><p class="sub" data-s>Jawaban cepat dan tiket dukungan.</p>
<div class="steps3" data-s><div class="card"><b>1</b><h4>Pilih produk</h4><p class="small muted">Telusuri katalog, pilih paket.</p></div><div class="card"><b>2</b><h4>Bayar</h4><p class="small muted">QRIS / e-wallet / VA / transfer.</p></div><div class="card"><b>3</b><h4>Terima otomatis</h4><p class="small muted">Produk muncul di Pesanan & email.</p></div></div>
<div class="sec" data-s><h2>Pertanyaan umum</h2></div><div data-s>${FAQ.map(([q, a], i) => `<div class="faq"><button type="button" data-a="faq" aria-expanded="false">${q}${ic('chev')}</button><div><p>${a}</p></div></div>`).join('')}</div>
${s.whatsapp_url || s.discord_invite_url ? `<div class="row fw mt" data-s>${s.whatsapp_url ? `<a class="btn ghost" href="${esc(s.whatsapp_url)}" target="_blank" rel="noopener" data-native>${ic('chat')} WhatsApp</a>` : ''}${s.discord_invite_url ? `<a class="btn ghost" href="${esc(s.discord_invite_url)}" target="_blank" rel="noopener" data-native>${ic('chat')} Discord</a>` : ''}</div>` : ''}
<div class="sec" data-s><h2>Tiket bantuan</h2></div>`;
  if (!S.me) return ctx.paint(top + loginWall('chat', 'Masuk untuk membuat tiket', 'Tiket dan balasan admin tersimpan di akun Anda.') + '</div>' + footHTML());
  ctx.paint(top + skel(1) + '</div>');
  const T = await API.tickets(); S.tk = T;
  ctx.paint(top + `<div class="card tkc" data-s><h4 style="margin-bottom:10px">Buat tiket baru</h4>${ES.sel('tk_c', 'Kategori', Object.entries(CATS), 'umum')}<label class="fld" for="tk_s"><span>Subjek</span><input class="inp" id="tk_s" maxlength="120" placeholder="Contoh: Invoice INV-XXXX belum terkirim"></label><label class="fld" for="tk_b"><span>Pesan</span><textarea class="inp" id="tk_b" maxlength="2000" rows="4"></textarea></label><button type="button" class="btn block" data-a="tnew">Kirim tiket</button></div>
${T.length ? `<div class="tkl" data-s>${T.map(tkRow).join('')}</div>` : ''}</div>` + footHTML());
};
act.faq = b => { const box = b.parentElement, open = !box.classList.contains('open'); box.classList.toggle('open', open); b.setAttribute('aria-expanded', open); };
const reloadHelp = () => { if (S.page === 'help') route(); };
act.tnew = b => run(async () => { await API.newTicket(val('tk_s'), val('tk_c'), val('tk_b')); toast('Tiket terkirim', 'ok'); reloadHelp(); }, b);
/* thread percakapan (dipakai pembeli & admin) */
function threadHTML(t, admin) {
  const m = (t.ticket_messages || []).slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at)), mine = admin ? 'admin' : 'buyer';
  return `${dh(`<span class="id" style="font:600 13px ui-monospace,monospace;color:var(--g1)">${tkCode(t)}</span> ${esc(t.subject)}`)}<div class="db"><div class="row fw"><span class="tag">${esc(CATS[t.category] || 'Umum')}</span>${tagStatus(t.status)}${admin ? `<span class="small dim">${esc(t.email || '')}</span>` : ''}</div>
<div class="thr" id="thr">${m.map(x => `<div class="msg ${x.sender_role === mine ? 'me' : ''}"><small>${x.sender_role === 'admin' ? 'Admin' : admin ? 'Pembeli' : 'Anda'} · ${fmtDate(x.created_at)}</small>${esc(x.body)}</div>`).join('')}</div></div>
<div class="df col">${t.status !== 'CLOSED' ? `<div class="row"><label class="sr" for="tr_in">Balas</label><input class="inp grow" id="tr_in" placeholder="Tulis balasan…" maxlength="2000" data-tk="${t.id}"><button type="button" class="btn icon" data-a="trp" data-id="${t.id}" data-adm="${admin ? 1 : ''}" aria-label="Kirim">${ic('send')}</button></div><button type="button" class="btn ghost block" data-a="tcl" data-id="${t.id}" data-adm="${admin ? 1 : ''}">${ic('check')} Tandai Selesai</button>` : '<p class="small muted center">Tiket ini sudah selesai.</p>'}</div>`;
}
let thT = 0;
function openThread(t, admin) {
  clearInterval(thT); S.th = { id: t.id, admin };
  Modal.open(threadHTML(t, admin), { label: 'Tiket', onClose: () => { clearInterval(thT); S.th = null; } });
  const th = $('#thr'); if (th) th.scrollTop = th.scrollHeight;
  thT = setInterval(async () => {   // balasan live
    if (!S.th || !Modal.isOpen) return clearInterval(thT);
    try {
      const L = await API.tickets(), n = L.find(x => x.id === S.th.id); if (!n) return;
      const cur = (n.ticket_messages || []).length, shown = $$('#thr .msg').length, typing = ($('#tr_in') || {}).value;
      if (cur !== shown || n.status !== (S.thSt || n.status)) { const keep = typing; Modal.set(threadHTML(n, S.th.admin)); const i = $('#tr_in'); if (i && keep) i.value = keep; const x = $('#thr'); if (x) x.scrollTop = x.scrollHeight; }
      S.thSt = n.status; S.tk = L;
    } catch { /* abaikan */ }
  }, 5000);
}
act.tko = b => { const t = (S.tk || []).find(x => x.id === b.dataset.id); if (t) openThread(t, false); };
const afterTk = async (admin, id) => { const L = await API.tickets(); S.tk = L; const t = L.find(x => x.id === id); if (t && Modal.isOpen) { Modal.set(threadHTML(t, admin)); const x = $('#thr'); if (x) x.scrollTop = x.scrollHeight; } if (admin) ES.tkChanged && ES.tkChanged(); else reloadHelp(); };
act.trp = b => run(async () => { const i = $('#tr_in'), body = i.value.trim(); if (!body) { Motion.shake(i); throw new Error('Pesan kosong'); } await API.ticketReply(b.dataset.id, body); await afterTk(!!b.dataset.adm, b.dataset.id); }, b);
act.tcl = b => run(async () => { await API.ticketClose(b.dataset.id); toast('Tiket ditandai selesai'); await afterTk(!!b.dataset.adm, b.dataset.id); }, b);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'tr_in') { const b = $('[data-a=trp]'); if (b) { e.preventDefault(); b.click(); } } });

/* ====================== data & boot ====================== */
function applyBoot(b) {
  S.products = b.products || []; S.store = b.store || S.store; S.banners = b.banners || []; S.gws = b.gateways || [];
  pruneCart(); applyBrand(); updateBadges();
}
async function loadData() { applyBoot(await API.bootstrap()); if (S.page === 'home') route(); }
async function boot() {
  Motion.init(); bindShell();
  S.cart = load('estore.cart', {}); S.wish = load('estore.wish', []); S.agree = false;
  renderMenu(); applyBrand(); updateBadges(); updateHeader(); setNet(API.net);
  $('#view').innerHTML = `<div class="pg">${skel(3)}</div>`;
  try { await API.init(); } catch (e) { return fatal(e.message); }
  /* satu gelombang: bootstrap + sesi dimuat bersamaan, render HANYA setelah keduanya selesai → tanpa race */
  const [b, m] = await Promise.allSettled([API.bootstrap(), API.session()]);
  if (b.status !== 'fulfilled') return fatal(b.reason.message || 'Katalog gagal dimuat');
  if (m.status === 'fulfilled') S.me = m.value;
  applyBoot(b.value); renderMenu(); updateHeader();
  API.bus.addEventListener('signedout', () => { S.me = null; S.adminCounts = null; updateHeader(); renderMenu(); if (['orders', 'help', 'admin'].includes(S.page)) route(); });
  window.addEventListener('hashchange', route); route(); refreshAdminCounts();
  setInterval(() => { if (!document.hidden) refreshAdminCounts(); }, 45000);
}
Object.assign(ES, { go, route, loadCatalog: loadData, updateHeader, renderMenu, renderCart, applyBrand, prod, isAdmin, urlOk, stockTag, footHTML, loginWall, openThread, tkCode, CATS, refreshAdminCounts, openCart });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
