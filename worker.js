// Estore v4 — Cloudflare Workers (Web Standard APIs). Juga dipakai server.js (Node) sebagai satu-satunya sumber logika.
// Gateway: Tripay · Duitku · Midtrans · Pakasir · QRIS mutasi · PayPal · Crypto · Manual. Auto-fulfillment + notifikasi Telegram/Discord.
import {createClient} from '@supabase/supabase-js';

const BUCKET = 'digital-products', IMG_BUCKET = 'product-images';
const MAX_UPLOAD = 25 * 1024 * 1024, MAX_IMG = 5 * 1024 * 1024;
const EXTS = ['jar', 'zip', 'mcpack', 'mcaddon', 'mcworld', 'rar', '7z', 'pdf', 'txt', 'gz', 'tar', 'json', 'yml', 'yaml', 'sk'];
const IMG_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'];
const SEC = {'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin'};
const CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type'};
const ALL_GW = ['tripay', 'duitku', 'midtrans', 'pakasir', 'qris_auto', 'paypal', 'crypto', 'manual'];
const TK_CATS = ['pembayaran', 'produk', 'umum'];

// ---------- util ----------
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const sha512 = async s => hex(await crypto.subtle.digest('SHA-512', enc.encode(s)));
const hmac = async (key, msg) => {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
};
// MD5 murni-JS (Duitku memakainya; crypto.subtle tidak menyediakan MD5 di Node)
function md5(str) {
  const b = enc.encode(str), n = b.length, w = new Uint32Array((((n + 8) >>> 6) + 1) * 16);
  for (let i = 0; i < n; i++) w[i >> 2] |= b[i] << ((i % 4) * 8);
  w[n >> 2] |= 0x80 << ((n % 4) * 8);
  w[w.length - 2] = (n * 8) >>> 0; w[w.length - 1] = Math.floor(n * 8 / 4294967296);
  const K = Array.from({length: 64}, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let o = 0; o < w.length; o += 16) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + w[o + g]) >>> 0; A = D; D = C; C = B;
      const s = S[(i >> 4) * 4 + (i % 4)];
      B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16), dv = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => dv.setUint32(i * 4, v, true));
  return hex(out);
}
const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const randInt = max => {
  const lim = 2 ** 32 - (2 ** 32 % max); let x;
  do { x = crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= lim);
  return x % max;
};
const safeEq = (a, b) => {
  a = String(a); b = String(b); let d = a.length ^ b.length;
  for (let i = 0, n = Math.max(a.length, b.length); i < n; i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
};
const bad = (status, message) => Object.assign(new Error(message), {status, expose: true});
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), {status, headers: {...SEC, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra}});
const must = (res, what) => {
  if (res.error) { console.error(what, res.error); throw bad(500, 'Gagal ' + what + (/column|relation|does not exist|schema cache|function/i.test(res.error.message || '') ? ' — jalankan ulang schema.sql di Supabase' : '')); }
  return res.data;
};
const bg = (r, p) => { const w = Promise.resolve(p).catch(e => console.error(e)); if (r.ctx) r.ctx.waitUntil(w); return w; };
const rp = n => 'Rp' + Math.round(Number(n)).toLocaleString('id-ID');
const urlOk = v => /^https?:\/\/\S+$/i.test(v || '');
const intOr = (v, d = null) => { if (v === '' || v == null) return d; const n = Math.trunc(Number(v)); return Number.isFinite(n) ? n : d; };

const clients = new WeakMap();
function sbOf(env) {
  let c = clients.get(env);
  if (!c) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw bad(500, 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi');
    c = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {auth: {persistSession: false, autoRefreshToken: false}});
    clients.set(env, c);
  }
  return c;
}
const rl = new Map();
function limit(k, n, ms) {
  const t = Date.now();
  if (rl.size > 5000) for (const [key, v] of rl) if (!v.some(x => t - x < ms)) rl.delete(key);
  const a = (rl.get(k) || []).filter(x => t - x < ms);
  if (a.length >= n) throw bad(429, 'Terlalu banyak percobaan, coba lagi nanti');
  a.push(t); rl.set(k, a);
}

// ---------- router ----------
const routes = [];
const get = (p, f) => routes.push(['GET', p, f]);
const post = (p, f) => routes.push(['POST', p, f]);
function match(p, u) {
  const a = p.split('/'), b = u.split('/');
  if (a.length !== b.length) return null;
  const o = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] === ':') { try { o[a[i].slice(1)] = decodeURIComponent(b[i]); } catch { return null; } }
    else if (a[i] !== b[i]) return null;
  }
  return o;
}
const siteBase = r => (String(r.env.SITE_URL || '').split(',').map(x => x.trim().replace(/\/+$/, '')).filter(Boolean)[0]) || r.url.origin;

