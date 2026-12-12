/* Estore v4 — admin.js: Dashboard Admin Dark Luxury (sidebar). Ringkasan · Pesanan · Produk (varian+stok digital) · Banner · Voucher · Lisensi · Tiket · Pengaturan (gateway, OTP, notifikasi). */
(() => {
const { $, $$, esc, rp, fmtDate, val, debounce, ic, pic, fld, area, sel, chk, tagStatus, skel, toast, run, Modal, S, act, views, dh } = ES;
const TABS = [['ov', 'Ringkasan', 'chart'], ['or', 'Pesanan', 'receipt'], ['pr', 'Produk', 'box'], ['bn', 'Banner', 'image'], ['cp', 'Voucher', 'percent'], ['li', 'Lisensi', 'key'], ['tk', 'Tiket', 'chat'], ['st', 'Pengaturan', 'gear']];
const PRESET = ['Minecraft Plugin', 'Resource Pack', 'Skript', 'Akun Premium', 'Lisensi / Key', 'Template Website', 'Aset Digital', 'Digital Lainnya'];
const GW = [
  ['tripay', 'Tripay', 'QRIS, VA (BCA/BRI/BNI/Mandiri/Permata), e-wallet, minimarket', 'TRIPAY_API_KEY, TRIPAY_PRIVATE_KEY, TRIPAY_MERCHANT_CODE', '/api/webhook/tripay'],
  ['duitku', 'Duitku', 'QRIS, VA, e-wallet', 'DUITKU_MERCHANT_CODE, DUITKU_API_KEY', '/api/webhook/duitku'],
  ['midtrans', 'Midtrans', 'QRIS, GoPay, ShopeePay, VA', 'MIDTRANS_SERVER_KEY', '/api/webhook/midtrans'],
  ['pakasir', 'Pakasir (QRIS instan)', 'QRIS otomatis + callback', 'PAKASIR_PROJECT, PAKASIR_API_KEY', '/api/webhook/pakasir'],
  ['qris_auto', 'QRIS Otomatis (mutasi HP)', 'QRIS statis + kode unik, via MacroDroid/Tasker', '(tanpa env — pakai Secret di bawah)', '/api/webhook/mutasi'],
  ['paypal', 'PayPal', 'Pembayaran internasional (USD)', 'PAYPAL_CLIENT_ID, PAYPAL_SECRET', '(otomatis via halaman return)'],
  ['crypto', 'Crypto', 'Alamat wallet + konfirmasi manual admin', '(isi info wallet)', '—'],
  ['manual', 'Transfer / QRIS Manual', 'Konfirmasi manual oleh admin', '—', '—']
];
let tkn = 0;
const empty = (i, t) => `<div class="empty">${ic(i)}<b>${t}</b></div>`;
const nbadge = n => (n ? `<span class="nb">${n > 99 ? '99+' : n}</span>` : '');
const sideHTML = at => { const c = S.adminCounts || { pending: 0, tickets: 0 }; return TABS.map(([k, l, i]) => `<button type="button" role="tab" class="${k === at ? 'on' : ''}" data-a="atb" data-t="${k}">${ic(i)}<span>${l}</span>${k === 'or' ? nbadge(c.pending) : k === 'tk' ? nbadge(c.tickets) : ''}</button>`).join(''); };
const paintSide = () => { const s = $('.asb'); if (s) s.innerHTML = sideHTML(S.at || 'ov'); };
const counts = async () => { await ES.refreshAdminCounts(); paintSide(); };

/* ---------- kerangka ---------- */
views.admin = async ctx => {
  if (!S.me) return ctx.paint(ES.loginWall('shield', 'Area admin', 'Masuk dengan akun admin untuk mengelola toko.'));
  if (!ES.isAdmin()) return ctx.paint(`<div class="empty" data-s>${ic('lock')}<b>Akses ditolak</b><p>Akun ini bukan admin.</p><button type="button" class="btn" data-a="nav" data-p="home">Kembali ke beranda</button></div>`);
  if (!S.me.adminOk) return ctx.paint(`<div class="empty" data-s>${ic('shield')}<b>Verifikasi perangkat admin</b><p>Perangkat ini belum diverifikasi. Kami kirim kode 6 digit ke <b>${esc(S.me.email)}</b>. Cukup sekali per perangkat.</p><button type="button" class="btn lg" data-a="agate">Kirim kode</button></div>`);
  const at = S.at || 'ov'; await counts().catch(() => {});
  ctx.paint(`<div class="pg"><h1 data-s>Dashboard Admin</h1><div class="adm" data-s><nav class="asb" role="tablist">${sideHTML(at)}</nav><div id="ad">${skel(3)}</div></div></div>`, () => loadTab(at));
};
act.agate = b => run(async () => { await API.adminOtp(); ES.adminCode(); }, b);
act.atb = b => { S.at = b.dataset.t; paintSide(); loadTab(b.dataset.t); };
async function loadTab(tab) {
  S.at = tab; const t = ++tkn, a = $('#ad'); if (!a) return; a.innerHTML = skel(3);
  try { const r = await T[tab](); if (t !== tkn || !$('#ad')) return; paintAd(r.html, r.after); }
  catch (e) { if (t === tkn && $('#ad')) $('#ad').innerHTML = `<div class="empty">${ic('x')}<b>Gagal memuat</b><p>${esc(e.message)}</p><button type="button" class="btn" data-a="aref">Coba lagi</button></div>`; }
}
function paintAd(html, after) { const a = $('#ad'); if (!a) return; a.innerHTML = html; after && after(a); Motion.page(a, true); }
const reload = () => loadTab(S.at || 'ov');
act.aref = reload;
const confirmBox = (title, text, a, id) => Modal.open(`${dh(title)}<div class="db"><p class="muted">${text}</p></div><div class="df"><button type="button" class="btn ghost" data-a="mx">Batal</button><button type="button" class="btn danger" data-a="${a}" data-id="${esc(id)}">Ya, lanjutkan</button></div>`, { label: title });
const T = {};

/* ---------- ringkasan ---------- */
const bars = d => {
  const W = 600, H = 170, n = d.length, bw = W / n, max = Math.max(1, ...d.map(x => x.revenue));
  return `<svg class="chart" viewBox="0 0 ${W} ${H + 22}" role="img" aria-label="Grafik pendapatan harian"><defs><linearGradient id="bgr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6C27A"/><stop offset="1" stop-color="#C59B48" stop-opacity=".3"/></linearGradient></defs>${[0, .5, 1].map(f => `<line class="gl" x1="0" x2="${W}" y1="${(H - f * H).toFixed(1)}" y2="${(H - f * H).toFixed(1)}"/>`).join('')}${d.map((x, i) => { const h = Math.round(x.revenue / max * H); return `<rect x="${(i * bw + bw * .17).toFixed(1)}" y="${H - h}" width="${(bw * .66).toFixed(1)}" height="${x.revenue ? Math.max(h, 2) : 0}" rx="3" fill="url(#bgr)"><title>${x.date}: ${rp(x.revenue)} · ${x.sales} pesanan</title></rect>`; }).join('')}<text class="ax" x="0" y="${H + 16}">${esc(d[0].date.slice(5))}</text><text class="ax" x="${W}" y="${H + 16}" text-anchor="end">${esc(d[n - 1].date.slice(5))}</text></svg>`;
};
T.ov = async () => {
  const days = S.ad || 7, [s, o, p] = await Promise.all([API.stats(days), API.orders('PAID'), API.products()]), t = s.totals;
  const top = {}; o.forEach(x => x.items.forEach(i => { const e = top[i.id] ||= { name: i.name, q: 0, rev: 0 }; e.q += i.qty; e.rev += i.price * i.qty; }));
  const tl = Object.values(top).sort((a, b) => b.rev - a.rev).slice(0, 5), low = p.filter(x => (x.variants && x.variants.length ? x.variants.some(v => v.stock >= 0 && v.stock <= 3) : x.stock >= 0 && x.stock <= 3)), cmax = Math.max(1, ...s.categories.map(c => c.revenue));
  const card = (l, n, f) => `<div class="stat"><small>${l}</small><b data-n="${n}" data-f="${f || ''}">0</b></div>`;
  return { html: `<div class="row sp fw mb"><div class="chips"><button type="button" class="chip ${days === 7 ? 'on' : ''}" data-a="adays" data-d="7">7 hari</button><button type="button" class="chip ${days === 30 ? 'on' : ''}" data-a="adays" data-d="30">30 hari</button></div><button type="button" class="btn ghost sm" data-a="acsv">${ic('download')} Ekspor CSV</button></div>
<div class="stats">${card('Pendapatan', t.revenue, 'rp')}${card('Pesanan selesai', t.sales)}${card('Menunggu', t.pending)}${card('Produk', t.products)}${card('Lisensi aktif', t.licenses)}</div>
<div class="card" style="padding:16px"><h4>Pendapatan harian</h4>${bars(s.daily)}</div>
<div class="g2 mt" style="gap:14px"><div class="card" style="padding:16px"><h4>Per kategori</h4>${s.categories.length ? s.categories.map(c => `<div class="bl"><div class="t"><span>${esc(c.name)}</span><b>${rp(c.revenue)}</b></div><div class="tr"><i style="width:${Math.max(4, Math.round(c.revenue / cmax * 100))}%"></i></div></div>`).join('') : '<p class="muted small mt">Belum ada penjualan.</p>'}</div>
<div class="card" style="padding:16px"><h4>Produk terlaris</h4>${tl.length ? tl.map(x => `<div class="row sp" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="small">${esc(x.name)} <span class="dim">×${x.q}</span></span><b class="small">${rp(x.rev)}</b></div>`).join('') : '<p class="muted small mt">Belum ada data.</p>'}</div></div>
${low.length ? `<div class="ann mt">${ic('bolt')}<span><b>Stok menipis:</b> ${low.map(x => esc(x.name)).join(', ')}</span></div>` : ''}`,
  after: a => { $$('[data-n]', a).forEach(e => Motion.count(e, +e.dataset.n, e.dataset.f === 'rp' ? rp : undefined)); Motion.bars(a); } };
};
act.adays = b => { S.ad = +b.dataset.d; reload(); };
act.acsv = b => run(() => API.downloadCsv(), b);

/* ---------- pesanan ---------- */
const orow = o => `<div class="lrow"><div class="lm"><div class="row fw"><b>${esc(o.reference)}</b>${tagStatus(o.status)}<span class="tag">${esc(o.payment_mode || '')}</span></div>
<small><b style="color:var(--ink)">${esc(o.customer_name || '—')}</b> · ${esc(o.email)} · ${fmtDate(o.created_at)}</small>
<small>${o.items.map(i => esc(i.name) + (i.variant_name ? ' (' + esc(i.variant_name) + ')' : '') + ' ×' + i.qty).join(', ')}</small>
${o.buyer_note ? `<small>🎮 ${esc(o.buyer_note)}</small>` : ''}${o.proof_note ? `<small>📝 ${esc(o.proof_note)}</small>` : ''}</div>
<div class="lr"><b style="color:var(--g1)">${rp(o.total_amount)}</b><div class="ac">${o.status === 'PENDING' ? `<button type="button" class="btn sm" data-a="aapp" data-id="${o.id}">${ic('check')} Konfirmasi lunas</button>` : ''}${o.status === 'PAID' ? `<button type="button" class="btn sm ghost" data-a="ares" data-id="${o.id}">${ic('mail')} Kirim ulang</button>` : ''}</div></div></div>`;
async function orList() {
  if (!$('#ol')) return; const l = await API.orders(S.of2 || '', S.oq || '');
  if ($('#ol')) { $('#ol').innerHTML = l.length ? l.map(orow).join('') : empty('receipt', 'Tidak ada pesanan'); Motion.page($('#ol'), true); }
}
T.or = async () => ({ html: `<div class="chips mb">${[['', 'Semua'], ['PENDING', 'Menunggu'], ['PAID', 'Selesai'], ['EXPIRED', 'Kedaluwarsa']].map(([k, l]) => `<button type="button" class="chip ${(S.of2 || '') === k ? 'on' : ''}" data-a="aof" data-f="${k}">${l}</button>`).join('')}</div><label class="sr" for="oq">Cari</label><input class="inp mb" id="oq" placeholder="Cari invoice, nama, atau email…" value="${esc(S.oq || '')}"><div id="ol">${skel(3)}</div>`, after: () => orList().catch(e => toast(e.message, 'err')) });
act.aof = b => { S.of2 = b.dataset.f; $$('#ad .chips .chip').forEach(x => x.classList.toggle('on', x === b)); orList().catch(e => toast(e.message, 'err')); };
act.aapp = b => run(async () => { const r = await API.approve(b.dataset.id); toast(r.ok ? 'Pesanan selesai & produk terkirim' : 'Pesanan sudah diproses', r.ok ? 'ok' : ''); await orList(); counts(); }, b);
act.ares = b => run(async () => { await API.resendOrder(b.dataset.id); toast('Email terkirim ulang', 'ok'); }, b);

/* ---------- produk, varian, stok digital ---------- */
T.pr = async () => {
  const P = await API.products(); S.ap = P;
  return { html: `<div class="row sp mb"><span class="muted small">${P.length} produk</span><button type="button" class="btn" data-a="pe" data-id="">${ic('plus')} Produk baru</button></div>${P.length ? P.map(p => `<div class="lrow"><div class="row grow" style="min-width:0;flex:1 1 260px">${pic(p, 'thumb')}<div class="lm"><b>${esc(p.name)}</b><small>${esc(p.category)} · ${(p.variants || []).length ? (p.variants.length + ' paket · mulai ' + rp(Math.min(...p.variants.map(v => v.price)))) : rp(p.price)}${p.version ? ' · v' + esc(p.version) : ''}</small><div class="row fw">${p.delivery_type === 'stock' ? `<span class="tag gold">Stok digital: ${p.stock_free ?? 0}</span>` : ES.stockTag(p)}${p.has_license ? '<span class="tag info">Lisensi</span>' : ''}<span class="tag">${p.delivery_type === 'link' ? 'Link' : p.delivery_type === 'stock' ? 'Kode/Akun' : p.file_path ? 'File ✓' : 'File ✗'}</span></div></div></div>
<div class="lr"><div class="ac">${p.delivery_type === 'stock' ? `<button type="button" class="btn sm" data-a="stk" data-id="${p.id}">${ic('key')} Stok</button>` : ''}<button type="button" class="btn sm ghost" data-a="pe" data-id="${p.id}">${ic('edit')} Edit</button><button type="button" class="btn sm ghost icon" data-a="pdu" data-id="${p.id}" aria-label="Duplikat">${ic('copy')}</button><button type="button" class="btn sm ghost icon" data-a="pan" data-id="${p.id}" aria-label="Umumkan">${ic('bolt')}</button><button type="button" class="btn sm ghost icon" data-a="pdel" data-id="${p.id}" aria-label="Hapus">${ic('trash')}</button></div></div></div>`).join('') : empty('box', 'Belum ada produk')}` };
};
const vrow = (v = {}) => `<div class="vrow card" data-id="${esc(v.id || '')}" style="padding:12px;margin-bottom:8px"><div class="row"><input class="inp vn grow" placeholder="Nama paket (mis. 1 Bulan)" value="${esc(v.name || '')}" maxlength="60"><button type="button" class="btn sm ghost icon" data-a="vdel" aria-label="Hapus paket">${ic('trash')}</button></div>
<div class="g2 mt"><label class="fld" style="margin:0"><span>Harga (Rp)</span><input class="inp vp" type="number" min="0" inputmode="numeric" value="${esc(v.price ?? '')}"></label><label class="fld" style="margin:0"><span>Harga coret</span><input class="inp vs" type="number" min="0" inputmode="numeric" value="${esc(v.strike_price ?? '')}"></label></div>
<label class="fld mt" style="margin:12px 0 0"><span>Stok (kosong = tak terbatas)</span><input class="inp vk" type="number" min="0" inputmode="numeric" value="${v.stock == null || v.stock === -1 ? '' : v.stock}"></label></div>`;
function pform(id) {
  const p = id ? S.ap.find(x => x.id === id) : { name: '', category: PRESET[0], price: '', strike_price: '', stock: -1, delivery_type: 'file', auto_update: true, max_devices: 1, gallery: [], variants: [] };
  if (!p) return; const cl = [...new Set([...PRESET, ...S.ap.map(x => x.category)])];
  Modal.open(`${dh(id ? 'Edit produk' : 'Produk baru')}<div class="db"><datalist id="pf_cl">${cl.map(c => `<option value="${esc(c)}">`).join('')}</datalist><input type="hidden" id="pf_id" value="${esc(id || '')}"><input type="hidden" id="pf_fp" value="${esc(p.file_path || '')}">
${fld('pf_name', 'Nama produk', p.name, { attr: 'maxlength="120"' })}<div class="g2">${fld('pf_cat', 'Kategori', p.category, { list: 'pf_cl' })}${fld('pf_badge', 'Badge (opsional)', p.badge || '', { ph: 'Terlaris / Flash Sale', attr: 'maxlength="24"' })}</div>
<div class="g2">${fld('pf_price', 'Harga dasar (Rp)', p.price, { type: 'number', attr: 'min="0" inputmode="numeric"' })}${fld('pf_strike', 'Harga coret (opsional)', p.strike_price ?? '', { type: 'number', attr: 'min="0" inputmode="numeric"' })}</div>
<div class="g2">${fld('pf_stock', 'Stok', p.stock === -1 ? '' : p.stock, { type: 'number', attr: `min="0" ${p.stock === -1 ? 'disabled' : ''}` })}<div style="padding-top:26px">${chk('pf_unl', 'Stok tak terbatas', p.stock === -1)}</div></div>
<div class="k">Varian / paket (opsional)</div><p class="small muted" style="margin:4px 0 8px">Contoh: 1 Bulan, 3 Bulan, 1 Tahun — masing-masing punya harga, harga coret, dan stok sendiri. Jika diisi, harga dasar diabaikan.</p><div id="pf_vars">${(p.variants || []).map(vrow).join('')}</div><button type="button" class="btn ghost sm mb" data-a="vadd">${ic('plus')} Tambah paket</button>
<div class="g2">${fld('pf_ver', 'Versi', p.version || '', { ph: '1.0.0' })}${fld('pf_comp', 'Kompatibilitas', p.compat || '', { ph: 'Paper/Purpur 1.20–1.21' })}</div>
${area('pf_desc', 'Deskripsi', p.description || '', 4)}${area('pf_chg', 'Changelog', p.changelog || '', 3)}
<div class="k">Gambar sampul</div><div class="row mb mt"><input class="inp grow" id="pf_img" placeholder="https://… atau unggah" value="${esc(p.image_url || '')}"><label class="btn ghost sm" style="cursor:pointer">${ic('upload')} Unggah<input type="file" id="pf_cimgf" accept="image/*" hidden></label></div>
<div class="k">Galeri (satu URL per baris)</div><textarea class="inp mt" id="pf_gal" rows="3">${esc((p.gallery || []).join('\n'))}</textarea><label class="btn ghost sm mt mb" style="cursor:pointer">${ic('upload')} Unggah gambar galeri<input type="file" id="pf_galf" accept="image/*" multiple hidden></label>
${sel('pf_dt', 'Pengiriman otomatis', [['file', 'File (penyimpanan privat)'], ['link', 'Link eksternal'], ['stock', 'Stok digital (kode / akun / link per baris)']], p.delivery_type)}
<div id="pf_fb" ${p.delivery_type === 'file' ? '' : 'hidden'}><div class="row mb"><label class="btn ghost sm" style="cursor:pointer">${ic('upload')} Pilih file<input type="file" id="pf_filef" hidden></label><span class="small muted grow" id="pf_fn">${p.file_path ? esc(p.file_path.replace(/^\d+-(?:[0-9a-f]{6}-)?/, '')) : 'Belum ada file (.jar .zip .mcpack .rar .7z .pdf …)'}</span></div></div>
<div id="pf_lb" ${p.delivery_type === 'link' ? '' : 'hidden'}>${fld('pf_ext', 'Link unduhan', p.external_url || '', { ph: 'https://…' })}</div>
<p class="small muted" id="pf_sb" ${p.delivery_type === 'stock' ? '' : 'hidden'}>Simpan produk, lalu isi stok lewat tombol <b>Stok</b> di daftar produk. Stok tampil otomatis sesuai jumlah item yang tersedia.</p>
${chk('pf_lic', 'Buat lisensi otomatis per pembelian', p.has_license)}<div id="pf_mdb" ${p.has_license ? '' : 'hidden'}>${fld('pf_md', 'Maks. perangkat per lisensi', p.max_devices || 1, { type: 'number', attr: 'min="1"' })}</div>${chk('pf_au', 'Beri tahu pembeli lewat email saat ada versi baru', p.auto_update !== false)}</div>
<div class="df"><button type="button" class="btn ghost" data-a="mx">Batal</button><button type="button" class="btn" data-a="psv">Simpan</button></div>`, { label: 'Form produk', wide: true });
}
act.pe = b => pform(b.dataset.id);
act.vadd = () => { $('#pf_vars').insertAdjacentHTML('beforeend', vrow()); const r = $$('.vrow').pop(); Motion.fade(r); $('.vn', r).focus(); };
act.vdel = b => b.closest('.vrow').remove();
act.psv = b => run(async () => {
  const id = val('pf_id'), dt = val('pf_dt');
  const variants = $$('#pf_vars .vrow').map((r, i) => ({ id: r.dataset.id || undefined, name: $('.vn', r).value.trim(), price: $('.vp', r).value, strike_price: $('.vs', r).value, stock: $('.vk', r).value, sort_order: i }));
  if (variants.some(v => !v.name || v.price === '')) throw new Error('Lengkapi nama & harga untuk setiap paket');
  const r = await API.saveProduct({ id: id || undefined, name: val('pf_name'), category: val('pf_cat'), badge: val('pf_badge'), price: val('pf_price') || (variants[0] ? variants[0].price : 0), strike_price: val('pf_strike'), stock: val('pf_unl') ? -1 : val('pf_stock'), variants,
    version: val('pf_ver'), compat: val('pf_comp'), description: val('pf_desc'), changelog: val('pf_chg'), image_url: val('pf_img'), gallery: val('pf_gal').split('\n').map(x => x.trim()).filter(Boolean), delivery_type: dt, file_path: val('pf_fp'), external_url: val('pf_ext'), has_license: val('pf_lic'), max_devices: val('pf_md'), auto_update: val('pf_au') });
  Modal.close(); toast(dt === 'stock' && !id ? 'Produk tersimpan — isi stok lewat tombol Stok' : r.notified ? 'Tersimpan — pembeli diberi tahu soal pembaruan' : 'Produk tersimpan', 'ok'); await ES.loadCatalog(); reload();
}, b);
act.pdu = b => run(async () => { await API.dupProduct(b.dataset.id); toast('Produk diduplikat', 'ok'); await ES.loadCatalog(); reload(); }, b);
act.pan = b => run(async () => { const r = await API.announce(b.dataset.id); toast(`Diumumkan, ${r.emailed} email terkirim`, 'ok'); }, b);
act.pdel = b => confirmBox('Hapus produk?', 'Produk akan dihapus permanen dari katalog. Pesanan lama tetap tersimpan.', 'pdel2', b.dataset.id);
act.pdel2 = b => run(async () => { await API.delProduct(b.dataset.id); Modal.close(); toast('Produk dihapus'); await ES.loadCatalog(); reload(); }, b);

/* stok digital */
const stkHTML = (p, items) => {
  const free = items.filter(i => !i.order_id), sold = items.length - free.length, vn = id => (p.variants || []).find(v => v.id === id)?.name || '';
  return `${dh('Stok · ' + esc(p.name))}<div class="db"><div class="row fw mb"><span class="tag ok">Tersedia ${free.length}</span><span class="tag">Terjual ${sold}</span></div>
${(p.variants || []).length ? sel('sk_v', 'Untuk paket', p.variants.map(v => [v.id, v.name]), (p.variants[0] || {}).id) : ''}
${area('sk_l', 'Tambah stok (satu item per baris)', '', 5, 'kode-1\nemail:password\nhttps://link-privat')}
<button type="button" class="btn block mb" data-a="skadd" data-id="${p.id}">${ic('plus')} Tambah ke stok</button>
<div class="k">Item tersedia</div><div class="mt">${free.length ? free.slice(0, 100).map(i => `<div class="row sp" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="small" style="min-width:0;word-break:break-all">${vn(i.variant_id) ? `<span class="tag">${esc(vn(i.variant_id))}</span> ` : ''}<code>${esc(i.content)}</code></span><button type="button" class="btn sm ghost icon" data-a="skdel" data-id="${i.id}" data-p="${p.id}" aria-label="Hapus">${ic('trash')}</button></div>`).join('') : '<p class="small muted">Belum ada stok.</p>'}</div></div>`;
};
async function stkOpen(pid) { const p = S.ap.find(x => x.id === pid), r = await API.stock(pid); Modal.open(stkHTML(p, r.items || []), { label: 'Stok digital', keepFocus: true }); }
act.stk = b => run(() => stkOpen(b.dataset.id), b);
act.skadd = b => run(async () => {
  const lines = val('sk_l').split('\n').map(x => x.trim()).filter(Boolean); if (!lines.length) { Motion.shake($('#sk_l')); throw new Error('Isi minimal satu baris'); }
  const r = await API.addStock(b.dataset.id, val('sk_v') || null, lines); toast(r.added + ' item ditambahkan', 'ok'); await stkOpen(b.dataset.id); await ES.loadCatalog(); S.at === 'pr' && reload();
}, b);
act.skdel = b => run(async () => { await API.delStock(b.dataset.id); await stkOpen(b.dataset.p); S.at === 'pr' && reload(); }, b);

/* ---------- banner promo ---------- */
T.bn = async () => {
  const B = await API.banners(); S.ab = B;
  return { html: `<div class="row sp mb"><span class="muted small">${B.length} banner · tampil berurutan di beranda</span><button type="button" class="btn" data-a="bne" data-id="">${ic('plus')} Banner baru</button></div>${B.length ? B.map((b, i) => `<div class="lrow"><div class="bnl grow">${b.image_url ? `<img src="${esc(b.image_url)}" alt="" loading="lazy">` : ES.ph(b.title)}<div class="lm"><b>${esc(b.title)}</b><small>${esc(b.subtitle || '')}</small><div class="row fw"><span class="tag ${b.is_active ? 'ok' : 'mut'}">${b.is_active ? 'Aktif' : 'Nonaktif'}</span>${b.cta_label ? `<span class="tag">${esc(b.cta_label)}</span>` : ''}</div></div></div>
<div class="lr"><div class="ac"><button type="button" class="btn sm ghost icon" data-a="bnm" data-id="${b.id}" data-d="up" ${i === 0 ? 'disabled' : ''} aria-label="Naik">${ic('chev', 'up')}</button><button type="button" class="btn sm ghost icon" data-a="bnm" data-id="${b.id}" data-d="down" ${i === B.length - 1 ? 'disabled' : ''} aria-label="Turun">${ic('chev')}</button><button type="button" class="btn sm ghost" data-a="bne" data-id="${b.id}">${ic('edit')} Edit</button><button type="button" class="btn sm ghost icon" data-a="bndl" data-id="${b.id}" aria-label="Hapus">${ic('trash')}</button></div></div></div>`).join('') : empty('image', 'Belum ada banner')}` };
};
act.bne = b => {
  const id = b.dataset.id, x = id ? S.ab.find(v => v.id === id) : { title: '', is_active: true };
  Modal.open(`${dh(id ? 'Edit banner' : 'Banner baru')}<div class="db"><input type="hidden" id="bn_id" value="${esc(id)}">${fld('bn_t', 'Judul promo', x.title, { attr: 'maxlength="80"' })}${fld('bn_s', 'Subjudul', x.subtitle || '', { attr: 'maxlength="160"' })}
<div class="k">Gambar banner</div><div class="row mb mt"><input class="inp grow" id="bn_img" placeholder="https://… atau unggah (rasio lebar, mis. 1600×600)" value="${esc(x.image_url || '')}"><label class="btn ghost sm" style="cursor:pointer">${ic('upload')} Unggah<input type="file" id="bn_imgf" accept="image/*" hidden></label></div>
<div class="g2">${fld('bn_cl', 'Teks tombol CTA', x.cta_label || '', { ph: 'Beli Sekarang', attr: 'maxlength="30"' })}${fld('bn_cu', 'Link tombol', x.cta_url || '', { ph: '#/cats atau https://…' })}</div>${chk('bn_a', 'Aktif (tampil di beranda)', x.is_active !== false)}</div>
<div class="df"><button type="button" class="btn ghost" data-a="mx">Batal</button><button type="button" class="btn" data-a="bnsv">Simpan</button></div>`, { label: 'Banner' });
};
act.bnsv = b => run(async () => { await API.saveBanner({ id: val('bn_id') || undefined, title: val('bn_t'), subtitle: val('bn_s'), image_url: val('bn_img'), cta_label: val('bn_cl'), cta_url: val('bn_cu'), is_active: val('bn_a') }); Modal.close(); toast('Banner tersimpan', 'ok'); await ES.loadCatalog(); reload(); }, b);
act.bnm = b => run(async () => { await API.moveBanner(b.dataset.id, b.dataset.d); await ES.loadCatalog(); reload(); }, b);
act.bndl = b => confirmBox('Hapus banner?', 'Banner ini akan dihapus dari beranda.', 'bndl2', b.dataset.id);
act.bndl2 = b => run(async () => { await API.delBanner(b.dataset.id); Modal.close(); toast('Banner dihapus'); await ES.loadCatalog(); reload(); }, b);

/* ---------- voucher ---------- */
T.cp = async () => {
  const C = await API.coupons(); S.ac = C;
  return { html: `<div class="row sp mb"><span class="muted small">${C.length} kode voucher</span><button type="button" class="btn" data-a="ce" data-id="">${ic('plus')} Voucher baru</button></div>${C.length ? C.map(c => `<div class="lrow"><div class="lm"><div class="row fw"><b>${esc(c.code)}</b><span class="tag ${c.is_active ? 'ok' : 'bad'}">${c.is_active ? 'Aktif' : 'Nonaktif'}</span></div><small>${c.discount_type === 'percent' ? c.discount_value + '%' : rp(c.discount_value)} · min ${rp(c.min_purchase || 0)} · dipakai ${c.used_count || 0}${c.max_uses ? '/' + c.max_uses : ''}${c.expires_at ? ' · s/d ' + fmtDate(c.expires_at) : ''}</small></div><div class="lr"><div class="ac"><button type="button" class="btn sm ghost" data-a="ce" data-id="${c.id}">${ic('edit')} Edit</button><button type="button" class="btn sm ghost icon" data-a="cdl" data-id="${c.id}" aria-label="Hapus">${ic('trash')}</button></div></div></div>`).join('') : empty('percent', 'Belum ada voucher')}` };
};
const dtl = v => { if (!v) return ''; const d = new Date(v), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
act.ce = b => {
  const id = b.dataset.id, c = id ? S.ac.find(x => x.id === id) : { code: '', discount_type: 'percent', discount_value: 10, min_purchase: 0, is_active: true };
  Modal.open(`${dh(id ? 'Edit voucher' : 'Voucher baru')}<div class="db"><input type="hidden" id="c_id" value="${esc(id)}">${fld('c_code', 'Kode', c.code, { ph: 'HEMAT10', attr: 'maxlength="24" autocapitalize="characters"' })}
<div class="g2">${sel('c_type', 'Jenis potongan', [['percent', 'Persen (%)'], ['fixed', 'Nominal (Rp)']], c.discount_type)}${fld('c_val', 'Nilai', c.discount_value, { type: 'number', attr: 'min="1"' })}</div>
<div class="g2">${fld('c_min', 'Minimal belanja', c.min_purchase || 0, { type: 'number', attr: 'min="0"' })}${fld('c_max', 'Kuota (kosong = tak terbatas)', c.max_uses ?? '', { type: 'number', attr: 'min="1"' })}</div>
${fld('c_exp', 'Kedaluwarsa (opsional)', dtl(c.expires_at), { type: 'datetime-local' })}${chk('c_act', 'Aktif', c.is_active !== false)}</div><div class="df"><button type="button" class="btn ghost" data-a="mx">Batal</button><button type="button" class="btn" data-a="csv2">Simpan</button></div>`, { label: 'Voucher' });
};
act.csv2 = b => run(async () => { await API.saveCoupon({ id: val('c_id') || undefined, code: val('c_code'), discount_type: val('c_type'), discount_value: val('c_val'), min_purchase: val('c_min'), max_uses: val('c_max'), expires_at: val('c_exp') ? new Date(val('c_exp')).toISOString() : '', is_active: val('c_act') }); Modal.close(); toast('Voucher tersimpan', 'ok'); reload(); }, b);
act.cdl = b => confirmBox('Hapus voucher?', 'Kode ini tidak bisa dipakai lagi.', 'cdl2', b.dataset.id);
act.cdl2 = b => run(async () => { await API.delCoupon(b.dataset.id); Modal.close(); toast('Voucher dihapus'); reload(); }, b);

/* ---------- lisensi ---------- */
const lrow = l => `<div class="lrow"><div class="lm"><div class="row fw"><code>${esc(l.license_key)}</code><button type="button" class="btn sm ghost icon" data-a="cpy" data-t="${esc(l.license_key)}" aria-label="Salin">${ic('copy')}</button><span class="tag ${l.is_revoked ? 'bad' : 'ok'}">${l.is_revoked ? 'Dicabut' : 'Aktif'}</span></div><small>${esc(l.email || '')} · ${(l.bound_devices || []).length}/${l.max_devices} perangkat · ${fmtDate(l.created_at)}</small></div>
<div class="lr"><div class="ac"><button type="button" class="btn sm ghost" data-a="lac" data-id="${l.id}" data-k="reset">Reset perangkat</button>${l.is_revoked ? `<button type="button" class="btn sm" data-a="lac" data-id="${l.id}" data-k="restore">Pulihkan</button>` : `<button type="button" class="btn sm danger" data-a="lac" data-id="${l.id}" data-k="revoke">Cabut</button>`}</div></div></div>`;
async function liList() { const l = await API.licenses(S.lq || ''); const b = $('#ll'); if (b) { b.innerHTML = l.length ? l.map(lrow).join('') : empty('key', 'Tidak ada lisensi'); Motion.page(b, true); } }
T.li = async () => ({ html: `<label class="sr" for="lq">Cari</label><input class="inp mb" id="lq" placeholder="Cari license key atau email…" value="${esc(S.lq || '')}"><div id="ll">${skel(3)}</div>`, after: () => liList().catch(e => toast(e.message, 'err')) });
act.lac = b => run(async () => { await API.licenseAct(b.dataset.id, b.dataset.k); toast('Lisensi diperbarui', 'ok'); await liList(); }, b);

/* ---------- tiket ---------- */
const tkAdm = t => `<button type="button" class="tki" data-a="atko" data-id="${t.id}"><span class="id">${ES.tkCode(t)}</span>${tagStatus(t.status)}<b>${esc(t.subject)}</b><span class="tm"><span>${esc(t.email || '')}</span><span>${esc(ES.CATS[t.category] || 'Umum')}</span><span>${fmtDate(t.updated_at || t.created_at)}</span></span></button>`;
const tkPaint = () => { const f = S.tf || '', L = (S.tkl || []).filter(t => !f || t.status === f), b = $('#tkl'); if (b) { b.innerHTML = L.length ? L.map(tkAdm).join('') : empty('chat', 'Tidak ada tiket'); Motion.page(b, true); } };
T.tk = async () => { const L = await API.tickets(); S.tkl = L; S.tk = L; return { html: `<div class="chips mb">${[['', 'Semua'], ['OPEN', 'Terbuka'], ['ANSWERED', 'Dibalas'], ['CLOSED', 'Selesai']].map(([k, l]) => `<button type="button" class="chip ${(S.tf || '') === k ? 'on' : ''}" data-a="atf" data-f="${k}">${l}</button>`).join('')}</div><div class="tkl" id="tkl"></div>`, after: tkPaint }; };
act.atf = b => { S.tf = b.dataset.f; $$('#ad .chips .chip').forEach(x => x.classList.toggle('on', x === b)); tkPaint(); };
act.atko = b => { const t = (S.tkl || []).find(x => x.id === b.dataset.id); if (t) ES.openThread(t, true); };
ES.tkChanged = async () => { counts(); if (S.at === 'tk') { try { S.tkl = await API.tickets(); tkPaint(); } catch { /* abaikan */ } } };

/* ---------- pengaturan ---------- */
T.st = async () => {
  const [s, d] = await Promise.all([API.settings(), API.devices()]), o = location.origin, en = new Set(s.enabled_gateways || ['manual']), ready = s.gateway_ready || {};
  return { html: `<div class="card" style="padding:18px"><h4 class="mb">Identitas & kontak</h4>${fld('s_name', 'Nama toko', s.store_name || '')}${fld('s_logo', 'URL logo', s.store_logo_url || '', { ph: 'https://…' })}${fld('s_tag', 'Tagline', s.tagline || '')}${fld('s_ban', 'Teks pengumuman', s.banner_text || '')}<div class="g2">${fld('s_wa', 'Link WhatsApp', s.whatsapp_url || '', { ph: 'https://wa.me/62…' })}${fld('s_dc', 'Link Discord', s.discord_invite_url || '')}</div>${area('s_terms', 'Syarat & Ketentuan', s.terms_text || '', 4)}</div>
<div class="card mt" style="padding:18px"><h4 class="mb">Akun pembeli</h4>${chk('s_otp', 'Wajib verifikasi OTP email saat daftar baru', s.require_otp_signup !== false)}<p class="small muted" style="margin-top:-4px">Dimatikan: pembeli daftar dengan Nama + Email + Password dan langsung masuk tanpa menunggu email.</p></div>
<div class="card mt" style="padding:18px"><h4 class="mb">Payment gateway</h4><p class="small muted mb">Centang gateway yang tampil di checkout. Kredensial diisi di environment (Cloudflare/Node), bukan di sini.</p>
${GW.map(([id, name, desc, envs, hook]) => `<div class="soft" style="padding:12px;margin-bottom:10px">${chk('gw_' + id, `<b style="color:var(--ink)">${name}</b> <span class="small dim">— ${desc}</span>`, en.has(id))}<div class="small dim">Env: <code>${esc(envs)}</code> ${ready[id] === false ? '<span class="tag bad">belum dikonfigurasi</span>' : ready[id] ? '<span class="tag ok">siap</span>' : ''}</div>${hook.startsWith('/') ? `<div class="small mt" style="word-break:break-all">Webhook: <code>${esc(o + hook)}</code></div>` : ''}</div>`).join('')}
${sel('s_pm', 'Gateway default', GW.map(g => [g[0], g[1]]), s.payment_mode || 'manual')}${chk('s_auto', 'Selesaikan pesanan otomatis saat pembayaran terverifikasi (tanpa approval)', !s.require_admin_approval)}${chk('s_pe', 'Pembayaran aktif', s.payments_enabled !== false)}${chk('s_mt', 'Mode pemeliharaan (nonaktifkan pembelian)', s.maintenance_mode)}</div>
<div class="card mt" style="padding:18px"><h4 class="mb">QRIS statis, rekening, crypto</h4><div class="row mb"><input class="inp grow" id="s_qris" placeholder="URL gambar QRIS statis" value="${esc(s.manual_qris_url || '')}"><label class="btn ghost sm" style="cursor:pointer">${ic('upload')} Unggah<input type="file" id="s_qrisf" accept="image/*" hidden></label></div>${area('s_bank', 'Info rekening / instruksi transfer', s.manual_bank_info || '', 3)}${area('s_cry', 'Info wallet crypto (alamat, jaringan)', s.crypto_info || '', 3)}${fld('s_usd', 'Kurs USD → IDR (untuk PayPal)', s.usd_rate || 16000, { type: 'number', attr: 'min="1"' })}
<div class="soft" style="padding:12px"><div class="k">Webhook mutasi HP (MacroDroid/Tasker)</div><div class="small mt" style="word-break:break-all">POST <code>${esc(o)}/api/webhook/mutasi</code> · header <code>X-Webhook-Secret: ${esc(s.webhook_secret_key || '')}</code> · body JSON <code>{"amount": 25123}</code></div><button type="button" class="btn sm ghost mt" data-a="cpy" data-t="${esc(s.webhook_secret_key || '')}">${ic('copy')} Salin secret</button></div></div>
<div class="card mt" style="padding:18px"><h4 class="mb">Notifikasi instan</h4><p class="small muted mb">Dikirim saat pesanan masuk, pembayaran lunas, dan tiket baru.</p><div class="g2">${fld('s_tgt', 'Telegram Bot Token', s.telegram_bot_token || '', { ph: '123456:ABC…' })}${fld('s_tgc', 'Telegram Chat ID', s.telegram_chat_id || '', { ph: '-100123…' })}</div>${fld('s_whs', 'Discord webhook — pesanan & pembayaran', s.discord_webhook_sales || '', { ph: 'https://discord.com/api/webhooks/…' })}${fld('s_wht', 'Discord webhook — tiket', s.discord_webhook_tickets || '', { ph: 'https://discord.com/api/webhooks/…' })}${fld('s_whr', 'Discord webhook — rilis & update', s.discord_webhook_releases || '', { ph: 'https://discord.com/api/webhooks/…' })}<button type="button" class="btn ghost sm" data-a="ntest">${ic('bell')} Kirim notifikasi uji</button></div>
<button type="button" class="btn lg block mt" data-a="ssv">Simpan pengaturan</button>
<div class="card mt" style="padding:18px"><h4 class="mb">Perangkat admin terverifikasi</h4><div id="adv">${ES.devicesHTML(d.devices, d.current)}</div></div>` };
};
act.ssv = b => run(async () => {
  const gw = GW.map(g => g[0]).filter(id => val('gw_' + id)); if (!gw.length) throw new Error('Aktifkan minimal satu gateway pembayaran');
  const def = gw.includes(val('s_pm')) ? val('s_pm') : gw[0];
  await API.saveSettings({ store_name: val('s_name'), store_logo_url: val('s_logo'), tagline: val('s_tag'), banner_text: val('s_ban'), whatsapp_url: val('s_wa'), discord_invite_url: val('s_dc'), terms_text: val('s_terms'), require_otp_signup: val('s_otp'),
    enabled_gateways: gw, payment_mode: def, require_admin_approval: !val('s_auto'), maintenance_mode: val('s_mt'), payments_enabled: val('s_pe'), manual_qris_url: val('s_qris'), manual_bank_info: val('s_bank'), crypto_info: val('s_cry'), usd_rate: val('s_usd'),
    telegram_bot_token: val('s_tgt'), telegram_chat_id: val('s_tgc'), discord_webhook_sales: val('s_whs'), discord_webhook_tickets: val('s_wht'), discord_webhook_releases: val('s_whr') });
  await ES.loadCatalog(); ES.applyBrand(); toast('Pengaturan tersimpan', 'ok');
}, b);
act.ntest = b => run(async () => { await API.testNotify(); toast('Notifikasi uji dikirim', 'ok'); }, b);

/* ---------- upload & toggle form ---------- */
const upl = async (el, fn) => { try { await fn(); } catch (e) { toast(e.message, 'err'); } finally { el.value = ''; } };
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'pf_unl') { const s = $('#pf_stock'); s.disabled = t.checked; if (t.checked) s.value = ''; }
  else if (t.id === 'pf_dt') { $('#pf_fb').hidden = t.value !== 'file'; $('#pf_lb').hidden = t.value !== 'link'; $('#pf_sb').hidden = t.value !== 'stock'; }
  else if (t.id === 'pf_lic') $('#pf_mdb').hidden = !t.checked;
  else if (t.id === 'pf_cimgf' && t.files[0]) { toast('Mengunggah gambar…'); await upl(t, async () => { $('#pf_img').value = (await API.uploadImage(t.files[0])).url; toast('Gambar terunggah', 'ok'); }); }
  else if (t.id === 'bn_imgf' && t.files[0]) { toast('Mengunggah banner…'); await upl(t, async () => { $('#bn_img').value = (await API.uploadImage(t.files[0])).url; toast('Gambar terunggah', 'ok'); }); }
  else if (t.id === 'pf_galf' && t.files.length) { toast('Mengunggah galeri…'); await upl(t, async () => { const g = $('#pf_gal'), a = g.value.trim() ? g.value.trim().split('\n') : []; for (const f of [...t.files].slice(0, 8)) a.push((await API.uploadImage(f)).url); g.value = a.join('\n'); toast('Galeri diperbarui', 'ok'); }); }
  else if (t.id === 'pf_filef' && t.files[0]) { const f = t.files[0], n = $('#pf_fn'); n.textContent = 'Mengunggah ' + f.name + '…'; await upl(t, async () => { $('#pf_fp').value = await API.uploadFile(f); n.textContent = f.name + ' ✓ terunggah'; toast('File terunggah', 'ok'); }); }
  else if (t.id === 's_qrisf' && t.files[0]) { toast('Mengunggah QRIS…'); await upl(t, async () => { $('#s_qris').value = (await API.uploadImage(t.files[0])).url; toast('QRIS terunggah — klik Simpan', 'ok'); }); }
});
document.addEventListener('input', debounce(e => {
  if (e.target.id === 'oq') { S.oq = e.target.value; orList().catch(x => toast(x.message, 'err')); }
  else if (e.target.id === 'lq') { S.lq = e.target.value; liList().catch(x => toast(x.message, 'err')); }
}, 350));
})();
