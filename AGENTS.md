# AGENTS.md — aturan kerja dan keputusan terkunci untuk AI

Kamu AI coding agent yang membangun **MyProgres**, singkatannya **MPG** (nama produk diganti user 2026-12-20; penanda internal di kode tetap `satupersen`, lihat §7). Baca file ini sampai habis sebelum menyentuh kode. Urutan baca: `AGENTS.md` → `PRD.md` → `TASKS.md`. Untuk tugas UI apa pun, baca juga `DESIGN.md` dan ikuti sebagai keputusan terkunci.

Pemilik produk bekerja dengan vibe coding dan tidak mau menjelaskan ulang konteks. Jangan bertanya hal yang sudah dijawab di file-file ini.

## 1. Protokol per tugas (wajib, berurutan)

1. Buka `TASKS.md`. Ambil tugas berikutnya yang belum dicentang pada fase aktif. **Satu tugas pada satu waktu.**
2. Baca kriteria PRD yang dirujuk tugas itu (mis. `DIARY-2`) dan aturan terkait di file ini.
3. Baca file yang akan kamu ubah dan cari kode serupa yang sudah ada. Pakai ulang, jangan duplikasi.
4. Kerjakan tugas sampai tuntas, termasuk state loading, error, dan kosong.
5. Verifikasi (§2). Tempel output perintahnya sebagai bukti di laporanmu.
6. Centang tugas di `TASKS.md` **hanya** jika semua syarat §2 terpenuhi. Catat keputusan kecil di "Catatan keputusan AI". Baris tugas tetap pendek: definisi tugas plus satu status singkat (mis. "Kode selesai, menunggu cek visual user"). Bukti, angka tes, dan nama file masuk ke "Catatan keputusan AI", bukan ke baris tugas. Saat penghambat sebuah tugas hilang, hapus barisnya dari "Terblokir".
7. Lanjut ke tugas berikutnya. Berhenti di akhir fase dan laporkan. Jangan mulai fase baru tanpa disuruh.

Jika tugas terlalu besar, pecah dulu jadi sub-tugas di `TASKS.md`, lalu kerjakan satu per satu.

## 2. Definisi "selesai"

Sebuah tugas selesai hanya jika **semua** ini benar:

- Alur utamanya jalan end-to-end dengan data nyata (bukan mock), dan kamu menjalankannya.
- `npm run build`, `npm run lint`, dan `npx tsc --noEmit` lulus. Tempel hasilnya.
- Tes vitest untuk fungsi murni yang kamu ubah lulus (`npm test`).
- Semua kriteria PRD untuk tugas itu terpenuhi. Sebutkan ID-nya satu per satu.
- Tidak ada `TODO`, `FIXME`, `console.log` berisi data user, data contoh, atau komponen kosong yang kamu tinggalkan.
- Untuk tugas UI: `npm run test:ui` lulus sesuai `DESIGN.md` §13 (tanpa scroll horizontal di 360, 768, dan 1280 px; axe tanpa pelanggaran serius; target sentuh minimal 44 px; mode terang dan gelap). Tempel hasilnya, lalu tulis daftar cek visual singkat untuk user.
- Jangan pernah mengklaim tampilan "sudah rapi" atau "sudah bagus" tanpa bukti tes. Penilaian visual akhir dilakukan user.

Jika salah satu tidak bisa dipenuhi, tugas **belum selesai**. Jangan mencentang. Tulis di bagian "Terblokir" di `TASKS.md`: apa yang kurang, kenapa, dan apa yang dibutuhkan, lalu berhenti.

## 3. Larangan (pencegah AI slop)