// ---------- auth ----------
async function user(r) {
  const m = /^Bearer\s+(.+)$/i.exec(r.headers.authorization || '');
  if (!m) throw bad(401, 'Perlu login');
  const {data, error} = await r.sb.auth.getUser(m[1]);
  if (error || !data.user) throw bad(401, 'Sesi berakhir, silakan login ulang');
  const id = data.user.id, email = (data.user.email || '').toLowerCase(), meta = String(data.user.user_metadata?.name || '').slice(0, 80);
  const {data: p} = await r.sb.from('profiles').select('role,full_name').eq('id', id).maybeSingle();
  let role = p?.role || 'buyer', name = p?.full_name || meta || '';
  const listed = r.admins.includes(email);
  if (!p) {
    role = listed ? 'admin' : 'buyer';
    const ins = await r.sb.from('profiles').upsert({id, email, role, full_name: name || null}, {onConflict: 'id'});
    if (ins.error) console.error('profil', ins.error);
  } else if (listed && role !== 'admin') {
    role = 'admin';
    const up = await r.sb.from('profiles').update({role: 'admin', email}).eq('id', id);
    if (up.error) console.error('promote', up.error);
  }
  return {id, email, role, name};
}
async function deviceOk(r, u) {
  const d = String(r.headers['x-device-id'] || '');
  if (d.length < 16) return false;
  const {data} = await r.sb.from('verified_devices').select('device_id').eq('user_id', u.id).eq('device_id', d).maybeSingle();
  return !!data;
}
async function admin(r, needDevice = true) {
  const u = await user(r);
  if (u.role !== 'admin') throw bad(403, 'Bukan admin: set profiles.role = \'admin\' untuk email ini di Supabase');
  if (needDevice && !(await deviceOk(r, u))) throw bad(403, 'Perangkat belum diverifikasi OTP');
  return u;
}
async function settings(r) {
  if (r._st) return r._st;
  const {data, error} = await r.sb.from('store_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !data) throw bad(500, 'store_settings kosong: jalankan schema.sql di Supabase');
  return (r._st = data);
}

// ---------- email ----------
const SANDBOX_FROM = 'Estore <onboarding@resend.dev>';
async function sendMail(r, {to, subject, text}) {
  const E = r.env, from = (E.MAIL_FROM || '').trim();
  if (E.RESEND_API_KEY) {
    const post1 = f => fetch('https://api.resend.com/emails', {method: 'POST', headers: {Authorization: 'Bearer ' + E.RESEND_API_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({from: f, to: [to], subject, text})});
    let res = await post1(from || SANDBOX_FROM), txt = '';
    if (!res.ok) {
      txt = await res.text().catch(() => '');
      if (from && !/resend\.dev/i.test(from) && /domain|verif|from/i.test(txt)) { res = await post1(SANDBOX_FROM); txt = res.ok ? '' : await res.text().catch(() => ''); }
    }
    if (!res.ok) { console.error('Resend gagal', res.status, txt); throw bad(502, /only send testing emails|own email/i.test(txt) ? 'Resend sandbox hanya bisa mengirim ke email pemilik akun Resend. Verifikasi domain di resend.com/domains.' : 'Email gagal dikirim, periksa RESEND_API_KEY & MAIL_FROM'); }
    return;
  }
  if (E.BREVO_API_KEY) {
    if (!from) throw bad(500, 'MAIL_FROM belum diisi');
    const m = /^(.*)<(.+)>$/.exec(from), sender = m ? {name: m[1].trim().replace(/^"|"$/g, '') || undefined, email: m[2].trim()} : {email: from};
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {method: 'POST', headers: {'api-key': E.BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json'}, body: JSON.stringify({sender, to: [{email: to}], subject, textContent: text})});
    if (!res.ok) { console.error('Brevo gagal', res.status, await res.text().catch(() => '')); throw bad(502, 'Email gagal dikirim, periksa BREVO_API_KEY & MAIL_FROM'); }
    return;
  }
  if (typeof E.SMTP_SEND === 'function') { await E.SMTP_SEND({from, to, subject, text}); return; }
  if (E.DEV_LOG_OTP === '1') { console.log('[DEV MAIL]', to, subject, text); return; }
  throw bad(503, 'Email belum dikonfigurasi (isi RESEND_API_KEY atau BREVO_API_KEY)');
}

// ---------- notifikasi Telegram / Discord ----------
const discordOk = u => /^https:\/\/(?:[a-z]+\.)?(?:discord|discordapp)\.com\/api\/webhooks\//i.test(u || '');
const tgOk = t => /^\d{5,}:[\w-]{20,}$/.test(t || '');
async function notify(r, kind, title, lines, st) {
  st = st || await settings(r);
  const text = title + '\n' + lines.join('\n'), jobs = [];
  if (tgOk(st.telegram_bot_token) && st.telegram_chat_id)
    jobs.push(fetch(`https://api.telegram.org/bot${st.telegram_bot_token}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({chat_id: st.telegram_chat_id, text, disable_web_page_preview: true})}).then(async x => { if (!x.ok) console.error('Telegram', x.status, await x.text().catch(() => '')); }));
  const hook = kind === 'ticket' ? (st.discord_webhook_tickets || st.discord_webhook_sales) : st.discord_webhook_sales;
  if (discordOk(hook))
    jobs.push(fetch(hook, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({embeds: [{title, description: lines.join('\n').slice(0, 3500), color: kind === 'paid' ? 0x6fcf97 : 0xe6c27a}]})}).then(async x => { if (!x.ok) console.error('Discord', x.status); }));
  if (!jobs.length) return false;
  await Promise.all(jobs); return true;
}
const notifyBg = (r, ...a) => bg(r, notify(r, ...a));

// ---------- OTP ----------
async function sendOtp(r, email, purpose) {
  limit('otp:' + email, 5, 36e5);
  const code = String(randInt(1e6)).padStart(6, '0');
  const up = await r.sb.from('otp_codes').upsert({email, purpose, code_hash: await sha256(code + email), expires_at: new Date(Date.now() + 3e5).toISOString(), tries: 0}, {onConflict: 'email,purpose'});
  if (up.error) { console.error('otp', up.error); throw bad(500, 'Gagal menyimpan OTP — jalankan ulang schema.sql (constraint UNIQUE email,purpose)'); }
  await sendMail(r, {to: email, subject: 'Kode verifikasi: ' + code, text: `Kode verifikasi Anda ${code}. Berlaku 5 menit. Jangan bagikan kode ini.`});
}
async function checkOtp(r, email, purpose, code) {
  limit('chk:' + email, 10, 6e5);
  const {data: o} = await r.sb.from('otp_codes').select('*').eq('email', email).eq('purpose', purpose).maybeSingle();
  if (!o || new Date(o.expires_at) < new Date() || o.tries >= 5) throw bad(400, 'Kode tidak valid atau kedaluwarsa, kirim ulang kode');
  if (!safeEq(o.code_hash, await sha256(String(code || '').trim() + email))) { await r.sb.from('otp_codes').update({tries: o.tries + 1}).eq('id', o.id); throw bad(400, 'Kode salah'); }
  await r.sb.from('otp_codes').delete().eq('id', o.id);
}
const cleanEmail = v => { const e = String(v || '').trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw bad(400, 'Email tidak valid'); return e; };
const pwOk = pw => typeof pw === 'string' && pw.length >= 8 && pw.length <= 72 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
const cleanName = v => { const n = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (n.length < 2) throw bad(400, 'Nama minimal 2 karakter'); return n; };

// ---------- gateway: metadata & kesiapan ----------
const GWMETA = {
  tripay: ['Tripay', 'QRIS, VA, e-wallet, minimarket', [['QRIS', 'QRIS'], ['BCAVA', 'BCA VA'], ['BRIVA', 'BRI VA'], ['BNIVA', 'BNI VA'], ['MANDIRIVA', 'Mandiri VA'], ['PERMATAVA', 'Permata VA'], ['DANA', 'DANA'], ['OVO', 'OVO'], ['SHOPEEPAY', 'ShopeePay'], ['LINKAJA', 'LinkAja'], ['ALFAMART', 'Alfamart'], ['INDOMARET', 'Indomaret']]],
  duitku: ['Duitku', 'QRIS, VA, e-wallet', [['NQ', 'QRIS'], ['SP', 'ShopeePay'], ['BC', 'BCA VA'], ['BR', 'BRI VA'], ['I1', 'BNI VA'], ['M2', 'Mandiri VA'], ['BT', 'Permata VA'], ['DA', 'DANA'], ['OV', 'OVO'], ['LA', 'LinkAja']]],
  midtrans: ['Midtrans', 'QRIS, GoPay, ShopeePay, VA', [['all', 'Semua metode'], ['other_qris', 'QRIS'], ['gopay', 'GoPay'], ['shopeepay', 'ShopeePay'], ['bca_va', 'BCA VA'], ['bni_va', 'BNI VA'], ['bri_va', 'BRI VA'], ['permata_va', 'Permata VA']]],
  pakasir: ['QRIS Instan (Pakasir)', 'QRIS dinamis, otomatis', []],
  qris_auto: ['QRIS Otomatis', 'Scan QRIS + kode unik, terverifikasi otomatis', []],
  paypal: ['PayPal', 'Kartu / saldo PayPal (USD)', []],
  crypto: ['Crypto', 'Transfer ke wallet, dikonfirmasi admin', []],
  manual: ['Transfer / QRIS Manual', 'Dikonfirmasi admin', []]
};
const gwReady = E => ({
  tripay: !!(E.TRIPAY_API_KEY && E.TRIPAY_PRIVATE_KEY && E.TRIPAY_MERCHANT_CODE), duitku: !!(E.DUITKU_MERCHANT_CODE && E.DUITKU_API_KEY),
  midtrans: !!E.MIDTRANS_SERVER_KEY, pakasir: !!(E.PAKASIR_PROJECT && E.PAKASIR_API_KEY), paypal: !!(E.PAYPAL_CLIENT_ID && E.PAYPAL_SECRET),
  qris_auto: true, crypto: true, manual: true
});
const gatewayList = (st, E) => {
  const ready = gwReady(E), en = new Set(st.enabled_gateways || ['manual']);
  return ALL_GW.filter(id => en.has(id) && ready[id]).map(id => ({id, label: GWMETA[id][0], desc: GWMETA[id][1], methods: GWMETA[id][2]}));
};

// ===== Config, katalog, bootstrap =====
get('/api/config', r => {
  const {SUPABASE_URL: url, SUPABASE_ANON_KEY: anon} = r.env;
  if (!url || !anon || /XXXX/i.test(url)) throw bad(500, 'SUPABASE_URL / SUPABASE_ANON_KEY belum diisi (Cloudflare > Settings > Variables)');
  return {url, anon};
});
get('/api/me', async r => {
  const u = await user(r);
  return {id: u.id, email: u.email, name: u.name, role: u.role, adminOk: u.role === 'admin' && await deviceOk(r, u)};
});
const PUB_P = 'id,name,category,badge,price,strike_price,stock,version,compat,changelog,description,image_url,gallery,delivery_type,has_license,auto_update,sort_order,created_at';
const availMap = rows => {
  const m = new Map(), tot = new Map();
  for (const x of rows || []) { m.set(x.product_id + '|' + (x.variant_id || ''), Number(x.n)); tot.set(x.product_id, (tot.get(x.product_id) || 0) + Number(x.n)); }
  return (pid, vid) => (vid ? m.get(pid + '|' + vid) || 0 : tot.get(pid) || 0);
};
async function catalogData(r) {
  const sb = r.sb;
  const [P, V, R, A] = await Promise.all([
    sb.from('products').select(PUB_P).order('sort_order', {ascending: true}).order('created_at', {ascending: false}),
    sb.from('product_variants').select('id,product_id,name,price,strike_price,stock,sort_order').eq('is_active', true).order('sort_order', {ascending: true}).order('created_at', {ascending: true}),
    sb.from('reviews').select('product_id,rating').limit(5000), sb.rpc('stock_available')]);
  const prods = must(P, 'memuat katalog') || [], agg = {}, av = availMap(A.error ? [] : A.data), vmap = {};
  for (const x of R.data || []) { const a = agg[x.product_id] ||= {s: 0, n: 0}; a.s += x.rating; a.n++; }
  for (const v of V.data || []) (vmap[v.product_id] ||= []).push(v);
  return prods.map(p => {
    const vs = (vmap[p.id] || []).map(v => ({...v, product_id: undefined, sort_order: undefined, stock: p.delivery_type === 'stock' ? av(p.id, v.id) : v.stock}));
    const o = {...p, variants: vs};
    if (p.delivery_type === 'stock') o.stock = av(p.id, null);
    if (vs.length) o.price = Math.min(...vs.map(v => v.price));
    if (agg[p.id]) { o.rating = Math.round(agg[p.id].s / agg[p.id].n * 10) / 10; o.rcount = agg[p.id].n; }
    return o;
  });
}
const publicStore = s => { const {webhook_secret_key, discord_webhook_sales, discord_webhook_releases, discord_webhook_tickets, telegram_bot_token, telegram_chat_id, require_admin_approval, updated_at, id, usd_rate, ...pub} = s; return pub; };
get('/api/catalog', async r => json(await catalogData(r), 200, {'Cache-Control': 'public, max-age=10'}));
get('/api/store', async r => json(publicStore(await settings(r)), 200, {'Cache-Control': 'public, max-age=10'}));
get('/api/bootstrap', async r => {
  const [st, products, B] = await Promise.all([settings(r), catalogData(r), r.sb.from('banners').select('id,title,subtitle,image_url,cta_label,cta_url').eq('is_active', true).order('sort_order', {ascending: true}).order('created_at', {ascending: true})]);
  return json({store: publicStore(st), banners: B.error ? [] : B.data || [], products, gateways: gatewayList(st, r.env)}, 200, {'Cache-Control': 'public, max-age=5'});
});
get('/api/reviews/:pid', async r => must(await r.sb.from('reviews').select('rating,comment,email,customer_name,created_at').eq('product_id', r.params.pid).order('created_at', {ascending: false}).limit(50), 'memuat ulasan') || []);
post('/api/reviews', async r => {
  const u = await user(r), b = r.body, rating = Math.trunc(Number(b.rating));
  if (!(rating >= 1 && rating <= 5)) throw bad(400, 'Rating 1-5');
  const {data: o} = await r.sb.from('orders').select('items,status,user_id,customer_name').eq('id', String(b.order_id || '')).maybeSingle();
  if (!o || o.user_id !== u.id || o.status !== 'PAID' || !o.items.some(i => i.id === b.product_id)) throw bad(403, 'Ulasan hanya untuk pembeli dengan pesanan selesai');
  const res = await r.sb.from('reviews').insert({product_id: b.product_id, order_id: b.order_id, user_id: u.id, rating, comment: String(b.comment || '').slice(0, 500), customer_name: o.customer_name || null});
  if (res.error) throw bad(res.error.code === '23505' ? 409 : 500, res.error.code === '23505' ? 'Anda sudah mengulas produk ini' : 'Gagal menyimpan ulasan');
  return {ok: true};
});

// ===== Auth =====
post('/api/admin/otp/send', async r => { const u = await admin(r, false); await sendOtp(r, u.email, 'admin'); return {ok: true}; });
post('/api/admin/otp/verify', async r => {
  const u = await admin(r, false), d = String(r.body.device || '');
  if (d.length < 16) throw bad(400, 'Device ID tidak valid');
  await checkOtp(r, u.email, 'admin', r.body.code);
  must(await r.sb.from('verified_devices').upsert({user_id: u.id, device_id: d}), 'menyimpan perangkat');
  return {ok: true};
});
async function buyerOnly(r, e) {
  const msg = 'Email ini akun admin: masuk dengan email + password';
  if (r.admins.includes(e)) throw bad(400, msg);
  const {data: pr} = await r.sb.from('profiles').select('role').eq('email', e).maybeSingle();
  if (pr?.role === 'admin') throw bad(400, msg);
}
async function ensureUser(r, e, name, pw) {
  const {data: pr} = await r.sb.from('profiles').select('id,full_name').eq('email', e).maybeSingle();
  if (pr) { if (name && !pr.full_name) await r.sb.from('profiles').update({full_name: name}).eq('id', pr.id); return pr.id; }
  const c = await r.sb.auth.admin.createUser({email: e, email_confirm: true, ...(pw ? {password: pw} : {}), user_metadata: name ? {name} : {}});
  if (!c.error) return c.data.user.id;
  if (!/already|registered|exists/i.test(c.error.message)) { console.error(c.error); throw bad(500, 'Gagal membuat akun'); }
  const g = await r.sb.auth.admin.generateLink({type: 'magiclink', email: e});
  if (g.error || !g.data?.user?.id) { console.error(g.error); throw bad(500, 'Gagal membuat akun'); }
  return g.data.user.id;
}
async function mintSession(r, e) {
  await ensureUser(r, e);
  const g = await r.sb.auth.admin.generateLink({type: 'magiclink', email: e}), t = g.data?.properties;
  if (g.error || !t?.hashed_token) { console.error(g.error); throw bad(500, 'Gagal membuat sesi'); }
  return {token_hash: t.hashed_token, type: t.verification_type || 'magiclink'};
}
function siteOrigin(r) {
  const allow = [...String(r.env.SITE_URL || '').split(',').map(x => x.trim().replace(/\/+$/, '')).filter(Boolean), r.url.origin];
  const want = String(r.body.origin || '').trim().replace(/\/+$/, '');
  return allow.includes(want) ? want : allow[0];
}
post('/api/buyer/otp/send', async r => { const e = cleanEmail(r.body.email); await buyerOnly(r, e); await sendOtp(r, e, 'buyer'); return {ok: true}; });
post('/api/buyer/otp/verify', async r => { const e = cleanEmail(r.body.email); await buyerOnly(r, e); await checkOtp(r, e, 'buyer', r.body.code); return await mintSession(r, e); });
post('/api/buyer/password/send', async r => { const e = cleanEmail(r.body.email); await buyerOnly(r, e); await sendOtp(r, e, 'password'); return {ok: true}; });
post('/api/buyer/password/verify', async r => {
  const e = cleanEmail(r.body.email), pw = r.body.password;
  if (!pwOk(pw)) throw bad(400, 'Password minimal 8 karakter, mengandung huruf dan angka');
  await buyerOnly(r, e); await checkOtp(r, e, 'password', r.body.code);
  const id = await ensureUser(r, e), up = await r.sb.auth.admin.updateUserById(id, {password: pw, email_confirm: true});
  if (up.error) { console.error(up.error); throw bad(500, 'Gagal menyimpan password'); }
  return {ok: true};
});
// Daftar: OTP wajib atau tidak, sesuai pengaturan admin (require_otp_signup).
post('/api/auth/register', async r => {
  const name = cleanName(r.body.name), e = cleanEmail(r.body.email), pw = r.body.password;
  if (!pwOk(pw)) throw bad(400, 'Password minimal 8 karakter, mengandung huruf dan angka');
  await buyerOnly(r, e); limit('reg:' + r.ip, 10, 36e5);
  const st = await settings(r);
  if (st.require_otp_signup !== false) { await sendOtp(r, e, 'register'); return {needOtp: true}; }
  const {data: ex} = await r.sb.from('profiles').select('id').eq('email', e).maybeSingle();
  if (ex) throw bad(409, 'Email sudah terdaftar. Silakan masuk, atau gunakan "Lupa password".');
  await ensureUser(r, e, name, pw);
  return {needOtp: false};
});
post('/api/auth/register/verify', async r => {
  const name = cleanName(r.body.name), e = cleanEmail(r.body.email), pw = r.body.password;
  if (!pwOk(pw)) throw bad(400, 'Password minimal 8 karakter, mengandung huruf dan angka');
  await buyerOnly(r, e); await checkOtp(r, e, 'register', r.body.code);
  const id = await ensureUser(r, e, name), up = await r.sb.auth.admin.updateUserById(id, {password: pw, email_confirm: true, user_metadata: {name}});
  if (up.error) { console.error(up.error); throw bad(500, 'Gagal menyimpan akun'); }
  await r.sb.from('profiles').update({full_name: name}).eq('id', id);
  return {ok: true};
});
post('/api/buyer/magic/send', async r => {
  const e = cleanEmail(r.body.email); await buyerOnly(r, e); limit('ml:' + e, 5, 36e5);
  const [t, st] = await Promise.all([mintSession(r, e), settings(r)]);
  const link = `${siteOrigin(r)}/#ml=${encodeURIComponent(t.token_hash)}&t=${encodeURIComponent(t.type)}`;
  await sendMail(r, {to: e, subject: `Tautan masuk ${st.store_name}`, text: `Klik tautan berikut untuk masuk ke ${st.store_name} (sekali pakai, berlaku 1 jam):\n\n${link}\n\nJika Anda tidak memintanya, abaikan email ini.`});
  return {ok: true};
});

// ===== Harga, voucher =====
async function priceItems(r, list) {
  if (!Array.isArray(list) || !list.length || list.length > 20) throw bad(400, 'Keranjang kosong');
  const ids = [...new Set(list.map(i => String(i?.id || '')))];
  const [P, V, A] = await Promise.all([r.sb.from('products').select('id,name,category,price,stock,delivery_type').in('id', ids), r.sb.from('product_variants').select('id,product_id,name,price,stock').in('product_id', ids).eq('is_active', true), r.sb.rpc('stock_available')]);
  if (P.error) { console.error(P.error); throw bad(400, 'Produk tidak valid'); }
  const av = availMap(A.error ? [] : A.data); let base = 0;
  const items = list.map(i => {
    const p = (P.data || []).find(x => x.id === i.id), n = Math.max(1, Math.min(99, i.qty | 0));
    if (!p) throw bad(400, 'Produk tidak ditemukan');
    const pv = (V.data || []).filter(v => v.product_id === p.id); let v = null;
    if (pv.length) { v = pv.find(x => x.id === i.variant_id); if (!v) throw bad(400, 'Pilih paket untuk ' + p.name); }
    const price = v ? v.price : p.price, stock = p.delivery_type === 'stock' ? av(p.id, v ? v.id : null) : v ? v.stock : p.stock;
    if (stock !== -1 && stock < n) throw bad(409, p.name + (v ? ' (' + v.name + ')' : '') + ' stok tidak cukup');
    base += price * n;
    return {id: p.id, name: p.name, category: p.category, qty: n, price, variant_id: v ? v.id : null, variant_name: v ? v.name : null, delivery_type: p.delivery_type};
  });
  return {items, base};
}
async function findCoupon(r, raw, base) {
  const {data: c} = await r.sb.from('coupons').select('*').eq('code', String(raw).trim().toUpperCase()).eq('is_active', true).maybeSingle();
  if (!c) throw bad(400, 'Kode voucher tidak ditemukan atau nonaktif');
  if (c.expires_at && new Date(c.expires_at) < new Date()) throw bad(400, 'Kode voucher sudah kedaluwarsa');
  if (c.max_uses && c.used_count >= c.max_uses) throw bad(400, 'Kuota voucher sudah habis');
  if (base < (c.min_purchase || 0)) throw bad(400, 'Minimal belanja ' + rp(c.min_purchase) + ' untuk kode ini');
  return {c, disc: c.discount_type === 'percent' ? Math.round(base * Math.min(100, c.discount_value) / 100) : Math.min(base, c.discount_value)};
}
post('/api/coupon/check', async r => {
  limit('cc:' + r.ip, 30, 6e4);
  const {base} = await priceItems(r, r.body.items), {c, disc} = await findCoupon(r, r.body.code, base);
  return {code: c.code, discount: disc, subtotal: base, total: base - disc};
});

// ===== Gateway: pembuatan transaksi =====
const newRef = () => 'INV-' + Date.now().toString(36).toUpperCase() + randHex(2).toUpperCase();
const asJson = async res => res.json().catch(() => ({}));
async function createPayment(r, gw, o) {
  const E = r.env, st = await settings(r), site = siteBase(r), exp = new Date(o.expires_at), method = String(o.method || '');
  const base = {payment_method: null, payment_url: null, payment_ref: null, payment_data: {}};
  if (gw === 'tripay') {
    const code = /^[A-Z0-9]{2,20}$/.test(method) ? method : 'QRIS', api = E.TRIPAY_MODE === 'production' ? 'https://tripay.co.id/api' : 'https://tripay.co.id/api-sandbox';
    const sig = await hmac(E.TRIPAY_PRIVATE_KEY, E.TRIPAY_MERCHANT_CODE + o.reference + o.total);
    const res = await fetch(api + '/transaction/create', {method: 'POST', headers: {Authorization: 'Bearer ' + E.TRIPAY_API_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({method: code, merchant_ref: o.reference, amount: o.total, customer_name: o.name, customer_email: o.email, order_items: o.items.map(i => ({name: i.name + (i.variant_name ? ' - ' + i.variant_name : ''), price: i.price, quantity: i.qty})), return_url: site + '/#/orders', expired_time: Math.floor(exp / 1e3), signature: sig})});
    const t = await asJson(res); if (!t.success) throw bad(502, 'Tripay: ' + (t.message || 'gagal membuat transaksi'));
    const d = t.data, isVa = /VA$/.test(code);
    return {...base, payment_method: code, payment_url: d.checkout_url || d.pay_url || null, payment_ref: d.reference, payment_data: {pay_code: d.pay_code || null, va: isVa ? d.pay_code : null, bank: isVa ? code.replace('VA', ' VA') : null, qr_url: d.qr_url || null, qr_string: d.qr_string || null}};
  }
  if (gw === 'duitku') {
    const api = E.DUITKU_MODE === 'production' ? 'https://api-prod.duitku.com' : 'https://api-sandbox.duitku.com', pm = /^[A-Z0-9]{2}$/.test(method) ? method : 'NQ';
    const sig = md5(E.DUITKU_MERCHANT_CODE + o.reference + o.total + E.DUITKU_API_KEY);
    const res = await fetch(api + '/api/merchant/v2/inquiry', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({merchantCode: E.DUITKU_MERCHANT_CODE, paymentAmount: o.total, paymentMethod: pm, merchantOrderId: o.reference, productDetails: 'Pesanan ' + o.reference, customerVaName: o.name.slice(0, 20), email: o.email, callbackUrl: r.url.origin + '/api/webhook/duitku', returnUrl: site + '/#/orders', signature: sig, expiryPeriod: 30})});
    const t = await asJson(res); if (!t.paymentUrl && !t.vaNumber && !t.qrString) throw bad(502, 'Duitku: ' + (t.Message || t.statusMessage || 'gagal membuat transaksi'));
    return {...base, payment_method: pm, payment_url: t.paymentUrl || null, payment_ref: t.reference || null, payment_data: {va: t.vaNumber || null, bank: t.vaNumber ? (GWMETA.duitku[2].find(x => x[0] === pm) || [])[1] || 'Virtual Account' : null, qr_string: t.qrString || null}};
  }
  if (gw === 'midtrans') {
    const api = E.MIDTRANS_MODE === 'production' ? 'https://app.midtrans.com' : 'https://app.sandbox.midtrans.com', body = {transaction_details: {order_id: o.reference, gross_amount: o.total}, customer_details: {first_name: o.name.slice(0, 50), email: o.email}, expiry: {unit: 'minutes', duration: 30}, callbacks: {finish: site + '/#/orders'}};
    if (method && method !== 'all' && /^[a-z_]{3,20}$/.test(method)) body.enabled_payments = [method];
    const res = await fetch(api + '/snap/v1/transactions', {method: 'POST', headers: {Authorization: 'Basic ' + btoa(E.MIDTRANS_SERVER_KEY + ':'), 'Content-Type': 'application/json', Accept: 'application/json'}, body: JSON.stringify(body)});
    const t = await asJson(res); if (!t.redirect_url) throw bad(502, 'Midtrans: ' + ((t.error_messages || [])[0] || 'gagal membuat transaksi'));
    return {...base, payment_method: method || 'all', payment_url: t.redirect_url, payment_ref: t.token};
  }
  if (gw === 'pakasir') {
    const res = await fetch('https://app.pakasir.com/api/transactioncreate/qris', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({project: E.PAKASIR_PROJECT, order_id: o.reference, amount: o.total, api_key: E.PAKASIR_API_KEY})});
    const t = await asJson(res), p = t.payment; if (!p || !p.payment_number) throw bad(502, 'Pakasir: gagal membuat QRIS');
    return {...base, payment_method: 'QRIS', payment_ref: o.reference, payment_data: {qr_string: p.payment_number, pay_amount: p.total_payment || o.total}};
  }
  if (gw === 'paypal') {
    const api = E.PAYPAL_MODE === 'production' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com', usd = Math.max(0.01, o.total / (st.usd_rate || 16000)).toFixed(2);
    const tk = await asJson(await fetch(api + '/v1/oauth2/token', {method: 'POST', headers: {Authorization: 'Basic ' + btoa(E.PAYPAL_CLIENT_ID + ':' + E.PAYPAL_SECRET), 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'grant_type=client_credentials'}));
    if (!tk.access_token) throw bad(502, 'PayPal: autentikasi gagal');
    const t = await asJson(await fetch(api + '/v2/checkout/orders', {method: 'POST', headers: {Authorization: 'Bearer ' + tk.access_token, 'Content-Type': 'application/json'}, body: JSON.stringify({intent: 'CAPTURE', purchase_units: [{reference_id: o.reference, custom_id: o.reference, amount: {currency_code: 'USD', value: usd}}], application_context: {brand_name: st.store_name || 'Estore', user_action: 'PAY_NOW', return_url: r.url.origin + '/api/paypal/return', cancel_url: site + '/#/orders'}})}));
    const link = (t.links || []).find(l => l.rel === 'approve' || l.rel === 'payer-action'); if (!t.id || !link) throw bad(502, 'PayPal: gagal membuat order');
    return {...base, payment_method: 'PAYPAL', payment_url: link.href, payment_ref: t.id, payment_data: {usd}};
  }
  return base; // manual, qris_auto, crypto
}
async function uniqueCode(r, subtotal) {
  for (let i = 0; i < 12; i++) {
    const uc = 1 + randInt(999), {data} = await r.sb.from('orders').select('id').eq('status', 'PENDING').eq('total_amount', subtotal + uc).gt('expires_at', new Date().toISOString()).limit(1);
    if (!data || !data.length) return uc;
  }
  return 1 + randInt(999);
}
post('/api/checkout', async r => {
  const u = await user(r), b = r.body;
  if (!b.agree) throw bad(400, 'Setujui Syarat & Ketentuan');
  const name = cleanName(b.customer_name), note = String(b.buyer_note || '').replace(/\s+/g, ' ').trim().slice(0, 120) || null;
  limit('co:' + u.id, 10, 6e4);
  const st = await settings(r), gw = String(b.gateway || '');
  if (st.maintenance_mode) throw bad(503, 'Toko sedang dalam pemeliharaan, coba lagi nanti');
  if (st.payments_enabled === false) throw bad(503, 'Pembayaran sedang dinonaktifkan');
  if (!gatewayList(st, r.env).some(g => g.id === gw)) throw bad(400, 'Metode pembayaran tidak tersedia');
  const {items, base} = await priceItems(r, b.items);
  let disc = 0, code = null, coupon = null;
  if (b.coupon) {
    const f = await findCoupon(r, b.coupon, base);
    const {data: claimed} = await r.sb.from('coupons').update({used_count: f.c.used_count + 1}).eq('id', f.c.id).eq('used_count', f.c.used_count).select('id');
    if (!claimed || !claimed.length) throw bad(409, 'Voucher baru saja habis dipakai, coba lagi');
    disc = f.disc; code = f.c.code; coupon = f.c;
  }
  const revert = () => coupon && r.sb.from('coupons').update({used_count: coupon.used_count}).eq('id', coupon.id).then(() => {}, () => {});
  try {
    const uc = gw === 'qris_auto' || gw === 'manual' ? await uniqueCode(r, base - disc) : 0, total = base - disc + uc, reference = newRef(), exp = new Date(Date.now() + 18e5);
    const pay = await createPayment(r, gw, {reference, total, items, name, email: u.email, method: b.method, expires_at: exp.toISOString()});
    const row = {reference, user_id: u.id, email: u.email, items, base_amount: base, unique_code: uc, discount_amount: disc, coupon_code: code, total_amount: total, payment_mode: gw, payment_method: pay.payment_method, payment_url: pay.payment_url, payment_ref: pay.payment_ref, payment_data: {...pay.payment_data, pay_amount: pay.payment_data.pay_amount || total}, customer_name: name, buyer_note: note, expires_at: exp.toISOString()};
    const {data: o, error} = await r.sb.from('orders').insert(row).select().single();
    if (error) { console.error(error); throw bad(500, 'Gagal membuat pesanan — jalankan ulang schema.sql'); }
    notifyBg(r, 'order', '🛒 Pesanan baru ' + o.reference, [`Pembeli: ${name} (${u.email})`, ...items.map(i => `• ${i.name}${i.variant_name ? ' (' + i.variant_name + ')' : ''} ×${i.qty}`), note ? 'Catatan: ' + note : '', `Total: ${rp(total)} via ${GWMETA[gw][0]}`].filter(Boolean), st);
    return {order: o};
  } catch (e) { await revert(); throw e; }
});
post('/api/order/:id/proof', async r => {
  const u = await user(r), note = String(r.body.note || '').slice(0, 500);
  const {data: o} = await r.sb.from('orders').update({proof_note: note || 'Pembeli menandai sudah membayar'}).eq('id', r.params.id).eq('user_id', u.id).eq('status', 'PENDING').select('reference,customer_name,total_amount').maybeSingle();
  if (o) notifyBg(r, 'order', '💸 Pembeli konfirmasi bayar ' + o.reference, [`${o.customer_name || u.email} — ${rp(o.total_amount)}`, note ? 'Catatan: ' + note : ''].filter(Boolean));
  return {ok: true};
});

// ===== Pesanan saya, lookup invoice (tanpa login), unduhan =====
get('/api/my', async r => {
  const u = await user(r);
  const [o, l] = await Promise.all([
    r.sb.from('orders').select('*').eq('user_id', u.id).order('created_at', {ascending: false}).limit(100),
    r.sb.from('licenses').select('id,license_key,order_id,product_id,max_devices,bound_devices,is_revoked,created_at').eq('user_id', u.id).order('created_at', {ascending: false})]);
  return {orders: must(o, 'memuat pesanan') || [], licenses: must(l, 'memuat lisensi') || []};
});
async function signedUrl(r, pid) {
  const {data: p} = await r.sb.from('products').select('delivery_type,file_path,external_url').eq('id', pid).maybeSingle();
  if (!p) return null;
  if (p.delivery_type === 'link') return p.external_url || null;
  if (p.delivery_type !== 'file' || !p.file_path) return null;
  const s = await r.sb.storage.from(BUCKET).createSignedUrl(p.file_path, 600, {download: true});
  return s.error ? null : s.data.signedUrl;
}
get('/api/download/:oid/:pid', async r => {
  const u = await user(r);
  const {data: o} = await r.sb.from('orders').select('items,status,user_id').eq('id', r.params.oid).maybeSingle();
  if (!o || o.user_id !== u.id || o.status !== 'PAID' || !o.items.some(i => i.id === r.params.pid)) throw bad(403, 'Tidak berhak mengunduh');
  const url = await signedUrl(r, r.params.pid);
  if (!url) throw bad(404, 'File belum tersedia');
  return {url};
});
post('/api/order/lookup', async r => {
  limit('lk:' + r.ip, 20, 6e4);
  const ref = String(r.body.reference || '').trim().toUpperCase(), em = String(r.body.email || '').trim().toLowerCase();
  if (ref.length < 6 || !em) throw bad(400, 'Isi nomor invoice dan email');
  const {data: o} = await r.sb.from('orders').select('*').eq('reference', ref).eq('email', em).maybeSingle();
  if (!o) throw bad(404, 'Pesanan tidak ditemukan. Periksa nomor invoice dan email pembeli.');
  const {user_id, ...order} = o, urls = {};
  const {data: L} = await r.sb.from('licenses').select('id,license_key,order_id,product_id,max_devices,is_revoked').eq('order_id', o.id);
  if (o.status === 'PAID') for (const i of o.items) if (i.delivery_type !== 'stock') { const u = await signedUrl(r, i.id); if (u) urls[i.id] = u; }
  return {order, licenses: L || [], urls};
});
post('/api/license/verify', async r => {
  limit('lv:' + r.ip, 60, 6e4);
  const {key: k, device: d} = r.body, ex = {...CORS};
  if (!k || !d) return json({valid: false, error: 'key & device wajib'}, 400, ex);
  const {data: l} = await r.sb.from('licenses').select('*').eq('license_key', String(k)).maybeSingle();
  if (!l || l.is_revoked) return json({valid: false}, 200, ex);
  if (r.body.product_id && r.body.product_id !== l.product_id) return json({valid: false}, 200, ex);
  let b = l.bound_devices || [];
  if (!b.includes(d)) {
    if (b.length >= l.max_devices) return json({valid: false, error: 'Batas perangkat tercapai'}, 200, ex);
    b = [...b, String(d)];
    await r.sb.from('licenses').update({bound_devices: b}).eq('id', l.id);
  }
  return json({valid: true, devices: b.length, max: l.max_devices}, 200, ex);
});

// ===== Fulfillment otomatis =====
const licKey = () => 'ESTORE-' + [0, 1, 2, 3].map(() => randHex(2).toUpperCase()).join('-');
const receipt = (r, o, keys, st) => sendMail(r, {to: o.email, subject: `Pesanan ${o.reference} selesai`,
  text: `Halo ${o.customer_name || ''}, terima kasih!\n\nPesanan ${o.reference} sudah selesai:\n${o.items.map(i => `• ${i.name}${i.variant_name ? ' (' + i.variant_name + ')' : ''} ×${i.qty}`).join('\n')}\n\n${(o.delivered || []).length ? 'Produk Anda:\n' + o.delivered.map(d => `${d.name}\n${d.content}`).join('\n\n') + '\n\n' : ''}${keys.length ? 'Lisensi:\n' + keys.join('\n') + '\n\n' : ''}File & detail lain tersedia di menu "Pesanan" pada ${st.store_name}, atau lewat Cek Pesanan dengan nomor invoice + email ini.`});
async function fulfillOrder(r, id) {
  const {data: o} = await r.sb.from('orders').update({status: 'PAID', paid_at: new Date().toISOString()}).eq('id', id).in('status', ['PENDING', 'EXPIRED']).select().maybeSingle();
  if (!o) return null; // sudah diproses (aman terhadap webhook ganda)
  const st = await settings(r), keys = [], delivered = [], short = [];
  for (const i of o.items) {
    const {data: p} = await r.sb.from('products').select('has_license,max_devices,name,delivery_type').eq('id', i.id).maybeSingle();
    const label = i.name + (i.variant_name ? ' · ' + i.variant_name : '');
    if (p?.delivery_type === 'stock') {
      const {data: rows, error} = await r.sb.rpc('claim_stock_items', {p: i.id, v: i.variant_id || null, q: i.qty, o: o.id});
      if (error) console.error('claim', error);
      for (const x of rows || []) delivered.push({item_id: x.item_id, name: label, content: x.item_content});
      if ((rows || []).length < i.qty) { short.push(label); delivered.push({name: label, content: '⚠ Stok baru habis — admin akan mengirimkan manual secepatnya.'}); }
    } else if (i.variant_id) await r.sb.rpc('decrement_variant_stock', {v: i.variant_id, q: i.qty});
    else await r.sb.rpc('decrement_stock', {p: i.id, q: i.qty});
    if (p?.has_license) for (let n = 0; n < i.qty; n++) {
      const k = licKey();
      await r.sb.from('licenses').insert({license_key: k, order_id: o.id, product_id: i.id, user_id: o.user_id, email: o.email, max_devices: p.max_devices || 1});
      keys.push(p.name + ': ' + k);
    }
  }
  if (delivered.length) { await r.sb.from('orders').update({delivered}).eq('id', o.id); o.delivered = delivered; }
  bg(r, receipt(r, o, keys, st));
  notifyBg(r, 'paid', '✅ Lunas ' + o.reference, [`Pembeli: ${o.customer_name || '-'} (${o.email})`, ...o.items.map(i => `• ${i.name}${i.variant_name ? ' (' + i.variant_name + ')' : ''} ×${i.qty}`), `Total: ${rp(o.total_amount)} via ${o.payment_mode}`, short.length ? '⚠ STOK HABIS, kirim manual: ' + short.join(', ') : ''].filter(Boolean), st);
  return o;
}
async function onPaid(r, o, st) {
  if (!o) return;
  st = st || await settings(r);
  if (st.require_admin_approval) {
    await r.sb.from('orders').update({proof_note: 'Pembayaran masuk, menunggu approval admin'}).eq('id', o.id);
    return notifyBg(r, 'order', '💰 Pembayaran masuk — butuh approval ' + o.reference, [`${o.customer_name || o.email} — ${rp(o.total_amount)}`], st);
  }
  await fulfillOrder(r, o.id);
}
const openOrder = async (r, ref, extra = ['PENDING', 'EXPIRED']) => (await r.sb.from('orders').select('*').eq('reference', String(ref || '')).in('status', extra).maybeSingle()).data;
const expire = (r, o) => o && o.status === 'PENDING' && r.sb.from('orders').update({status: 'EXPIRED'}).eq('id', o.id).eq('status', 'PENDING').then(() => {});

// ===== Webhook gateway =====
post('/api/webhook/tripay', async r => {
  const K = r.env.TRIPAY_PRIVATE_KEY; if (!K) throw bad(503, 'Tripay belum dikonfigurasi');
  const sig = r.headers['x-callback-signature'];
  if (!sig || !safeEq(sig, await hmac(K, r.raw))) throw bad(403, 'Signature tidak valid');
  if (r.headers['x-callback-event'] && r.headers['x-callback-event'] !== 'payment_status') return {success: true};
  const b = r.body, o = await openOrder(r, b.merchant_ref);
  if (o) {
    if (b.status === 'PAID') { if (Number(b.total_amount) === o.total_amount) await onPaid(r, o); else console.error('Tripay: nominal tidak cocok', b.merchant_ref); }
    else if (b.status === 'EXPIRED' || b.status === 'FAILED') await expire(r, o);
  }
  return {success: true};
});
post('/api/webhook/duitku', async r => {
  const E = r.env, b = r.body; if (!E.DUITKU_API_KEY) throw bad(503, 'Duitku belum dikonfigurasi');
  const want = md5(String(b.merchantCode || '') + String(b.amount || '') + String(b.merchantOrderId || '') + E.DUITKU_API_KEY);
  if (b.merchantCode !== E.DUITKU_MERCHANT_CODE || !b.signature || !safeEq(String(b.signature).toLowerCase(), want)) throw bad(403, 'Signature tidak valid');
  const o = await openOrder(r, b.merchantOrderId);
  if (o && String(b.resultCode) === '00') { if (Number(b.amount) === o.total_amount) await onPaid(r, o); else console.error('Duitku: nominal tidak cocok', b.merchantOrderId); }
  return {success: true};
});
post('/api/webhook/midtrans', async r => {
  const K = r.env.MIDTRANS_SERVER_KEY, b = r.body; if (!K) throw bad(503, 'Midtrans belum dikonfigurasi');
  const want = await sha512(String(b.order_id || '') + String(b.status_code || '') + String(b.gross_amount || '') + K);
  if (!b.signature_key || !safeEq(String(b.signature_key), want)) throw bad(403, 'signature_key tidak valid');
  const o = await openOrder(r, b.order_id);
  if (o) {
    const ts = b.transaction_status;
    if (ts === 'settlement' || (ts === 'capture' && (b.fraud_status || 'accept') === 'accept')) { if (Math.round(Number(b.gross_amount)) === o.total_amount) await onPaid(r, o); else console.error('Midtrans: nominal tidak cocok', b.order_id); }
    else if (['expire', 'cancel', 'deny', 'failure'].includes(ts)) await expire(r, o);
  }
  return {ok: true};
});
post('/api/webhook/pakasir', async r => {
  const E = r.env, b = r.body; if (!E.PAKASIR_API_KEY) throw bad(503, 'Pakasir belum dikonfigurasi');
  const o = await openOrder(r, b.order_id);
  if (!o) return {ok: true};
  // Pakasir tidak memakai signature: status diverifikasi balik langsung ke API Pakasir.
  const q = new URLSearchParams({project: E.PAKASIR_PROJECT, amount: String(o.payment_data?.pay_amount || o.total_amount), order_id: o.reference, api_key: E.PAKASIR_API_KEY});
  const d = await asJson(await fetch('https://app.pakasir.com/api/transactiondetail?' + q));
  if (String(d.transaction?.status || '').toLowerCase() === 'completed') await onPaid(r, o);
  return {ok: true};
});
post('/api/webhook/mutasi', async r => {
  const st = await settings(r), sec = r.headers['x-webhook-secret'] || r.headers['x-secret'];
  if (!sec || !st.webhook_secret_key || !safeEq(sec, st.webhook_secret_key)) throw bad(403, 'Secret tidak valid');
  const amt = parseInt(String(r.body.amount ?? r.body.nominal ?? '').replace(/[^\d]/g, ''), 10);
  if (!(amt > 0)) throw bad(400, 'amount tidak valid');
  const {data} = await r.sb.from('orders').select('*').eq('status', 'PENDING').in('payment_mode', ['qris_auto', 'manual']).eq('total_amount', amt).gt('expires_at', new Date().toISOString()).limit(2);
  if (!data || data.length !== 1) return {ok: true, matched: 0, note: data && data.length > 1 ? 'nominal ambigu' : 'tidak ada pesanan cocok'};
  await onPaid(r, data[0], st);
  return {ok: true, matched: 1};
});
get('/api/paypal/return', async r => {
  const E = r.env, site = siteBase(r);
  try {
    const {data: o} = await r.sb.from('orders').select('*').eq('payment_ref', String(r.query.token || '')).eq('payment_mode', 'paypal').maybeSingle();
    if (o && o.status !== 'PAID') {
      const api = E.PAYPAL_MODE === 'production' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
      const tk = await asJson(await fetch(api + '/v1/oauth2/token', {method: 'POST', headers: {Authorization: 'Basic ' + btoa(E.PAYPAL_CLIENT_ID + ':' + E.PAYPAL_SECRET), 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'grant_type=client_credentials'}));
      const c = await asJson(await fetch(api + '/v2/checkout/orders/' + encodeURIComponent(o.payment_ref) + '/capture', {method: 'POST', headers: {Authorization: 'Bearer ' + tk.access_token, 'Content-Type': 'application/json'}}));
      if (c.status === 'COMPLETED') await onPaid(r, o);
    }
  } catch (e) { console.error('paypal return', e); }
  return Response.redirect(site + '/#/orders', 302);
});

// ===== Tiket bantuan =====
async function staff(r, u) { return u.role === 'admin' && await deviceOk(r, u); }
get('/api/tickets', async r => {
  const u = await user(r);
  let q = r.sb.from('tickets').select('*,ticket_messages(*)').order('updated_at', {ascending: false}).limit(150);
  if (!(await staff(r, u))) q = q.eq('user_id', u.id);
  return must(await q, 'memuat tiket') || [];
});
post('/api/tickets', async r => {
  const u = await user(r); limit('tk:' + u.id, 8, 36e5);
  const subject = String(r.body.subject || '').trim().slice(0, 120), body = String(r.body.body || '').trim().slice(0, 2000), cat = TK_CATS.includes(r.body.category) ? r.body.category : 'umum';
  if (subject.length < 3 || body.length < 2) throw bad(400, 'Isi subjek (min. 3 karakter) dan pesan');
  const {data: t, error} = await r.sb.from('tickets').insert({user_id: u.id, email: u.email, subject, category: cat, status: 'OPEN'}).select().single();
  if (error) { console.error(error); throw bad(500, 'Gagal membuat tiket — jalankan ulang schema.sql'); }
  must(await r.sb.from('ticket_messages').insert({ticket_id: t.id, sender_role: 'buyer', body}), 'menyimpan pesan');
  notifyBg(r, 'ticket', `🎫 Tiket baru #TKT-${String(t.ticket_no).padStart(4, '0')}`, [`${u.name || u.email} (${u.email})`, `Kategori: ${cat}`, `Subjek: ${subject}`, body.slice(0, 300)]);
  return {ok: true, id: t.id};
});
async function ticketOf(r) {
  const u = await user(r), {data: t} = await r.sb.from('tickets').select('*').eq('id', r.params.id).maybeSingle();
  const isStaff = await staff(r, u);
  if (!t || (t.user_id !== u.id && !isStaff)) throw bad(404, 'Tiket tidak ditemukan');
  return {u, t, isStaff};
}
post('/api/tickets/:id/reply', async r => {
  const {u, t, isStaff} = await ticketOf(r), body = String(r.body.body || '').trim().slice(0, 2000);
  if (!body) throw bad(400, 'Pesan kosong');
  if (t.status === 'CLOSED') throw bad(400, 'Tiket sudah selesai');
  limit('tr:' + u.id, 30, 36e5);
  must(await r.sb.from('ticket_messages').insert({ticket_id: t.id, sender_role: isStaff ? 'admin' : 'buyer', body}), 'mengirim balasan');
  must(await r.sb.from('tickets').update({status: isStaff ? 'ANSWERED' : 'OPEN', updated_at: new Date().toISOString()}).eq('id', t.id), 'memperbarui tiket');
  const code = '#TKT-' + String(t.ticket_no).padStart(4, '0');
  if (isStaff) { const st = await settings(r); bg(r, sendMail(r, {to: t.email, subject: `Balasan tiket ${code}`, text: `Admin ${st.store_name} membalas tiket Anda "${t.subject}":\n\n${body}\n\nBalas langsung di menu Bantuan.`})); }
  else notifyBg(r, 'ticket', `💬 Balasan tiket ${code}`, [`${u.email}: ${t.subject}`, body.slice(0, 300)]);
  return {ok: true};
});
post('/api/tickets/:id/close', async r => {
  const {t} = await ticketOf(r);
  must(await r.sb.from('tickets').update({status: 'CLOSED', updated_at: new Date().toISOString()}).eq('id', t.id), 'menutup tiket');
  return {ok: true};
});

// ===== ADMIN =====
get('/api/admin/counts', async r => {
  await admin(r);
  const [a, b] = await Promise.all([r.sb.from('orders').select('id', {count: 'exact', head: true}).eq('status', 'PENDING'), r.sb.from('tickets').select('id', {count: 'exact', head: true}).eq('status', 'OPEN')]);
  return {pending: a.count || 0, tickets: b.count || 0};
});
const isUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v || '');
function cleanProduct(b) {
  const s = (k, n = 4000) => { const v = String(b[k] ?? '').trim(); return v ? v.slice(0, n) : null; };
  const name = s('name', 120);
  if (!name) throw bad(400, 'Nama produk wajib diisi');
  const price = intOr(b.price, 0);
  if (price < 0) throw bad(400, 'Harga tidak valid');
  const img = s('image_url', 1000), ext = s('external_url', 1000), dt = ['file', 'link', 'stock'].includes(b.delivery_type) ? b.delivery_type : 'file';
  if (img && !urlOk(img)) throw bad(400, 'URL gambar harus diawali http(s)://');
  if (ext && !urlOk(ext)) throw bad(400, 'Link eksternal harus diawali http(s)://');
  if (dt === 'link' && !ext) throw bad(400, 'Isi link eksternal atau pilih pengiriman lain');
  return {name, category: s('category', 60) || 'Digital Lainnya', badge: s('badge', 24), price, strike_price: intOr(b.strike_price), stock: Math.max(-1, intOr(b.stock, -1)), version: s('version', 40), compat: s('compat', 200), changelog: s('changelog'), description: s('description'),
    image_url: img, gallery: (Array.isArray(b.gallery) ? b.gallery : []).filter(urlOk).slice(0, 8), delivery_type: dt, file_path: dt === 'file' ? s('file_path', 300) : null, external_url: dt === 'link' ? ext : null,
    has_license: !!b.has_license, max_devices: Math.max(1, intOr(b.max_devices, 1)), auto_update: b.auto_update !== false};
}
async function syncVariants(r, pid, list) {
  const {data: ex} = await r.sb.from('product_variants').select('id').eq('product_id', pid), have = new Set((ex || []).map(x => x.id)), keep = new Set();
  const clean = list.slice(0, 20).map((v, i) => {
    const name = String(v.name || '').trim().slice(0, 60), price = intOr(v.price);
    if (!name || price == null || price < 0) throw bad(400, 'Paket varian tidak valid: nama & harga wajib');
    const id = isUuid(v.id) && have.has(v.id) ? v.id : null; if (id) keep.add(id);
    return {id, row: {product_id: pid, name, price, strike_price: intOr(v.strike_price), stock: Math.max(-1, intOr(v.stock, -1)), sort_order: i, is_active: true}};
  });
  for (const id of have) if (!keep.has(id)) await r.sb.from('product_variants').update({is_active: false}).eq('id', id); // nonaktifkan (stok & riwayat aman)
  for (const v of clean) must(v.id ? await r.sb.from('product_variants').update(v.row).eq('id', v.id) : await r.sb.from('product_variants').insert(v.row), 'menyimpan varian');
  return clean.length ? Math.min(...clean.map(v => v.row.price)) : null;
}
async function notifyUpdate(r, p) {
  const st = await settings(r);
  if (discordOk(st.discord_webhook_releases)) {
    const e = {title: `${p.name} v${p.version || '1.0'}`, description: (p.changelog || 'Pembaruan baru tersedia!').slice(0, 1500), color: 0xe6c27a, fields: [{name: 'Harga', value: rp(p.price), inline: true}, {name: 'Kategori', value: p.category, inline: true}]};
    if (urlOk(p.image_url)) e.thumbnail = {url: p.image_url};
    bg(r, fetch(st.discord_webhook_releases, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({embeds: [e]})}));
  }
  if (!p.auto_update) return 0;
  const {data: O} = await r.sb.from('orders').select('email').eq('status', 'PAID').contains('items', [{id: p.id}]).limit(200);
  const mails = [...new Set((O || []).map(x => x.email))].slice(0, 40);
  for (const to of mails) await sendMail(r, {to, subject: `Pembaruan ${p.name} v${p.version || ''}`.trim(), text: `Versi baru ${p.name}${p.version ? ' v' + p.version : ''} sudah tersedia.\n\n${p.changelog || ''}\n\nUnduh ulang gratis di menu "Pesanan" pada ${st.store_name}.`}).catch(e2 => console.error('notify', e2.message));
  return mails.length;
}
get('/api/admin/products', async r => {
  await admin(r);
  const [P, V, A] = await Promise.all([r.sb.from('products').select('*').order('sort_order', {ascending: true}).order('created_at', {ascending: false}), r.sb.from('product_variants').select('*').eq('is_active', true).order('sort_order', {ascending: true}), r.sb.rpc('stock_available')]);
  const av = availMap(A.error ? [] : A.data), list = must(P, 'memuat produk') || [];
  return list.map(p => {
    const vs = (V.data || []).filter(v => v.product_id === p.id).map(v => p.delivery_type === 'stock' ? {...v, stock: av(p.id, v.id)} : v);
    return {...p, variants: vs, ...(p.delivery_type === 'stock' ? {stock_free: av(p.id, null), stock: av(p.id, null)} : {})};
  });
});
post('/api/admin/products/save', async r => {
  await admin(r);
  const row = cleanProduct(r.body), vlist = Array.isArray(r.body.variants) ? r.body.variants : null; let p, old = null;
  if (r.body.id) {
    if (!isUuid(r.body.id)) throw bad(400, 'ID produk tidak valid');
    old = (await r.sb.from('products').select('version').eq('id', r.body.id).maybeSingle()).data;
    p = must(await r.sb.from('products').update({...row, updated_at: new Date().toISOString()}).eq('id', r.body.id).select().single(), 'menyimpan produk');
  } else p = must(await r.sb.from('products').insert(row).select().single(), 'menambah produk');
  if (vlist) { const min = await syncVariants(r, p.id, vlist); if (min != null) { await r.sb.from('products').update({price: min}).eq('id', p.id); p.price = min; } }
  let notified = false;
  if (old && row.version && row.version !== old.version && row.auto_update) { notified = true; bg(r, notifyUpdate(r, p)); }
  return {ok: true, product: p, notified};
});
post('/api/admin/products/:id/duplicate', async r => {
  await admin(r);
  const {data: p} = await r.sb.from('products').select('*').eq('id', r.params.id).maybeSingle();
  if (!p) throw bad(404, 'Produk tidak ditemukan');
  const {id, created_at, updated_at, ...rest} = p;
  const n = must(await r.sb.from('products').insert({...rest, name: p.name + ' (salinan)'}).select().single(), 'menduplikat produk');
  const {data: V} = await r.sb.from('product_variants').select('*').eq('product_id', p.id).eq('is_active', true);
  if (V && V.length) await r.sb.from('product_variants').insert(V.map(({id: _i, created_at: _c, ...v}) => ({...v, product_id: n.id})));
  return {ok: true, id: n.id};
});
post('/api/admin/products/:id/delete', async r => { await admin(r); must(await r.sb.from('products').delete().eq('id', r.params.id), 'menghapus produk'); return {ok: true}; });
post('/api/admin/announce', async r => {
  await admin(r);
  const {data: p} = await r.sb.from('products').select('*').eq('id', String(r.body.id || '')).maybeSingle();
  if (!p) throw bad(404, 'Produk tidak ditemukan');
  return {ok: true, emailed: await notifyUpdate(r, p)};
});
post('/api/admin/upload', async r => {
  await admin(r);
  let form;
  try { form = await r.req.formData(); } catch { throw bad(400, 'Form upload tidak valid'); }
  const f = form.get('file'), img = r.query.kind === 'image';
  if (!f || typeof f === 'string' || typeof f.arrayBuffer !== 'function') throw bad(400, 'File wajib dilampirkan');
  if (f.size > (img ? MAX_IMG : MAX_UPLOAD)) throw bad(413, img ? 'Gambar terlalu besar (maks 5 MB)' : 'File terlalu besar untuk jalur server (maks 25 MB)');
  const name = String(f.name || 'file').replace(/[^\w.\-]/g, '_').slice(-100), ext = (name.split('.').pop() || '').toLowerCase();
  if (!(img ? IMG_EXTS : EXTS).includes(ext)) throw bad(400, 'Tipe file tidak diizinkan (' + (img ? IMG_EXTS : EXTS).join(', ') + ')');
  const path = Date.now() + '-' + randHex(3) + '-' + name, bucket = img ? IMG_BUCKET : BUCKET;
  const up = await r.sb.storage.from(bucket).upload(path, f, {contentType: f.type || (img ? 'image/' + ext : 'application/octet-stream'), upsert: true});
  if (up.error) { console.error(up.error); throw bad(500, 'Gagal mengunggah ke Supabase Storage: ' + (up.error.message || '') + ' — pastikan schema.sql sudah dijalankan'); }
  return img ? {path, url: r.sb.storage.from(bucket).getPublicUrl(path).data.publicUrl} : {path};
});

// --- banner ---
get('/api/admin/banners', async r => { await admin(r); return must(await r.sb.from('banners').select('*').order('sort_order', {ascending: true}).order('created_at', {ascending: true}), 'memuat banner') || []; });
post('/api/admin/banners/save', async r => {
  await admin(r);
  const b = r.body, s = (k, n) => { const v = String(b[k] ?? '').trim(); return v ? v.slice(0, n) : null; };
  const title = s('title', 80); if (!title) throw bad(400, 'Judul banner wajib diisi');
  const img = s('image_url', 1000), cu = s('cta_url', 500);
  if (img && !urlOk(img)) throw bad(400, 'URL gambar harus diawali http(s)://');
  if (cu && !(urlOk(cu) || /^#\/[a-z]*$/i.test(cu) || /^\/[\w\-/]*$/.test(cu))) throw bad(400, 'Link tombol harus http(s)://, #/halaman, atau /path');
  const row = {title, subtitle: s('subtitle', 160), image_url: img, cta_label: s('cta_label', 30), cta_url: cu, is_active: b.is_active !== false};
  if (b.id) { if (!isUuid(b.id)) throw bad(400, 'ID tidak valid'); must(await r.sb.from('banners').update(row).eq('id', b.id), 'menyimpan banner'); }
  else { const {data: m} = await r.sb.from('banners').select('sort_order').order('sort_order', {ascending: false}).limit(1); must(await r.sb.from('banners').insert({...row, sort_order: (m?.[0]?.sort_order ?? -1) + 1}), 'menambah banner'); }
  return {ok: true};
});
post('/api/admin/banners/:id/delete', async r => { await admin(r); must(await r.sb.from('banners').delete().eq('id', r.params.id), 'menghapus banner'); return {ok: true}; });
post('/api/admin/banners/:id/move', async r => {
  await admin(r);
  const L = must(await r.sb.from('banners').select('id').order('sort_order', {ascending: true}).order('created_at', {ascending: true}), 'memuat banner') || [], i = L.findIndex(x => x.id === r.params.id), j = i + (r.body.dir === 'up' ? -1 : 1);
  if (i < 0 || j < 0 || j >= L.length) return {ok: true};
  [L[i], L[j]] = [L[j], L[i]];
  for (let k = 0; k < L.length; k++) await r.sb.from('banners').update({sort_order: k}).eq('id', L[k].id);
  return {ok: true};
});

// --- stok digital ---
get('/api/admin/stock', async r => {
  await admin(r);
  const pid = String(r.query.product_id || ''); if (!isUuid(pid)) throw bad(400, 'product_id tidak valid');
  return {items: must(await r.sb.from('stock_items').select('id,variant_id,content,order_id').eq('product_id', pid).order('created_at', {ascending: false}).limit(500), 'memuat stok') || []};
});
post('/api/admin/stock/add', async r => {
  await admin(r);
  const pid = String(r.body.product_id || ''), vid = r.body.variant_id || null;
  const {data: p} = await r.sb.from('products').select('id,delivery_type').eq('id', pid).maybeSingle();
  if (!p || p.delivery_type !== 'stock') throw bad(400, 'Produk ini bukan tipe stok digital');
  if (vid) { const {data: v} = await r.sb.from('product_variants').select('id').eq('id', vid).eq('product_id', pid).maybeSingle(); if (!v) throw bad(400, 'Varian tidak valid'); }
  const lines = (Array.isArray(r.body.lines) ? r.body.lines : []).map(x => String(x).trim().slice(0, 500)).filter(Boolean).slice(0, 500);
  if (!lines.length) throw bad(400, 'Isi minimal satu baris stok');
  must(await r.sb.from('stock_items').insert(lines.map(content => ({product_id: pid, variant_id: vid, content}))), 'menambah stok');
  return {ok: true, added: lines.length};
});
post('/api/admin/stock/:id/delete', async r => { await admin(r); must(await r.sb.from('stock_items').delete().eq('id', r.params.id).is('order_id', null), 'menghapus stok'); return {ok: true}; });

// --- voucher ---
get('/api/admin/coupons', async r => { await admin(r); return must(await r.sb.from('coupons').select('*').order('created_at', {ascending: false}), 'memuat kupon') || []; });
post('/api/admin/coupons/save', async r => {
  await admin(r);
  const b = r.body, code = String(b.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  if (code.length < 3) throw bad(400, 'Kode minimal 3 karakter (huruf/angka)');
  const type = b.discount_type === 'fixed' ? 'fixed' : 'percent', val = intOr(b.discount_value, 0);
  if (val < 1 || (type === 'percent' && val > 100)) throw bad(400, 'Nilai potongan tidak valid');
  const row = {code, discount_type: type, discount_value: val, min_purchase: Math.max(0, intOr(b.min_purchase, 0)), max_uses: intOr(b.max_uses), expires_at: b.expires_at ? new Date(b.expires_at).toISOString() : null, is_active: b.is_active !== false};
  const res = b.id ? await r.sb.from('coupons').update(row).eq('id', b.id) : await r.sb.from('coupons').insert(row);
  if (res.error) throw bad(res.error.code === '23505' ? 409 : 500, res.error.code === '23505' ? 'Kode sudah dipakai' : 'Gagal menyimpan kupon');
  return {ok: true};
});
post('/api/admin/coupons/:id/delete', async r => { await admin(r); must(await r.sb.from('coupons').delete().eq('id', r.params.id), 'menghapus kupon'); return {ok: true}; });

// --- pesanan, lisensi, perangkat ---
get('/api/admin/orders', async r => {
  await admin(r);
  let q = r.sb.from('orders').select('*').order('created_at', {ascending: false}).limit(150);
  if (['PAID', 'PENDING', 'EXPIRED'].includes(r.query.status)) q = q.eq('status', r.query.status);
  const s = String(r.query.q || '').replace(/[^\w@.\- ]/g, '').trim();
  if (s) q = q.or(`reference.ilike.%${s}%,email.ilike.%${s}%,customer_name.ilike.%${s}%`);
  return must(await q, 'memuat pesanan') || [];
});
post('/api/admin/orders/:id/approve', async r => { await admin(r); return {ok: !!(await fulfillOrder(r, r.params.id))}; });
post('/api/admin/orders/:id/resend', async r => {
  await admin(r);
  const {data: o} = await r.sb.from('orders').select('*').eq('id', r.params.id).maybeSingle();
  if (!o || o.status !== 'PAID') throw bad(400, 'Hanya pesanan selesai yang bisa dikirim ulang');
  const {data: L} = await r.sb.from('licenses').select('license_key,product_id').eq('order_id', o.id);
  await receipt(r, o, (L || []).map(l => (o.items.find(i => i.id === l.product_id)?.name || 'Lisensi') + ': ' + l.license_key), await settings(r));
  return {ok: true};
});
get('/api/admin/licenses', async r => {
  await admin(r);
  let q = r.sb.from('licenses').select('*').order('created_at', {ascending: false}).limit(200);
  const s = String(r.query.q || '').replace(/[^\w@.\- ]/g, '').trim();
  if (s) q = q.or(`license_key.ilike.%${s}%,email.ilike.%${s}%`);
  return must(await q, 'memuat lisensi') || [];
});
post('/api/admin/licenses/:id/:act', async r => {
  await admin(r);
  const a = r.params.act, p = a === 'reset' ? {bound_devices: []} : a === 'revoke' ? {is_revoked: true} : a === 'restore' ? {is_revoked: false} : null;
  if (!p) throw bad(400, 'Aksi tidak dikenal');
  must(await r.sb.from('licenses').update(p).eq('id', r.params.id), 'memperbarui lisensi');
  return {ok: true};
});
get('/api/admin/devices', async r => {
  const u = await admin(r);
  return {current: String(r.headers['x-device-id'] || ''), devices: must(await r.sb.from('verified_devices').select('device_id,created_at').eq('user_id', u.id).order('created_at', {ascending: false}), 'memuat perangkat') || []};
});
post('/api/admin/devices/delete', async r => { const u = await admin(r); must(await r.sb.from('verified_devices').delete().eq('user_id', u.id).eq('device_id', String(r.body.device_id || '')), 'menghapus perangkat'); return {ok: true}; });

// --- pengaturan & notifikasi ---
get('/api/admin/settings', async r => { await admin(r); return {...(await settings(r)), gateway_ready: gwReady(r.env)}; });
post('/api/admin/settings/save', async r => {
  await admin(r);
  const b = r.body, s = (k, n = 2000) => { const v = String(b[k] ?? '').trim(); return v ? v.slice(0, n) : null; };
  const gws = (Array.isArray(b.enabled_gateways) ? b.enabled_gateways : []).filter(x => ALL_GW.includes(x));
  if (!gws.length) throw bad(400, 'Aktifkan minimal satu gateway pembayaran');
  const tg = s('telegram_bot_token', 100); if (tg && !tgOk(tg)) throw bad(400, 'Format Telegram Bot Token tidak valid');
  const hooks = ['discord_webhook_sales', 'discord_webhook_releases', 'discord_webhook_tickets'].map(k => [k, s(k, 500)]);
  for (const [k, v] of hooks) if (v && !discordOk(v)) throw bad(400, 'URL webhook Discord tidak valid (' + k.replace('discord_webhook_', '') + ')');
  const row = {store_name: s('store_name', 60) || 'Estore', store_logo_url: s('store_logo_url', 1000), tagline: s('tagline', 140), banner_text: s('banner_text', 200), whatsapp_url: s('whatsapp_url', 300), discord_invite_url: s('discord_invite_url', 300), terms_text: s('terms_text'),
    require_otp_signup: b.require_otp_signup !== false, enabled_gateways: gws, payment_mode: gws.includes(b.payment_mode) ? b.payment_mode : gws[0], require_admin_approval: !!b.require_admin_approval,
    maintenance_mode: !!b.maintenance_mode, payments_enabled: b.payments_enabled !== false, manual_qris_url: s('manual_qris_url', 1000), manual_bank_info: s('manual_bank_info'), crypto_info: s('crypto_info'), usd_rate: Math.max(1, intOr(b.usd_rate, 16000)),
    telegram_bot_token: tg, telegram_chat_id: s('telegram_chat_id', 60), ...Object.fromEntries(hooks), updated_at: new Date().toISOString()};
  must(await r.sb.from('store_settings').update(row).eq('id', 1), 'menyimpan pengaturan');
  return {ok: true};
});
post('/api/admin/notify/test', async r => {
  await admin(r);
  const sent = await notify(r, 'order', '✅ Tes notifikasi Estore', ['Notifikasi berfungsi. Anda akan menerima kabar pesanan, pembayaran lunas, dan tiket baru di sini.']);
  if (!sent) throw bad(400, 'Isi dulu Telegram (token + chat ID) atau webhook Discord, lalu simpan pengaturan');
  return {ok: true};
});

// --- statistik & CSV ---
get('/api/admin/stats', async r => {
  await admin(r);
  const n = r.query.days === '30' ? 30 : 7, from = new Date();
  from.setUTCHours(0, 0, 0, 0); from.setTime(from.getTime() - (n - 1) * 864e5);
  const [o, pend, prod, lic] = await Promise.all([
    r.sb.from('orders').select('total_amount,items,paid_at').eq('status', 'PAID').gte('paid_at', from.toISOString()),
    r.sb.from('orders').select('id', {count: 'exact', head: true}).eq('status', 'PENDING'),
    r.sb.from('products').select('id', {count: 'exact', head: true}),
    r.sb.from('licenses').select('id', {count: 'exact', head: true}).eq('is_revoked', false)]);
  const day = {}, cat = {};
  for (let i = 0; i < n; i++) { const d = new Date(from.getTime() + i * 864e5).toISOString().slice(0, 10); day[d] = {date: d, revenue: 0, sales: 0}; }
  let revenue = 0, sales = 0;
  (must(o, 'memuat statistik') || []).forEach(x => {
    const d = String(x.paid_at).slice(0, 10);
    revenue += x.total_amount; sales++;
    if (day[d]) { day[d].revenue += x.total_amount; day[d].sales++; }
    x.items.forEach(i => { cat[i.category] = (cat[i.category] || 0) + i.price * i.qty; });
  });
  return {daily: Object.values(day), categories: Object.entries(cat).map(([name, rev]) => ({name, revenue: rev})).sort((a, b) => b.revenue - a.revenue),
    totals: {revenue, sales, pending: pend.count || 0, products: prod.count || 0, licenses: lic.count || 0}};
});
get('/api/admin/report.csv', async r => {
  await admin(r);
  const o = must(await r.sb.from('orders').select('*').eq('status', 'PAID').order('paid_at', {ascending: false}).limit(5000), 'memuat laporan') || [];
  const c = v => '"' + String(v ?? '').replace(/"/g, '""').replace(/^[=+\-@]/, "'$&") + '"';
  const head = ['Referensi', 'Nama Pembeli', 'Email', 'Catatan', 'Item', 'Subtotal', 'Voucher', 'Diskon', 'Kode Unik', 'Total', 'Gateway', 'Dibuat', 'Dibayar'].map(c).join(',');
  const rows = o.map(x => [x.reference, x.customer_name, x.email, x.buyer_note, x.items.map(i => i.name + (i.variant_name ? ' (' + i.variant_name + ')' : '') + ' x' + i.qty).join('; '), x.base_amount, x.coupon_code, x.discount_amount, x.unique_code, x.total_amount, x.payment_mode, x.created_at, x.paid_at].map(c).join(','));
  return new Response('\ufeff' + [head, ...rows].join('\n'), {headers: {...SEC, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="laporan-penjualan.csv"', 'Cache-Control': 'no-store'}});
});

// ---------- dispatcher /api ----------
async function api(req, env, ctx, url) {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS' && path === '/api/license/verify') return new Response(null, {status: 204, headers: {...SEC, ...CORS}});
  let hit = null, wrongMethod = false;
  for (const [m, p, f] of routes) {
    const params = match(p, path);
    if (!params) continue;
    if (m !== req.method) { wrongMethod = true; continue; }
    hit = {f, params}; break;
  }
  if (!hit) return json({error: wrongMethod ? 'Method tidak diizinkan' : 'Endpoint tidak ditemukan'}, wrongMethod ? 405 : 404);
  try {
    let raw = '', body = {};
    const ct = (req.headers.get('content-type') || '').toLowerCase();
    if (req.method === 'POST' && !ct.startsWith('multipart/')) {
      raw = await req.text();
      if (raw) {
        if (ct.includes('application/x-www-form-urlencoded')) body = Object.fromEntries(new URLSearchParams(raw));
        else { try { body = JSON.parse(raw); } catch { throw bad(400, 'JSON tidak valid'); } }
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    }
    const headers = Object.fromEntries([...req.headers].map(([k, v]) => [k.toLowerCase(), v]));
    const r = {req, env, ctx, url, headers, raw, body, params: hit.params, query: Object.fromEntries(url.searchParams),
      ip: headers['cf-connecting-ip'] || 'unknown',
      admins: (env.ADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean),
      get sb() { return sbOf(env); }};
    const out = await hit.f(r);
    return out instanceof Response ? out : json(out);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error(e);
    return json({error: status < 500 || e.expose ? e.message : 'Terjadi kesalahan server'}, status);
  }
}

// ---------- aset statis + fallback SPA ----------
async function serveAsset(req, env, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method Not Allowed', {status: 405, headers: {...SEC, Allow: 'GET, HEAD'}});
  if (!env.ASSETS) return new Response('Binding ASSETS tidak ada: periksa [assets] di wrangler.toml', {status: 500});
  let res = await env.ASSETS.fetch(req);
  if (res.status === 404 && ((req.headers.get('accept') || '').includes('text/html') || !(url.pathname.split('/').pop() || '').includes('.')))
    res = await env.ASSETS.fetch(new Request(new URL('/', url), {method: 'GET', headers: req.headers}));
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SEC)) out.headers.set(k, v);
  return out;
}

export default {
  async fetch(req, env, ctx) {
    try {
      const url = new URL(req.url);
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return await api(req, env, ctx, url);
      return await serveAsset(req, env, url);
    } catch (e) { console.error(e); return json({error: 'Terjadi kesalahan server'}, 500); }
  },
  async scheduled(event, env, ctx) {
    try {
      const sb = sbOf(env), now = new Date().toISOString();
      const a = await sb.from('orders').update({status: 'EXPIRED'}).eq('status', 'PENDING').lt('expires_at', now);
      const b = await sb.from('otp_codes').delete().lt('expires_at', now);
      if (a.error || b.error) console.error('cron', a.error || b.error);
    } catch (e) { console.error('cron', e); }
  }
};
