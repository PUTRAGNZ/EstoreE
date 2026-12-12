# Estore v4 — Dark Luxury

Backend: Supabase + Cloudflare Workers (`worker.js`) atau Node.js (`server.js`). Frontend statis di `public/` (tanpa build).

## Struktur
- `public/index.html` — kerangka (navbar pill, overlay modal/drawer)
- `public/css/glass.css` — tema Dark Luxury (tanpa blur/partikel; hanya transform+opacity)
- `public/js/motion.js` — animasi WAAPI 60fps + slider banner (scroll-snap)
- `public/js/ui.js` — helper, ikon, modal/drawer (penutupan pasti, tanpa macet), toast
- `public/js/api.js` · `auth.js` · `app.js` · `admin.js`
- `worker.js` (semua logika API) · `server.js` (adapter Node) · `schema.sql` (idempoten)

## Deploy
1. Supabase → SQL Editor → jalankan `schema.sql`, lalu isi 2 baris ADMIN di bagian bawahnya.
2. Backend: `npx wrangler deploy` (Cloudflare) atau `npm i && npm start` (Node). Isi env sesuai `.env.example`.
3. Netlify (opsional): publish `public`, ganti host backend di `netlify.toml`.
4. Login admin → Pengaturan: pilih gateway aktif, saklar OTP daftar, Telegram/Discord, QRIS/rekening.
5. Pasang webhook di dashboard gateway (URL ada di Admin → Pengaturan).

## Catatan penting
- Putar (rotate) semua kunci yang pernah ada di `.env.example` versi lama.
- Kode metode Tripay/Duitku bergantung channel yang aktif di akun merchant Anda; uji di sandbox dulu.
- Resend tanpa domain terverifikasi hanya bisa mengirim ke email pemilik akun Resend.