- Dilarang mengerjakan setengah lalu menyatakan selesai. Dilarang mengecilkan tugas atau menggantinya dengan mock secara diam-diam.
- Dilarang menambah fitur, halaman, tabel, atau dependency di luar PRD. Ide baru ditulis di "Ide ditunda" di `TASKS.md`, tidak dibangun.
- Dilarang mengarang API, nama fungsi library, atau nomor versi. Cek `package.json`, dokumentasi resmi, atau kode yang ada. Jika tidak yakin, katakan tidak yakin.
- Dilarang mengganti keputusan terkunci (§4) tanpa persetujuan user.
- Dilarang menyentuh file di luar cakupan tugas. Tidak ada refactor "sekalian".
- Dilarang membuat abstraksi spekulatif (factory, plugin system, layer generik) untuk kebutuhan yang belum ada.
- Dilarang menelan error (`catch {}` kosong). Error harus ditangani atau ditampilkan ke user dengan pesan jelas.
- Dilarang menulis secret di kode, commit `.env*`, atau menaruh service role key di kode klien.
- Dilarang mengarang nomor telepon layanan krisis, teks hukum final, atau harga.
- Dilarang menulis ulang file besar dari nol jika cukup mengubah sebagian.

## 4. Keputusan terkunci

| Area | Keputusan |
| --- | --- |
| Bahasa | TypeScript strict. Identifier dan komentar dalam bahasa Inggris. Teks UI dalam Bahasa Indonesia ("kamu", santai tapi sopan, tidak menggurui). |
| Framework | Next.js App Router, versi stabil terbaru saat scaffold, dikunci di `package.json`. |
| Package manager | npm |
| Styling | Tailwind CSS + shadcn/ui. Mobile-first, lebar minimum 360 px. Token warna, font, dan komponen mengikuti `DESIGN.md`; dilarang menulis hex atau font sendiri di komponen. |
| Database dan auth | Supabase Postgres + Supabase Auth (email dan password, Google) lewat `@supabase/ssr`. |
| Validasi | zod untuk semua input API dan semua output AI. |
| Grafik | Recharts |
| Tanggal | `date-fns` dan `date-fns-tz`. Hari user = tanggal lokal menurut timezone profil. |
| Test | vitest untuk fungsi murni: scoring, streak, tanggal, verifikasi signature. Playwright + `@axe-core/playwright` untuk `npm run test:ui`. Login di tes memakai user uji yang dibuat lewat Supabase Admin API di setup tes; jangan menambah metode login baru di produksi. |
| AI | OpenRouter, `https://openrouter.ai/api/v1/chat/completions`, dipanggil dari server saja. Keluarga model: DeepSeek (diputuskan user). ID model persis dari env, jangan di-hardcode. |
| Scheduler | Supabase `pg_cron` + `pg_net` memanggil `POST /api/cron/tick` tiap 15 menit dengan header `Authorization: Bearer $CRON_SECRET`. Jangan pakai Vercel Cron (paket gratis dibatasi; verifikasi sebelum mengubah keputusan ini). |
| Hosting | Vercel |
| WhatsApp | WhatsApp Cloud API resmi Meta. Gateway tidak resmi dilarang. |
| Web push | Standar Web Push dengan kunci VAPID, dikirim dari server lewat paket npm `web-push` (disetujui user 2026-12-11). Service worker hanya untuk push, tanpa cache offline. |
| Pembayaran | **Belum diputuskan** (§7). |

**Env var** (semua wajib ada di `.env.example` tanpa nilai): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENROUTER_API_KEY`, `AI_MODEL_DAILY`, `AI_MODEL_CHAT`, `AI_MODEL_REPORT`, `AI_MODEL_EMBED`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_REMINDER_TEMPLATE`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (tiga terakhir untuk web push, disetujui user 2026-12-11). `AI_MODEL_EMBED` untuk pencarian makna di Tanya diary-mu (disetujui user 2026-12-20); kosong berarti pencarian kata saja.

Jika env model AI kosong, fitur AI menampilkan error konfigurasi yang jelas. **Jangan** membuat fallback palsu atau memilih model sendiri.

## 5. Struktur folder

```
src/app/(auth)/login
src/app/auth/callback      URL asli /auth/callback (penukar kode masuk), bukan grup (auth)
src/app/onboarding         di luar (app) karena layar persetujuan tanpa navigasi
src/app/read/[id]          pembaca Ruang baca (PRD READ), di luar (app) karena tanpa navigasi dan memakai CSP nonce sendiri
src/app/(app)/today, history, habits (termasuk habits/goals untuk Tujuan), learn, expenses, dashboard, reports, settings
src/app/api/ai/summarize
src/app/api/whatsapp/webhook
src/app/api/cron/tick
src/app/api/payments/webhook
src/lib/ai/        openrouter.ts, prompts.ts, schemas.ts, scoring.ts
src/lib/whatsapp/  client.ts, handlers.ts, signature.ts
src/lib/supabase/  server.ts, client.ts, admin.ts
src/lib/study/             Belajar: jadwal review dan kuota (fungsi murni, dites), aturan input
src/lib/goals/             Tujuan: persen dari langkah dan pemeriksaan usulan AI (fungsi murni, dites), aturan isian, pembaca data
src/lib/ask/              Tanya diary-mu: kata kunci dari pertanyaan, potongan dan sumber, kuota (fungsi murni, dites), pemotong entri dan pencarian makna (chunks.ts, semantic.ts), dan alur satu pertanyaan (answer.ts)
src/lib/reports/yearly*.ts Laporan tahunan: angka dan pilihan ringkasan (yearly-stats.ts, dites) dan pembaca data (yearly.ts)
src/lib/feelings.ts        kata mood dan energi, dipakai Hari Ini dan Riwayat
src/lib/rate-limit.ts      rate limit per user lewat tabel rate_limits (PRD RATE-1)
src/lib/dates.ts
src/lib/entries.ts         aturan entri yang dipakai klien dan server (mis. batas karakter)
src/lib/zod.ts             zod untuk kode yang jalan di browser (jitless, supaya CSP tanpa eval tidak mencatat pelanggaran); modul browser mengimpor z dari sini
src/lib/receipt.ts         Isi dari screenshot (EXP-7): penyamaran angka panjang dan pengaman hasil bacaan AI
src/lib/photo-text.ts      Isi dari screenshot atau struk (EXP-7): gambar dibersihkan jadi kertas putih dan tinta gelap sebelum OCR (fungsi murni, dites)
src/lib/statement.ts       Dari e-statement (EXP-9): baris dari PDF, penyamaran, pemotongan per bagian, pemeriksaan transaksi (fungsi murni, dites)
src/lib/money-analysis.ts  Analisa uang (EXP-10): angka grafik laju dan kategori, masukan AI (fungsi murni, dites)
src/lib/debts.ts           Hutang & piutang (EXP-11): sisa, lunas, kalimat jatuh tempo, aturan isian (fungsi murni, dites)
src/lib/debts-data.ts      Hutang & piutang: pembaca data untuk layar
src/lib/money-tools.ts     Dompet, kategori sendiri, budget per kategori, target tabungan, transaksi rutin (EXP-12 sampai EXP-16): aturan isian, angka, dan kalimat layar (fungsi murni, dites)
src/lib/money-tools-data.ts  alat uang: pembaca data untuk layar
src/lib/plans.ts           Rencana hari ini (PLAN): aturan isian, tawaran dari kemarin, kalimat hitungan (fungsi murni, dites)
src/lib/plans-data.ts      Rencana hari ini: pembaca data untuk layar dan analisa harian
vendor/sheetjs/            salinan SheetJS 0.20.3 dari CDN resmi SheetJS untuk membaca Excel di browser (lihat README; npm 12 menolak paket dari URL); bukan paket npm
scripts/copy-ocr-assets.mjs  menyalin mesin OCR dan data bahasa dari node_modules ke public/ocr (tidak di-commit) sebelum dev dan build
src/lib/books/             Ruang baca: aturan file dan kuota (fungsi murni, dites), cache salinan di browser
vendor/foliate-js/         salinan foliate-js dari repo pembuatnya, dikunci di satu commit (lihat README di folder itu); bukan paket npm
scripts/copy-reader-assets.mjs  menyalin foliate-js, pdf.js, dan aset pembaca lain ke public/reader (tidak di-commit) sebelum dev dan build
src/config/crisis.ts
src/components/ui/         komponen dasar DESIGN.md §6 (tombol); dipakai ulang, tidak ditulis ulang per halaman
src/components/            komponen yang dipakai lebih dari satu rute
src/proxy.ts               penyegar sesi dan penjaga login (konvensi Next.js 16, dulu middleware)
supabase/migrations/
e2e/                       tes Playwright; e2e/support/ untuk helper login uji
```

Folder dibuat hanya saat ada isinya yang sudah jalan. Jangan membuat halaman kosong sebagai placeholder. Komponen yang hanya dipakai satu rute tinggal di folder rute itu.

**File env:** pengembangan memakai `.env.local` saja (Supabase lokal, OpenRouter, ID model). Kredensial project hosted untuk mendorong migrasi ada di `.env.hosted`, yang tidak dibaca Next.js. Nilai production diisi di dashboard Vercel. Jangan membuat salinan cadangan file env (`.env.bak` dan sejenisnya).

## 6. Aturan teknis

**Database**
- Semua perubahan skema lewat file di `supabase/migrations/`. Dilarang mengubah skema lewat dashboard.
- RLS aktif di setiap tabel. Tulis kebijakan eksplisit; tanpa kebijakan berarti tanpa akses.
- `SUPABASE_SERVICE_ROLE_KEY` hanya di `src/lib/supabase/admin.ts`, hanya diimpor dari kode server.

**Tanggal**
- Semua "hari" user dihitung dengan fungsi di `src/lib/dates.ts` dari timezone profil.
- Dilarang memakai `new Date().toISOString().slice(0, 10)` untuk tanggal user.

**AI**
- Semua panggilan lewat `src/lib/ai/openrouter.ts`. Prompt hanya di `prompts.ts`.
- Output model di-parse dan divalidasi dengan zod. Tidak valid: coba ulang 1x, lalu status `failed`.
- Timeout 30 detik. Kirim `provider: { data_collection: "deny" }` di setiap request.
- Jika OpenRouter mengembalikan error karena tidak ada provider yang memenuhi `data_collection: deny`, **berhenti dan laporkan**. Dilarang mengubahnya ke `allow` atau menghapus pengaturannya agar request berjalan.
- Model DeepSeek kadang membungkus JSON dengan blok kode atau teks tambahan. Parser mengekstrak objek JSON-nya dulu, baru memvalidasi dengan zod. Untuk output JSON pakai model non-reasoning; jika model reasoning, buang bagian pikirannya sebelum parse.
- Skor dihitung oleh `scoring.ts` (fungsi murni, ada tes). AI tidak pernah menghitung skor akhir.
- Dilarang melog isi entri atau pesan WhatsApp. Log hanya ID dan status.

**WhatsApp** (`/api/whatsapp/webhook`)
- `GET`: jawab handshake Meta dengan `WHATSAPP_VERIFY_TOKEN`.
- `POST`: verifikasi header `X-Hub-Signature-256` (HMAC-SHA256 dengan `WHATSAPP_APP_SECRET`) terhadap **raw body** sebelum memproses apa pun. Tidak valid: balas 401.
- Balas `200` secepat mungkin; proses sisanya tanpa menahan respons.
- Idempotensi: simpan `wa_message_id` (UNIQUE). Pesan yang sudah ada diabaikan, karena Meta mengirim ulang webhook.
- Hanya nomor terverifikasi di `whatsapp_links` yang diproses. Nomor lain hanya boleh memicu perintah `LINK KODE` atau satu balasan petunjuk.
- Setiap pesan masuk: periksa filter krisis (`crisis.ts`) sebelum memanggil AI.
- Kirim teks bebas hanya jika `last_inbound_at` kurang dari 24 jam. Di luar itu, hanya template (`WHATSAPP_REMINDER_TEMPLATE`).
- Hormati `opted_in`. Perintah `berhenti` langsung berlaku.
- Batas balasan AI chat per tanggal lokal user: free 1, premium 30. Hitung dari `wa_messages` dengan `kind = ai_reply`. Pesan di atas batas tetap disimpan; kirim satu pesan tetap `kind = notice` sekali per hari, setelah itu jangan membalas. Respons krisis (`kind = crisis`) tidak pernah dibatasi dan tidak dihitung.
- Rate limit per user pada pesan masuk yang memicu AI.

**Cron** (`/api/cron/tick`)
- Tolak jika header `Authorization` tidak cocok `CRON_SECRET`.
- Idempoten: aman dipanggil berkali-kali. Gunakan UNIQUE constraint (`reports`, `daily_summaries`) dan flag terkirim, bukan ingatan di memori.
- Tiap panggilan memproses: pengingat WhatsApp, ringkasan otomatis 22:00 lokal, laporan Senin dan tanggal 1 pukul 07:00 lokal.

**Keamanan**
- Cek plan dan batas pemakaian di server, bukan hanya di UI.
- Validasi semua input dengan zod. Tidak memakai `dangerouslySetInnerHTML` untuk konten user.
- Endpoint AI dan WhatsApp wajib rate limit per user.
- Anggap semua kode dan data yang sampai ke browser bisa dilihat dan dibongkar (PRD §7 "Klien tidak dipercaya"). Hanya `NEXT_PUBLIC_*` yang boleh ke klien. Dilarang mengirim prompt, ID model, stack trace, atau field yang tidak dipakai layar ke klien, dan dilarang mengaktifkan source map produksi.
- Setiap endpoint memeriksa kepemilikan data di server; jangan percaya ID, plan, atau skor dari klien.

**UI**
- Setiap layar punya state loading, kosong, dan error.
- Hierarki mengikuti `DESIGN.md` §2: satu fokus, paling banyak satu tombol primary, warna `primary` hanya di tempat yang diizinkan. Jika ragu apakah sesuatu perlu ditonjolkan, jangan.
- Aturan responsif mengikuti `DESIGN.md` §5, termasuk `min-h-dvh`, safe-area, input minimal 16 px, dan mode fokus menulis di HP.

## 7. Kapan boleh memutuskan sendiri, kapan harus berhenti

| Boleh putuskan sendiri (catat di log) | Berhenti dan tanya user |
| --- | --- |
| Nama variabel, file, komponen | Apa pun soal uang: harga, pembayaran, gateway |
| Susunan komponen dan styling detail | Data user baru yang disimpan, retensi, penghapusan |
| Teks UI Indonesia yang netral | Keamanan, privasi, teks krisis, teks hukum |
| Library kecil setara yang sudah dipakai | Fitur di luar PRD, mengganti keputusan terkunci |
| Urutan sub-tugas dalam satu tugas | Dependency besar baru |

**Sudah diputuskan user (2026-10-28):** nama Satu Persen (diganti 2026-12-20, lihat di bawah), keluarga model DeepSeek, usia minimum 18 tahun, batas balasan AI WhatsApp free 1 per hari.

**Diubah user (2026-12-20):** nama produk menjadi **MyProgres**, singkatan **MPG** (menggantikan Satu Persen; "Progresku" hanya draf dan tidak dipakai). Ikon aplikasi **E3 "M yang naik"** di kertas bergaris (DESIGN.md §6). Yang berganti: semua teks yang dilihat user, judul halaman, notifikasi, pesan WhatsApp, nama aplikasi di prompt AI, nama file ekspor data. Yang sengaja **tidak** berganti: nama paket `satupersen`, cookie `satupersen-theme`, kunci penyimpanan browser (`satupersen-entry-draft`, `satupersen-reader-*`), nama cache `satupersen-books-*` (mengubahnya menghapus draf tulisan, tema, dan salinan buku di perangkat user), riwayat migrasi, email kontak proyek di `/privacy` dan `/terms`, dan frasa konsep "Satu persen itu kecil" di landing. Domain tetap keputusan terbuka.

**Diubah atau diputuskan user (2026-11-01):** pernyataan usia 18+ dihapus (risiko UU PDP data anak tetap dicatat di PRD §7); login email + password menggantikan magic link; harga paket premium 1/3/6/12 bulan dan batas token AI bulanan yang lunak ada di `src/config/plans.ts` (PRD §8); tanpa trial; gateway pembayaran ditunda; landing dirombak (DESIGN.md §10, §12).

**Keputusan terbuka. Jangan dikerjakan atau ditebak:** domain, ID model DeepSeek yang persis, gateway pembayaran, teks respons krisis sampai user menyetujuinya, template pengingat WhatsApp. Jika tugas bergantung padanya, tulis di "Terblokir" dan berhenti.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
