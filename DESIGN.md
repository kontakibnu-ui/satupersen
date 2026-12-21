# DESIGN.md — arah dan aturan desain MyProgres

> Versi 5 · 2026-11-17, diperbarui 5.1 · 2026-11-22 (§15), 5.2 · 2026-11-29 (§17 Tujuan). Baca file ini sebelum mengerjakan tugas UI apa pun. Isinya keputusan terkunci.
> Versi 5.1 (2026-11-22): user menyetujui dua belas usulan optimasi dari kanvas https://claude.ai/artifact/8Vka1v8KPBJhPuWqhkJ2gR (privat). **§15 menggantikan butir lama yang bertentangan dengannya.** Catatan user yang berlaku untuk semua layar: tidak ada kalimat kaku yang terdengar seperti hasil mesin, dan tidak ada baris petunjuk cara memakai antarmuka (contoh yang ditolak: "Ctrl + Enter dari mana saja di halaman ini"). Kalau sebuah layar butuh petunjuk seperti itu, perbaiki susunannya.
> Versi 5 "Meja Tulis" dipilih user (2026-11-17) dari tiga arah mockup (A Halaman Buku, B Meja Tulis, C Tinta Pekat), lalu dijabarkan menjadi wireframe 21 layar dan dikoreksi user. Palet satu tinta, huruf, dan aturan versi 4 tetap; yang baru adalah karakter dari benda dan coretan tangan: lembaran binder, catatan tempel, cap tinta, coretan pulpen, dan navigasi tab pembatas. **§14 menggantikan butir lama yang bertentangan dengannya**, dan memuat panduan untuk fitur atau menu baru (§14.6).
> Versi 4 "Buku tulis" dipilih user (2026-11-08) setelah audit UI dan perbandingan mockup (arah E2 di kanvas desain): user menilai versi 3 terasa generik, "terlalu warna warni", dan tidak suka angka tanggal besar Fraunces; yang dipertahankan atas permintaannya adalah menulis seperti di kertas bergaris dan ikon perasaan serta energi. Yang berubah: **satu tinta biru pulpen** untuk semua highlight (emas, sage, plum, dan lima warna mood dihapus; nama token lama tetap ada tetapi menunjuk ke tinta), kertas putih-gading dengan garis biru muda, huruf **Plus Jakarta Sans** (antarmuka dan judul) dan **Lora** (yang tertulis di kertas), kop "Hari / Tanggal" ala buku tulis sekolah menggantikan halaman kalender, mood dan energi tanpa kotak, kebiasaan bergaris tanpa chip api, dan hasil analisa satu lembar (angka selisih besar, strip 7 hari, analisa di garis buku). Keputusan user 2026-11-01 tetap: skor 0 sampai 100 tidak pernah tampil. Bagian di bawah yang menyebut emas, Fraunces, halaman kalender, atau warna per mood sudah diganti oleh catatan versi 4 di §3, §4, dan §6; layar selain Hari Ini menerima token dan huruf baru tetapi tata letaknya belum dirombak.
> Versi 3.1 dibuat atas permintaan user (2026-10-31: pengalaman menulis harus lebih nyaman dan fokus; kata "rangkum" diganti "analisa"; layar lain lebih sesuai fungsinya). Palet, font, dan arah visual versi 3 tetap. Panduan yang dipakai: skill `ui-ux-pro-max` (kategori produk "Diary & Journal App": kertas hangat, tinta redup, aksen per mood; aturan UX label terlihat, fokus tidak tertutup, panjang baris 65 sampai 75 karakter, AI diberi label jelas) dan referensi aplikasi menulis (mode fokus iA Writer, pertanyaan pemantik Apple Journal dan Stoic). Yang berubah: lembaran tulisan pindah ke atas, pemantik yang bisa diganti, bar menulis di HP, label "Analisa hari ini" pada hasil, Kebiasaan satu lembaran, Uang satu lembaran buku kas, dan Riwayat langsung melompat ke tulisan.
> Versi 3 dibuat atas permintaan user (2026-10-29: versi 2 "terlalu generik, tone warna terlalu kaku, typography terlalu biasa"; brand "minimalist namun aesthetic, ada kesan vintage, jangan terpaku"; profil di pojok kanan atas; mode siang dan malam yang bisa dinyalakan dan dimatikan, bawaannya siang). Panduan desain yang dipakai: skill resmi Anthropic `frontend-design` (hindari kombinasi bawaan seperti krem plus aksen terakota, kartu SaaS seragam, label kapital, dan animasi masuk di setiap bagian). Prinsip versi 1 dan 2 yang tetap: hari buruk tidak pernah merah, satu tombol primary per layar, aksesibilitas AA.
> Bila tugas UI bertentangan dengan file ini, ikuti file ini dan laporkan. Angka dan teks di wireframe hanya ilustrasi, bukan isi produk.

## 1. Arah desain

**Buku harian lama yang dicetak dua tinta.** Minimalis, tenang, dan sedikit vintage: kertas bertekstur halus, tinta biru-hitam seperti pulpen, dan satu tinta emas untuk hal yang patut diingat. Malam hari berganti menjadi langit indigo dengan teks krem seperti cahaya bulan dan emas yang sama. Bukan dashboard bank dan bukan game. User menulis hal yang rapuh, jadi tampilan tetap lembut dan tidak menghakimi.

Prinsip:

1. **Satu hal utama per layar.** Sisanya tenang (§2).
2. **Lembaran di atas kertas.** Bagian layar adalah lembaran kertas yang lebih terang, digambar dengan garis rambut tanpa bayangan. Lembaran tidak pernah di dalam lembaran.
3. **Satu elemen yang diingat.** Halaman kalender di atas Hari Ini (angka tanggal besar dalam Fraunces tipis) dan skor bergaya stempel. Selebihnya sengaja polos.
4. **Hari buruk tidak boleh terlihat seperti kegagalan.** Tidak ada merah untuk skor, delta, mood, atau status.
5. **Input secepat mungkin.** Selesai dalam 1 sampai 2 menit di HP, satu tangan: mood dan energi satu ketukan, tombol tambah langsung di bawah angka utama.
6. **Ramah dan manusiawi.** Sapaan sesuai waktu ("Selamat pagi"), pertanyaan yang memancing ("Gimana perasaanmu?"), dan ikon garis tipis yang membantu membaca.

Ciri visual: kertas `#EEEAE0` dengan butiran halus dan satu cahaya lembut di atas; lembaran `surface` bergaris rambut, radius 20 px; tinta biru-hitam sebagai `primary`; emas (`accent`) untuk streak, skor, dan penanda aktif; sage dan plum sebagai dua tinta pendamping yang tenang; judul, angka, dan tulisan diary dalam Fraunces; editor bergaris seperti buku tulis.

## 2. Hierarki dan penekanan

Aturan paling penting di file ini. Penekanan itu terbatas; kalau semua ditonjolkan, tidak ada yang menonjol.

**Anggaran per layar**
- Tepat **satu fokus**: elemen yang dilihat pertama. Selain judul layar dan halaman kalender di atas Hari Ini, hanya fokus yang boleh berukuran 34 px ke atas.
- Paling banyak **satu tombol primary** (latar `primary` penuh). Aksi lain berupa tombol sekunder atau tautan.
- Warna `primary` hanya untuk: fokus (bila fokusnya angka atau grafik), angka tanggal di Hari Ini, logo dan lingkaran profil, tombol primary, dan **penanda state kecil** (opsi terpilih, checkbox tercentang, tab aktif). Tidak untuk judul, ikon dekoratif, latar lembaran, atau teks biasa.
- Penekanan lewat ukuran dan huruf Fraunces, bukan tebal (§4). Isi teks 400.
- Sisanya netral: `text`, `text-muted`, `border`.
- Kalau ragu apakah sesuatu perlu ditonjolkan: **jangan**.

| Layar | Fokus (satu) | Tombol primary | Sengaja dibuat tenang |
| --- | --- | --- | --- |
| Hari Ini, menulis | Lembaran tulisan, langsung di bawah judul (lewat ukuran, posisi, dan ruang, bukan warna) | Analisa hari ini | Tanggal, pemantik, mood dan energi, daftar kebiasaan, status simpan |
| Hari Ini, hasil | Angka skor | Tidak ada | Delta, alasan, blok "Tujuanmu hari ini" dengan tombol soft "Tandai" (§17.4), daftar, "Untuk besok", tautan ubah tulisan |
| Tujuan & Kebiasaan (`/habits`) | Daftar centang hari ini | "Tambah kebiasaan" hanya saat daftar kosong; selain itu tautan | Baris tujuan (§17.1), streak, identitas |
| Halaman tujuan | Angka persen | Tidak ada ("Ubah tujuan" tombol sekunder) | Alasan, langkah, kebiasaan pendukung, jejak, arsip |
| Tujuan baru, ubah tujuan | Form | Simpan tujuan | "Bantu susun langkahnya" (soft), tambah langkah |
| Uang | Sisa uang bulan ini (total pengeluaran sampai ada pemasukan) | Tambah pengeluaran | Tambah pemasukan (tombol sekunder), "Dari screenshot atau struk" (tautan), perbandingan dan grafik masuk lawan keluar, daftar transaksi, kategori, sisa budget |
| Progres (tab Grafik) | Angka rata-rata periode dan garis grafik | Tidak ada | Tab bagian, batang dimensi, "sejak mulai" |
| Progres (tab Riwayat, Laporan) | Kalender dan lembaran baca; laporan terbaru | Tidak ada | Tab bagian |
| Belajar | Deret catatan "Review hari ini" bila ada (§20); selain itu daftar materi | "Review {judul}" untuk catatan terpilih; "Tambah materi" hanya saat belum ada materi; selain itu tautan | Titik langkah tiap materi, batas paket, Ruang baca dengan kartu "Lanjut baca" dan tautan "Unggah buku" |
| Materi, menjelaskan | Lembaran "Jelaskan dengan kata sendiri" | Periksa penjelasan | Bahan (tertutup), sisa pemeriksaan AI, ubah bahan, hapus |
| Materi, review | Daftar pertanyaan jatuh tempo | Lihat jawaban, lalu Simpan review (bergantian, satu per saat) | Umpan balik penjelasan, bahan, hapus |
| Materi, menunggu review | Umpan balik penjelasan | Tidak ada ("Jelaskan ulang" berupa tombol sekunder) | Daftar pertanyaan dan tanggal review, bahan, hapus |
| Pembaca (Ruang baca) | Halaman buku | "Jadikan materi", hanya saat ada teks yang diblok | Bar atas, panel Aa, posisi baca, hapus buku |
| Akun (menu) | Tidak ada (kartu profil di atas sebagai jangkar, bukan fokus) | Tidak ada | Semuanya; grup menu dalam kartu polos; "Keluar" tombol sekunder penuh berikon; "Hapus akun" berupa tautan kecil paling bawah |
| Notifikasi | Garis hari (§22); sebelum nyala: kartu "Biar nggak kelewat" | "Nyalakan notifikasi", hanya sebelum nyala | Sakelar, "Matikan di perangkat ini" berupa tautan |
| Afiliasi | Catatan tempel berisi tautan (§23) | "Salin tautan"; "Jadi afiliator" sebelum ikut | Komisi, "Ajukan pencairan" tombol sekunder, komisi terbaru |
| Profil | Form nama dan zona waktu | Tidak ada ("Simpan" tombol sekunder) | Email dan cara masuk |
| Mode krisis | Teks respons | Tombol telepon layanan | "Lanjut menulis" sebagai tautan |
| Landing | Judul hero | Mulai gratis (boleh diulang sekali di akhir halaman) | Semua bagian lain |

## 3. Token warna

Definisikan sebagai CSS variables di `globals.css` (siang dan malam, lewat `light-dark()`). **Dilarang menulis hex di komponen**, pakai token. Pengecualian yang dicatat: meta `theme-color` dan manifest PWA, yang hanya menerima warna harfiah (`THEME_COLOR` di `src/lib/theme.ts`), serta gambar bagikan Open Graph (`SHARE_IMAGE_COLOR` di file yang sama, 2026-11-22).

**Mode siang dan malam.** Siang adalah bawaan untuk semua orang, **apa pun pilihan sistem**. Malam dipilih lewat sakelar di header (tidak lagi diulang di Akun, keputusan user 2026-11-19), disimpan di satu cookie `satupersen-theme` yang hanya berisi `light` atau `dark`, lalu server memasang kelas `dark` di `<html>` sejak byte pertama. Tidak ada kolom database untuk ini, karena ini preferensi tampilan, bukan data user.

**Versi 4: satu tinta.** Semua highlight memakai `primary` (tinta biru pulpen) atau `primary-soft`. Nama token lama `accent`, `plum`, `sage`, dan `mood-1..5` (beserta `-soft` dan `on-mood`) tetap ada di `globals.css` supaya layar lama tetap jalan, tetapi nilainya menunjuk ke `primary`, `primary-soft`, dan `primary-foreground`. Komponen baru memakai nama `primary` langsung.

| Token | Siang | Malam | Dipakai untuk |
| --- | --- | --- | --- |
| background | #F6F4EE | #14161B | Kertas halaman (dengan butiran `--grain` dan satu cahaya di atas) |
| surface | #FFFDF8 | #1C1F26 | Lembaran tulisan, sheet, dialog |
| surface-muted | #ECE9E1 | #262A33 | Track batang, skeleton, kontrol segmen, layar krisis |
| border | #E4E0D6 | #2F343E | Garis rambut lembaran dan pemisah baris (dekoratif saja) |
| rule | #D6DEEB | #2E3850 | Garis buku tulis (biru muda) di editor dan analisa, batang hari lain di strip minggu |
| rule-strong | #C5D0E3 | #3B4767 | Versi 5 (§14.5): garis margin lembaran binder, garis ganda kop dan kepala bagian, batang "Keluar", titik penanda tidak aktif. Dekoratif saja |
| control | #8A8577 | #7F8796 | Tepi checkbox, radio, input, tombol sekunder |
| text | #1F2330 | #E8E6E1 | Teks utama |
| text-muted | #5E6372 | #A3A8B5 | Teks pendukung, ikon tidak aktif |
| primary | #22355E | #A9BDE6 | Tinta: tombol primary, tulisan di kertas, pilihan terpilih, batang hari ini, logo. Lihat anggaran di §2 |
| primary-foreground | #FFFFFF | #14161B | Teks dan ikon di atas `primary` |
| primary-soft | #E9EDF5 | #263048 | Latar lembut: "Untuk besok", seleksi teks, chip |
| danger | #A3392B | #F0907F | **Hanya** hapus akun dan hapus data |

**Kontras yang sudah dihitung (WCAG 2.x, 2026-11-08, dengan skrip), siang / malam:** text di background 14,2 / 14,5 · text-muted di background 5,4 / 7,6, di surface 5,9 / 6,9, di surface-muted 4,9 / 6,0 · primary di surface 11,9 / 8,7, di background 11,0 / 9,6, di primary-soft 10,3 / 6,9 · text di primary-soft 13,3 / 10,5 · primary-foreground di primary 12,1 / 9,6 · control di background 3,3 / 5,0, di surface 3,6 / 4,6. Semua memenuhi AA. Token `border` dan `rule` sengaja rendah, jadi **dilarang** dipakai sebagai satu-satunya penanda batas kontrol interaktif; pakai `control`.

**Bayangan:** kertas tidak melayang. `shadow-card` hanya untuk kenop sakelar mode; `shadow-float` hanya untuk sheet, tooltip grafik, dan tombol "Selesai" yang menempel di mode fokus menulis. Lembaran dan tombol tanpa bayangan.

**Radius:** 16 px untuk input dan tile, 20 px untuk lembaran, 28 px untuk sheet, bulat penuh untuk tombol, chip, avatar, ikon, dan kontrol segmen.

## 4. Tipografi

- **Versi 4:** antarmuka, judul, dan angka besar: **Plus Jakarta Sans** (dirancang desainer Indonesia). Yang "tertulis di kertas" (tulisan diary, pemantik, isian kop Hari/Tanggal, teks analisa, "Untuk besok"): **Lora**. Keduanya lewat `next/font/google`, `display: swap`. Fraunces dan Instrument Sans sudah tidak dipakai. Pengecualian: **Newsreader** khusus untuk wordmark logo (§6, keputusan user 2026-11-10). Dilarang menambah font lain.
- Skala (px): 12 (label navigasi, kata di bawah ikon mood, label strip minggu), 14 (pendukung), 16 (isi, judul bagian), 18 (editor diary dan teks analisa, Lora, tinggi baris 34), 28 (judul layar, Plus Jakarta Sans 700), 44 (angka selisih di hasil analisa, Plus Jakarta Sans 700). Angka fokus di Progres dan Uang masih memakai token `text-focus` 48 px sampai layar itu dirombak. Tidak ada lagi angka tanggal 84 px.
- Berat: Plus Jakarta Sans 400 untuk isi, 600 untuk tombol dan label aktif, 700 untuk judul layar, judul bagian, dan angka besar. Lora 400; miring hanya untuk pemantik, isian kop Hari/Tanggal, dan "Untuk besok".
- Line-height 1,5 untuk UI, 1,2 untuk judul, 34 px untuk editor dan teks analisa (sama dengan jarak garis buku). Panjang baris teks bacaan maksimal sekitar 70 karakter.
- Angka uang dan angka di daftar memakai `tabular-nums`. Format rupiah: `Rp 25.000` (locale id-ID). Tanggal: "Selasa, 28 Oktober" (id-ID).
- **Semua input minimal 16 px**, agar Safari iOS tidak memperbesar layar saat input difokus.

## 5. Layout dan responsif

**Breakpoint** (default Tailwind)

Di semua ukuran ada **header**: logo di kiri; sakelar mode siang/malam dan **lingkaran profil (inisial nama) di pojok kanan atas**, yang membuka Akun. Header ditutup garis rambut.

| Lebar | Navigasi halaman | Konten |
| --- | --- | --- |
| Di bawah 1024 px (HP dan tablet) | Bar datar di bawah, 5 item ikon dan label, garis rambut di atasnya | Satu kolom, padding samping 16 px (24 px dari 768 px) |
| 1024 px ke atas (laptop) | Lima kata di tengah header | Satu kolom di tengah |

Lebar maksimum konten: 640 px untuk Hari Ini, Kebiasaan, Belajar, Uang, dan Akun; 960 px untuk ketiga tab Progres (Grafik, Riwayat, Laporan), supaya judul dan tab tidak bergeser saat berpindah tab. Di dalam tab Riwayat dan Laporan isinya tetap selebar 640 px, rata kiri. Header melebar sampai 1120 px. Konten rata kiri.

**Navigasi dan rute** (diubah 2026-11-15: Riwayat dan Laporan masuk ke tab Progres, slotnya untuk Belajar)

| Label | Rute | Isi |
| --- | --- | --- |
| Hari Ini | `/today` | Menulis, mood, energi, centang kebiasaan, hasil analisa |
| Kebiasaan | `/habits`, `/habits/goals/…` | Tujuan dan kebiasaan. Judul layar "Tujuan & Kebiasaan"; label menu tetap "Kebiasaan" (keputusan user 2026-11-29, §17) |
| Belajar | `/learn` | Materi, "Jelaskan dengan kata sendiri", review berjarak (PRD LEARN) |
| Uang | `/expenses` | Pengeluaran dan budget |
| Progres | `/dashboard`, `/history`, `/reports` | Tiga tab: Grafik, Riwayat (kalender dan tulisan lampau), Laporan |
| (lingkaran profil) | `/settings` | Menu Akun: kartu profil, paket, zona waktu, WhatsApp, export, kebijakan privasi, syarat layanan, keluar, hapus akun |
| (dari Akun) | `/settings/profile` | Profil: nama dan zona waktu |
| (dari Belajar) | `/read/[id]` | Pembaca Ruang baca (PRD READ), layar penuh tanpa header dan navigasi; dibuka sebagai dokumen baru, bukan navigasi di sisi klien, supaya CSP-nya sendiri berlaku |

Item Progres aktif di ketiga rutenya. Item Belajar mendapat **titik penanda** 8 px `primary` di pojok ikon (bar bawah) atau di samping kata (header) saat ada pertanyaan yang jatuh tempo hari ini, dengan teks tersembunyi ", ada review hari ini" untuk pembaca layar (LEARN-9). Titik ini penanda state kecil (§2), bukan angka dan bukan lencana.

Item aktif: teks `text` tebal **dan** `aria-current`, plus garis emas pendek (di atas ikon pada bar bawah, garis bawah pada header). Yang lain `text-muted`. Lingkaran profil aktif mendapat cincin emas.

**Aturan khusus HP**
- Pakai `min-h-dvh`, bukan `100vh`. Pasang `viewport-fit=cover` dan padding `env(safe-area-inset-*)` pada navigasi bawah dan tombol yang menempel.
- **Mode fokus menulis:** saat editor difokus di bawah 1024 px, navigasi bawah disembunyikan supaya keyboard tidak menutupi tulisan, dan **bar menulis** menempel di atas menutupi header: status simpan di kiri (14 px `text-muted`, "Tersimpan otomatis" sebelum ada perubahan) dan tautan "Selesai" di kanan untuk keluar dari editor. Bar berlatar `background` dengan garis rambut di bawah, tanpa bayangan dan tanpa blur. `scroll-padding-top` menjaga baris yang sedang ditulis tidak tertutup bar. Status di bar hanya untuk mata (`aria-hidden`); screen reader membaca status di bawah lembaran.
- Editor tumbuh mengikuti isi (auto-grow); yang di-scroll halaman, bukan textarea.
- Target sentuh minimal 44 × 44 px dengan jarak minimal 8 px antar target.
- Tidak ada interaksi yang hanya lewat hover. Hover hanya pemanis.
- Tidak boleh ada scroll horizontal di lebar 360 px.
- Orientasi landscape memakai layout HP yang sama dan tetap harus bisa dipakai.

**PWA:** manifest (nama "MyProgres", ikon "M yang naik" (§6) 192 dan 512 px plus maskable, `display: standalone`, `theme_color` warna kertas siang) agar bisa dipasang di layar utama HP. Meta `theme-color` halaman mengikuti mode yang sedang aktif. Tanpa mode offline di MVP.

## 6. Komponen

**Versi 4 (2026-11-08) untuk Hari Ini.** Butir-butir ini menggantikan butir lama dengan nama yang sama di bawah; butir lain tetap berlaku.

- **Kepala Hari Ini.** Tanpa halaman kalender dan tanpa angka tanggal besar. Judul layar "Gimana harimu, {nama}?" (Plus Jakarta Sans 28/700), di bawahnya satu baris 14 px `text-muted`: sapaan sesuai waktu dan, bila ada, "Sudah N hari kamu menulis beruntun." Tanpa chip api.
- **Kop Hari / Tanggal.** Di bagian atas lembaran tulisan, meniru kop buku tulis sekolah: label "Hari" dan "Tanggal" 14 px `text-muted`, isiannya Lora miring 18 px `primary` di atas garis titik-titik, ditutup garis `rule` 1,5 px. Ini satu-satunya tempat tanggal tampil di Hari Ini.
- **Lembaran tulisan.** Lembaran `surface` radius 20 dengan garis rambut, berisi kop, pemantik (Lora miring, tombol Shuffle 44 px), lalu editor: Lora 18 px berwarna `primary` di atas garis buku `rule` setiap 34 px, minimal 6 baris (8 dari 768 px). Status simpan di bawahnya. Fokus mengubah garis lembaran menjadi `primary`.
- **Mood dan energi.** Langsung di atas halaman, tanpa lembaran dan tanpa kotak per pilihan. Pertanyaan Plus Jakarta Sans 16/700 dengan kata terpilih di kanan (`primary`). Lima ikon garis lucide 24 px dengan kata 12 px di bawahnya; yang terpilih berada dalam lingkaran `primary` 40 px dengan ikon `primary-foreground` dan katanya tebal. Satu warna untuk semua tingkat.
- **Baris kebiasaan.** Judul bagian "Kebiasaan" 16/700 dengan "2 dari 3" di kanan, garis `border` di bawahnya. Baris 56 px dipisah garis rambut seperti buku, tanpa latar tercentang. Lingkaran centang 28 px: tepi `control`, tercentang berisi `primary`. Streak berupa teks 14 px `text-muted` ("5 hari"), tanpa chip dan tanpa api. Dipakai juga di halaman Kebiasaan.
- **Hasil analisa.** Satu lembaran, bukan tumpukan kartu: label "Analisa hari ini" dengan ikon Stamp; angka selisih dibanding hari berskor terakhir dalam Plus Jakarta Sans 44/700 `primary` ("+24%") berdampingan dengan kalimatnya ("Kamu 24% lebih baik dibanding kemarin"); **strip minggu** tujuh batang (enam hari sebelumnya `rule`, hari ini `primary`, hari tanpa analisa berupa garis tipis), tinggi mengikuti skor tetapi tanpa angka; alasan skor 16 px (SCORE-3); teks analisa, "Yang sudah bagus", dan "Ruang untuk tumbuh" ditulis di garis buku (Lora 18, `primary`, judul daftar Plus Jakarta Sans 14/700); "Untuk besok" di kotak `primary-soft` radius 16. Analisa pertama: ikon tunas dan kalimat "Ini analisa pertamamu…". Skor 0 sampai 100 tidak pernah tampil (keputusan user 2026-11-01). Stempel cincin tidak lagi dipakai di Hari Ini; landing masih memakainya sebagai contoh.
- **Tulisan yang dilipat.** Setelah dianalisa: judul "Tulisanmu" 16/700 dan tautan "Ubah tulisan" di kanan, lalu empat baris tulisan dalam Lora `primary`, tanpa lembaran.
- **Logo.** Wordmark saja, tanpa lingkaran "1%" (keputusan user 2026-11-10; nama diganti 2026-12-20): "MyProgres." dengan titik penutup, dalam **Newsreader** (token `font-wordmark`, satu-satunya pemakaian font ini) 22/500 di header, tracking -0,02em, warna `text`, titik ikut warna teks. Versi besar di atas footer landing memakai wordmark yang sama, 400, tanpa stempel. Tanpa ikon, gradasi, atau warna tambahan.
- **Ikon aplikasi (keputusan user 2026-12-20): E3 "M yang naik".** Menggantikan Catatan 1% (2026-12-19). Ubin krem `#F3EEE0` dengan garis buku `rule-strong` `#C5D0E3` (lima garis, jarak 70 px di kanvas 512) dan margin ganda di kiri (§14.3); di atasnya huruf **M** satu goresan tinta `#22355E` (ujung bulat, tebal 50, miring -7° seperti Lora miring), puncak kanan satu langkah lebih tinggi dari kiri, ditutup titik tinta bulat seperti titik penutup nama. Singkatan **MPG** tidak masuk ke ikon; ia dipakai sebagai nama panggilan (mis. nama toko aplikasi, layar pembuka, tagline). Dipakai hanya di tempat nama tidak muat: layar utama HP, tab browser, notifikasi, foto profil WhatsApp. **Header, footer, dan halaman lain tetap wordmark saja**, jadi ikon tidak dipasang di samping nama. Di 16 px garis buku hilang dan M dengan titiknya yang terbaca. Satu-satunya warna di luar token §3 adalah krem ubin dan biru muda `rule-strong`, keduanya sudah dipakai ikon sebelumnya. Sumber vektor dan wordmark: `design/logo/myprogres-e3/` (`ikon.svg` sudut membulat untuk 192 dan 512, `ikon-lurus.svg` untuk Apple 180, `ikon-maskable.svg` dengan isi dikecilkan 0,78 supaya M dan titik masuk lingkaran aman 80%); PNG di `public/icons/` dibuat dari sana. Riwayat putaran A sampai G ada di `design/logo/myprogres-mpg/`.

- **Lembaran (kartu).** `surface`, radius 20, garis rambut `border`, **tanpa bayangan**, padding 20 (24 dari 768 px). Kepala lembaran: ikon garis 18 px berwarna tinta plus judul 20 px Fraunces 500, item opsional di kanan.
- **Tombol.** Semua berbentuk pill dan minimal 48 px, **tanpa bayangan**. Primary: latar `primary`, teks `primary-foreground`. Sekunder: transparan dengan tepi `control`. Soft: `primary-soft` dengan teks `primary`, untuk aksi kedua yang tenang. Tautan: teks, garis bawah saat hover dan fokus. Ikon di dalam tombol boleh bila membantu (Plus, Stamp, Phone). Tanpa panah "→" di ujung teks tombol.
- **Header layar.** Judul 34 px Fraunces 400, satu kalimat penjelas opsional, satu baris kecil di atasnya bila perlu (tanggal). Tanpa label kapital.
- **Halaman kalender Hari Ini.** Pengganti header layar di Hari Ini: angka tanggal 84 px Fraunces 300 `primary`, nama hari miring 24 px, bulan dan tahun 14 px `text-muted`, chip streak di kanan, ditutup garis rambut. Di bawahnya sapaan ("Selamat sore, Ibnu.") lalu judul "Gimana harimu?". Ini satu-satunya animasi masuk di aplikasi.
- **Sakelar mode siang/malam.** Tombol `role="switch"` berlabel "Mode malam", area sentuh 44 px. Jalur 60 × 32 px `surface-muted` dengan matahari di kiri dan bulan di kanan; kenop 24 px `surface` dengan ikon emas bergeser ke pilihan aktif. Ada di header aplikasi, header landing, login, onboarding, dan halaman hukum. Tidak diulang di Akun (keputusan user 2026-11-19).
- **Lingkaran profil.** 36 px, latar `primary`, inisial nama (atau email) dalam Fraunces, di pojok kanan atas header. Nama aksesnya "Akun".
- **Judul hasil.** Di atas stempel, tengah: ikon Stamp emas 15 px dan "Analisa hari ini" 14 px `text-muted`, supaya jelas bahwa isinya dibuat AI.
- **Skor (stempel).** Diameter 160 px (HP) atau 184 px (desktop). Cincin luar 1 px emas, busur skor 7 px `accent` di atas track `surface-muted` **berapa pun skornya**, cincin dalam bertitik `control`. Di tengah: perubahan dibanding hari berskor terakhir, Fraunces 300 ("+2%" 48 px; empat karakter atau lebih 36 px), dengan "dari kemarin" miring di bawahnya. **Angka skor 0 sampai 100 tidak pernah tampil di stempel** (keputusan user 2026-11-01); busurnya saja yang mengikuti skor. Analisa pertama: ikon tunas dan "analisa pertama". Stempel kecil (di bawah 150 px) tanpa keterangan "dari ...". Stempel bersifat dekoratif (`aria-hidden`); kalimat di bawahnya yang dibaca pembaca layar. Animasi isi sekali, 600 ms.
- **Delta.** Chip 14 px di bawah stempel: naik berlatar `sage-soft` dengan panah `sage`, turun atau sama berlatar `surface-muted` dengan teks `text-muted`. Selalu berupa kalimat: "Kamu 2% lebih baik dibanding kemarin", "Turun 3% dibanding hari Kamis", "Stabil, sama seperti kemarin". Analisa pertama: "Ini analisa pertamamu. Mulai besok kamu bisa lihat perbandingannya."
- **Alasan skor.** Teks 16 px tepat di bawah delta, selalu terlihat (SCORE-3). Teks analisa di bawahnya dalam Fraunces 18 px.
- **Kelebihan dan ruang tumbuh.** Dua lembaran berdampingan dari 768 px: "Yang sudah bagus" dengan ikon jempol (`sage`), "Ruang untuk tumbuh" dengan ikon tunas (`plum`). Item 16 px dengan titik berwarna sama.
- **Blok "Untuk besok".** Latar `accent-soft` seperti stabilo, radius 20, ikon lampu dalam lingkaran `surface`, label Fraunces miring 18 px, kalimat 16 px.
- **Mood dan energi.** Satu lembaran, dua pertanyaan dalam Fraunces 18 px ("Gimana perasaanmu?", "Seberapa berenergi kamu?"), masing-masing lima tile 64 px dalam grid 5 kolom. Tile berisi ikon garis dan kata: Mood Berat (Frown), Kurang (Annoyed), Biasa (Meh), Baik (Smile), Senang (Laugh); Energi Habis (BatteryWarning), Lelah (BatteryLow), Cukup (BatteryMedium), Segar (BatteryFull), Penuh (Zap). Belum dipilih: garis rambut `border`, ikon `mood-n`. Terpilih: isi `mood-n`, ikon dan kata `on-mood`. Kata terpilih juga tampil di ujung baris pertanyaan. **Tanpa emoji dan tanpa wajah bergambar**; ikon garis lucide boleh.
- **Lembaran tulisan (editor diary).** Lembaran pertama di bawah "Gimana harimu?", tanpa judul lembaran (judul layar sudah bertanya). Di atasnya **pemantik**: satu pertanyaan Fraunces 18 px miring `text-muted` yang berganti tiap hari, dengan tombol ikon Shuffle 44 px berlabel "Pertanyaan lain" di kanan. Pemantik hanya petunjuk: tidak pernah masuk ke tulisan dan tidak ikut dianalisa. Editor tanpa kotak input sendiri, dengan garis buku tulis tipis (`paper-lines`, satu garis per baris), Fraunces 18 px berat 350, minimal 6 baris (8 dari 768 px), placeholder "Tulis bebas. Satu kalimat juga cukup untuk mulai." Fokus ditandai garis lembaran berubah menjadi `primary`. Di bawah editor: status simpan 14 px `text-muted` dengan centang saat "Tersimpan". Penghitung karakter hanya muncul setelah 4.000 karakter. Panjang baris di laptop sekitar 65 sampai 70 karakter (kolom 640 px).
- **Baris kebiasaan.** Lingkaran centang 28 px bertepi `control` di dalam baris 56 px; tercentang berisi `primary` dengan centang `primary-foreground`, dan barisnya berlatar `primary-soft` lembut. Nama 16 px 500, identitas 14 px `text-muted` di bawahnya, streak berupa chip `accent-soft` dengan ikon api kecil ("5 hari"). Tanpa coret.
- **Kemajuan kebiasaan.** Bukan lembaran sendiri: satu baris di bawah judul lembaran "Centang hari ini", berisi batang kemajuan polos `sage` 8 px dan teks 14 px "1/3 selesai" (atau "Semua beres hari ini"). Daftar centang tetap yang pertama terlihat.
- **Grafik garis.** Recharts, garis 2,5 px `primary` di atas area yang memudar dari `primary` 28% ke transparan, grid horizontal putus-putus `border`, titik hanya pada hari terakhir dan hari yang disentuh. Tooltip `surface`, radius 16, `shadow-float`.
- **Batang dimensi.** Track `surface-muted`, isi satu warna per bagian (kebiasaan `primary`, produktivitas `sage`, mood `plum`, keuangan `accent`), angka 14 px di kanan. Warna membedakan bagian, tidak menilai baik atau buruk.
- **Lembaran total Uang.** Lembaran biasa seperti buku kas: bulan dengan panah, "Sisa uang bulan ini" (masuk dikurangi keluar; "Total pengeluaran bulan ini" selama belum ada pemasukan) dengan angka 48 px Fraunces 300 `primary`, lalu "Masuk" dan "Keluar" 14 px di bawahnya, sisa budget dengan batang emas, dan tombol sekunder kecil "Atur budget". Tombol primary "Tambah pengeluaran" tepat di bawahnya.
- **Perkembangan uang.** Satu lembaran di bawah tombol tambah, tampil bila ada catatan dalam 6 bulan: dua kalimat perbandingan dengan bulan lalu (pengeluaran, sisa uang) berpanah naik atau turun dalam `text-muted`, tanpa merah atau hijau, lalu grafik batang Recharts: Masuk `primary`, Keluar `accent`, grid putus-putus `border`, tooltip seperti grafik garis. Legenda berupa teks; tabel tersembunyi menyajikan angka yang sama.
- **Daftar pengeluaran (buku kas).** Satu lembaran untuk seluruh bulan. Tiap hari satu bagian (judul hari 16 px 600 dan total hari di kanan), dipisah garis rambut, bukan lembaran per hari.
- **Input nominal.** Prefix "Rp", `inputmode="numeric"`, pemisah ribuan otomatis saat mengetik, `tabular-nums`.
- **Chip kategori.** Pilih satu, dengan ikon: Makan (Utensils), Transport (Bus), Kuliah atau kerja (GraduationCap), Hiburan (Clapperboard), Tagihan (Receipt), Lainnya (Ellipsis). Belum dipilih: tepi `control`. Terpilih: latar `primary-soft`, tepi dan teks `primary`. Di daftar, tiap pengeluaran memakai ikon yang sama dalam lingkaran lembut.
- **Kontrol segmen.** Wadah pill `surface-muted`; pilihan aktif menjadi pill `surface` dengan teks `primary` (periode Progres).
- **Bottom sheet (HP) dan dialog (768 px ke atas)** untuk form singkat. Radius 28, pegangan kecil di atas pada HP, judul 20 px Fraunces, satu tombol primary di bawah, latar belakang meredup dan kabur.
- **Navigasi.** Lihat §5: header di semua ukuran; di bawah 1024 px bar datar `background` 95% dengan garis rambut di atas; dari 1024 px lima kata di header.
- **Kalender riwayat.** Di dalam lembaran. Grid 7 kolom, sel 44 px bulat. Hari dengan entri: latar `primary-soft` dan titik `primary`. Hari ini: cincin 2 px `primary`. Hari terpilih: isi `primary`. Memilih tanggal langsung melompat ke lembaran baca di bawah kalender (`#entri`), yang berjudul tanggal dalam Fraunces 20 px; tulisan memakai huruf editor dengan panjang baris maksimal 65 karakter.
- **Batas premium.** Muncul hanya saat user mencoba fitur premium: teks singkat di tempat itu (boleh dalam lembaran dengan ikon gembok). Tanpa pop-up otomatis, banner permanen, atau hitung mundur.
- **Notifikasi.** Hindari toast. Tampilkan status di tempat aksi terjadi.

**Belajar dan tab Progres (2026-11-15).** Mengikuti versi 4: Plus Jakarta Sans untuk antarmuka, Lora berwarna `primary` di atas garis buku untuk apa pun yang ditulis user (penjelasan, jawaban) dan isi bahan.

- **Tab Progres.** Di bawah judul "Progres" pada ketiga rute: tiga tautan Grafik, Riwayat, Laporan dalam satu baris dengan garis rambut `border` di bawahnya. Tab aktif teks `text` 600 dengan garis bawah 2 px `primary` dan `aria-current="page"`; lainnya `text-muted`. Tinggi 44 px. Bentuknya sengaja beda dari kontrol segmen periode supaya dua pilihan itu tidak tertukar. Kartu "Laporan" dan "Riwayat" di bawah grafik dihapus karena digantikan tab.
- **Kepala Belajar.** Judul "Belajar", kalimat "Biar materi nempel, bukan cuma lewat."
- **Review hari ini.** Lembaran di atas daftar, hanya bila ada pertanyaan jatuh tempo. Tiap baris 56 px: judul materi 16/600 dan "3 pertanyaan menunggu" 14 `text-muted`, chevron di kanan, seluruh baris tautan ke materi.
- **Daftar materi.** Satu lembaran "Materimu", baris dipisah garis rambut. Status satu baris 14 `text-muted`: "Belum diperiksa", "Review berikutnya Kamis, 19 November", atau "Selesai, semua pertanyaan sudah nempel". Tanpa progress bar, lencana, atau persentase.
- **Keadaan kosong Belajar.** Lembaran berisi tiga langkah bernomor (tempel bahan, jelaskan dengan kata sendiri, jawab review dengan jarak 1, 3, 7, 14, lalu 30 hari) dan tombol primary "Tambah materi".
- **Batas materi free.** Teks 14 di tempat tautan "Tambah materi": "Paket gratis memuat 1 materi. Materi tanpa batas ada di Premium." dengan tautan "Lihat paket" ke `/settings/plan` (§6 Batas premium).
- **Form materi.** Label terlihat "Judul" dan "Bahan" (input 16 px). Bahan berupa textarea Lora bergaris yang tumbuh mengikuti isi, minimal 8 baris; penghitung "1.234 / 5.000" 14 `text-muted` selalu tampil. Satu tombol primary "Simpan materi".
- **Lembaran menjelaskan.** Judul "Jelaskan dengan kata sendiri", satu kalimat petunjuk 14 `text-muted`, lalu editor Lora bergaris seperti Hari Ini (minimal 6 baris). Di bawahnya tombol primary "Periksa penjelasan" dan satu baris sisa pemeriksaan AI hari ini. Saat memeriksa: tombol "Memeriksa…" nonaktif dan teks "Sedang membandingkan dengan bahanmu…", tanpa progress bar palsu.
- **Bahan tertutup.** `<details>` di lembaran sendiri berlabel "Lihat bahan", tertutup secara bawaan, isi Lora 16 dengan baris maksimal 65 karakter. Saat materi masih draf, ada tautan "Ubah bahan".
- **Umpan balik AI.** Satu lembaran. Label 14 `text-muted` "Diperiksa AI dari bahanmu" (tanpa ikon sparkles atau stempel), kalimat ringkas 16, lalu daftar "Sudah tepat", "Yang terlewat", "Perlu dicek lagi", dan "Tidak ada di bahanmu" (judul 14/700, titik `primary`, item 16), hanya yang berisi. Tanpa merah dan tanpa tanda silang: "Perlu dicek lagi" memakai titik yang sama.
- **Sesi review.** Satu lembaran "Review hari ini" berisi pertanyaan bernomor (16/600; pertanyaan elaborasi diberi keterangan 14 `text-muted` "Hubungkan dengan pemahamanmu"). Tiap pertanyaan punya textarea Lora bergaris berlabel "Jawabanmu" (minimal 3 baris). Setelah "Lihat jawaban": jawaban user jadi teks biasa, di bawahnya kotak `primary-soft` radius 16 "Menurut bahan", lalu radio "Seberapa ingat?" berbentuk kontrol segmen tiga pilihan Lupa, Ragu, Ingat (target 44 px, terpilih pill `surface` dengan teks `primary` dan tebal). Setelah tersimpan: tiap pertanyaan menulis tanggal review berikutnya ("Muncul lagi Kamis, 19 November" atau "Selesai"), lalu umpan balik AI per jawaban di bawah label "Diperiksa AI dari bahanmu".
- **Lembaran Ruang baca (2026-11-17, PRD READ).** Di bawah "Materimu", atau di bawah keadaan kosong Belajar. Judul "Ruang baca" dengan ikon `Library`. Tiap buku satu baris 56 px dipisah garis rambut: judul 16/600 satu baris, lalu "EPUB · 2,4 MB · 34%" 14 `text-muted` (persen hanya setelah pernah dibuka), chevron di kanan; seluruh baris tautan biasa ke `/read/[id]`. Di bawah daftar tautan "Tambah buku" (bukan primary) yang membuka pemilih file. File disimpan di perangkat saja (2026-12-19): saat menyimpan, baris status 14 di tempat tautan "Menyimpan Judul…"; gagal: kalimat penyebab dan langkahnya, tanpa merah. Selama ada buku, satu baris 14 `text-muted`: "Buku disimpan di perangkat ini saja. Simpan juga file aslinya." Kosong: satu kalimat 14 `text-muted` "Tambahkan PDF, EPUB, DOCX, atau TXT untuk dibaca di sini, lalu jadikan bagian pentingnya materi." Batas free di tempat tautan: "Paket gratis memuat 1 buku. Buku lebih banyak ada di Premium." dengan tautan "Lihat paket". Buku yang filenya tidak ada di perangkat: pembaca menampilkan judul "Buku ini tidak ada di perangkat ini", satu kalimat berisi judul, format, dan ukuran, satu tombol primary "Pilih file", dan tautan "Kembali ke Belajar".
- **Pembaca.** Halaman setinggi layar (`h-dvh`) tanpa header dan navigasi aplikasi. **Bar atas** berlatar `surface` dengan garis rambut di bawah: tombol kembali ke Belajar, judul buku 14/600 satu baris dengan "EPUB · 2,4 MB" 12 `text-muted` di bawahnya, tombol layar penuh (ikon `Maximize`/`Minimize`), dan tombol "Aa"; semuanya 44 px. **Panel Aa** di bawah bar atas, latar `surface-muted`: baris "Cara baca" dengan kontrol segmen Gulir | Geser (terpilih berlatar `primary`; untuk PDF hanya Geser, dengan kalimat "PDF dibaca per halaman."), baris "Ukuran huruf" dengan tombol A− dan A+ (44 px, tepi `control`) dan angkanya, satu kalimat 12 `text-muted` "Pilihanmu diingat di perangkat ini.", dan paling bawah tautan kecil `danger` "Hapus buku" dengan konfirmasi di tempat seperti hapus materi. **Area buku** memenuhi sisa layar, tanpa tombol panah. **Bar bawah** berlatar `surface` dengan garis rambut di atas: posisi 12 `text-muted` ("Hlm 23 dari 212" atau "34%"); saat ada teks yang diblok, baris berganti "1.234 karakter terpilih" dan tombol primary "Jadikan materi" (di atas 5.000: "Terlalu panjang, maksimal 5.000 karakter" tanpa tombol). Tanpa blok teks, tidak ada tombol nonaktif.
- **Layar penuh.** Bar atas dan bawah bergeser keluar layar (250 ms, tanpa gerak bila `prefers-reduced-motion`); posisi baca 12 `text-muted` di pojok kanan bawah. Ketuk tengah memunculkan kedua bar selama 4 detik (tetap tampil selama panel Aa terbuka). Teks yang diblok memunculkan bar bawah saja.
- **Isi buku.** Mode siang: warna, huruf, dan tata letak dari file. Mode malam: teks `text` dan latar `background` mode malam disuntikkan ke buku (tautan `primary`); huruf dan tata letak tetap. DOCX dan TXT memakai Lora 18 bila tersedia, dengan cadangan serif perangkat. Halaman berpindah dengan animasi geser bawaan foliate-js, dimatikan bila `prefers-reduced-motion`.
- **State pembaca.** Memuat: "Membuka buku…" atau "Mengunduh buku… 45%" (angka sungguhan) di tengah, tanpa progress bar palsu. Gagal: "Buku ini tidak bisa dibuka. Mungkin filenya rusak atau terkunci DRM." dan tautan "Kembali ke Belajar". Buku tidak ada: "Buku ini tidak ada, atau sudah dihapus."
- **Hapus materi.** Tautan kecil `danger` paling bawah. Konfirmasi di tempat (bukan dialog): kalimat apa yang ikut terhapus, dan untuk free "Paket gratis hanya bisa membuat 1 materi, jadi setelah dihapus kamu tidak bisa menambah materi baru.", lalu tombol sekunder "Ya, hapus" dan tautan "Batal".

## 7. State layar Hari Ini

1. **Kosong:** pemantik dan placeholder editor. Jika "Analisa hari ini" ditekan saat tulisan kosong, tampilkan petunjuk di bawah tombol: "Tulis minimal satu kalimat dulu". Tombol tidak dinonaktifkan.
2. **Menulis (HP dan tablet):** mode fokus dengan bar menulis (§5).
3. **Menganalisa:** tombol berubah menjadi "Menganalisa…" dan tidak bisa ditekan; area hasil menampilkan skeleton dan teks "Sedang membaca harimu…". Tanpa progress bar palsu.
4. **Hasil:** analisa tampil di atas dengan judul "Analisa hari ini"; tulisan dilipat di bawahnya dalam mode baca dengan tautan "Ubah tulisan".
5. **Tulisan berubah setelah dianalisa:** baris 14 px `text-muted` "Tulisanmu berubah sejak dianalisa", plus tautan "Analisa ulang (sisa 1)". Jika kuota habis: "Analisa ulang hari ini sudah terpakai".
6. **Gagal:** "Analisa gagal dibuat. Tulisanmu aman." plus tombol sekunder "Coba lagi".
7. **Krisis:** §9.

## 8. Wireframe (lebar 360 px)

**Hari Ini, menulis**
```
+------------------------------------+
| MyProgres.              [☀ ☾] (I) |  header: logo, sakelar, profil
|------------------------------------|
| 28  Selasa              (5 hari)   |  84 Fraunces 300 primary
|     Oktober 2026                   |  halaman kalender
|------------------------------------|
| Selamat sore, Ibnu.                |  16, text-muted
| Gimana harimu?                     |  34, Fraunces
| +--------------------------------+ |
| | Apa yang bikin harimu      [⇄] | |  pemantik, 18 miring, ganti
| | terasa lebih ringan?           | |
| | ______________________________ | |  editor bergaris, min 6 baris
| | ______________________________ | |
| | ______________________________ | |
| |                                | |
| | Tersimpan                      | |  14, text-muted
| +--------------------------------+ |
|                                    |
| Mood    (1)(2)(3)(4)(5)      Baik  |
| Energi  (1)(2)(3)(4)(5)            |
|                                    |
| Kebiasaan                          |  14, 600
| [x] Olahraga                5 hari |
| [ ] Baca 10 menit           2 hari |
|                                    |
| [        Analisa hari ini        ] |  satu-satunya primary
+------------------------------------+
| Hari Ini Kebiasaan Belajar Uang Progres |
+------------------------------------+
```

**Hari Ini, menulis (mode fokus di HP, keyboard terbuka)**
```
+------------------------------------+
| Tersimpan                  Selesai |  bar menulis, menutupi header
|------------------------------------|
| ...baris yang sedang ditulis_      |  tidak tertutup bar
|                                    |
|            [ keyboard ]            |  navigasi bawah disembunyikan
+------------------------------------+
```

**Hari Ini, hasil**
```
+------------------------------------+
|              ( +2% )               |  cincin emas, busur = skor, angka skor tidak tampil
|            dari kemarin            |
| ^ Kamu 2% lebih baik dibanding kemarin |  14, sage-soft (naik) / text-muted
|                                    |
| <score_reason>                     |  16
|                                    |
| Yang sudah bagus                   |  14, 600
|  . <strength>                      |
| Ruang untuk tumbuh                 |
|  . <improvement>                   |
|                                    |
| +--------------------------------+ |
| | Untuk besok                    | |  surface-muted, tanpa aksen
| | <tomorrow_tip>                 | |
| +--------------------------------+ |
|                                    |
| Tulisanmu hari ini   Ubah tulisan  |  tautan
+------------------------------------+
```

**Progres**
```
+------------------------------------+
| Progres                            |  28, judul layar
| Grafik   Riwayat   Laporan         |  tab bagian, aktif bergaris bawah primary
|------------------------------------|
| ( 7 hari | 30 hari | 1 tahun )     |  segmen, aktif = state kecil
|                                    |
| 74                                 |  40, fokus
| rata-rata 7 hari, 5% di atas       |  14, text-muted
| minggu lalu                        |
|   ___/\__/~~\___/~                 |  garis primary, satu-satunya warna
|                                    |
| Sejak mulai: 12% lebih baik        |  16, muncul setelah 14 hari berskor
|                                    |
| Kebiasaan  ########--  80          |  batang netral
| Mood       ######----  62          |
+------------------------------------+
```

**Uang**
```
+------------------------------------+
| Oktober                            |  14, text-muted
| Rp 1.245.000                       |  40, fokus
| Sisa budget Rp 255.000             |  14, text-muted (premium)
| [###################-----]         |  batang netral
|                                    |
| Hari ini                 Rp 45.000 |  14, 600
| Makan, makan siang       Rp 25.000 |
| Transport                Rp 20.000 |
| Kemarin                  Rp 80.000 |
|                                    |
| [       Tambah pengeluaran       ] |
+------------------------------------+
```
Lewat budget ditulis sebagai teks ("Lewat Rp 50.000 dari budget"), batang penuh tetap netral. Tidak merah.

**Bottom sheet tambah pengeluaran:** nominal di atas (fokus otomatis, keypad angka), 6 chip kategori, catatan opsional, tanggal (bawaannya hari ini, pemilih tanggal bawaan perangkat; EXP-8), satu tombol "Simpan". Target: selesai dalam 3 ketukan setelah mengetik nominal; tanggal hanya disentuh bila bukan hari ini. Bila tanggalnya di bulan lain, baris status di bawah lembaran total menulis "Tersimpan di Minggu, 15 November 2026." dengan tautan "Lihat bulan itu".

**Isi dari screenshot atau struk (EXP-7):** tautan dengan ikon ScanText di bawah dua tombol tambah, tidak bersaing dengan primary. Mengetuknya membuka pemilih gambar HP; sheet "Isi dari gambar" lalu menampilkan status 16 px ("Menyiapkan pembaca gambar…", "Membaca tulisan di gambar… 45%" dengan angka progres sungguhan dari mesin OCR, "Merapikan hasilnya…"), dua garis skeleton `surface-muted`, dan satu kalimat 14 `text-muted` bahwa gambar tidak diunggah. Berhasil: sheet berganti judul "Cek hasil bacaan", kotak `surface-muted` radius 16 "Diisi dari gambar. Cek nominal, jenis, dan tanggalnya dulu sebelum disimpan.", dua chip "Uang keluar" dan "Uang masuk", lalu form biasa yang sudah terisi dan satu tombol "Simpan". Gagal: kalimat penyebab dan langkahnya, tombol sekunder "Pilih gambar lain", dan tautan "Isi manual".

**Belajar**
```
+------------------------------------+
| Belajar                            |  28, judul layar
| Biar materi nempel, bukan cuma     |  16, text-muted
| lewat.                             |
| +--------------------------------+ |
| | Review hari ini                | |  fokus, hanya bila ada
| | Fotosintesis                 > | |  16/600
| | 3 pertanyaan menunggu          | |  14, text-muted
| +--------------------------------+ |
| +--------------------------------+ |
| | Materimu                       | |
| | Fotosintesis                 > | |
| | Review berikutnya Kamis, 19 Nov| |
| | Hukum Newton                 > | |
| | Belum diperiksa                | |
| +--------------------------------+ |
| Tambah materi                      |  tautan; primary hanya saat kosong
| +--------------------------------+ |
| | Ruang baca                     | |
| | Catatan Kecil tentang Ingatan> | |  16/600
| | EPUB · 2,4 MB · 34%            | |  14, text-muted
| +--------------------------------+ |
| Tambah buku                        |  tautan, membuka pemilih file
+------------------------------------+
```

**Pembaca (Ruang baca)**
```
+------------------------------------+
| <   Catatan Kecil tentang...  [] Aa|  bar atas, surface
|     EPUB · 2,4 MB                  |  12, text-muted
|------------------------------------|
| Cara baca        ( Gulir | Geser ) |  panel Aa, surface-muted
| Ukuran huruf      (A-)  17  (A+)   |  hanya saat dibuka
| Pilihanmu diingat di perangkat ini.|
| Hapus buku                         |  tautan kecil danger
|------------------------------------|
|                                    |
|   halaman buku, gaya penerbit      |  fokus; geser atau ketuk tepi
|                                    |
|------------------------------------|
| Hlm 23 dari 212                    |  bar bawah, 12, text-muted
+------------------------------------+
saat ada teks yang diblok:
| 214 karakter terpilih [Jadikan materi] |  satu-satunya primary
layar penuh: kedua bar disembunyikan, ketuk tengah untuk memunculkan
```

**Materi, menjelaskan (draf)**
```
+------------------------------------+
| < Belajar                          |  tautan kembali, 14
| Fotosintesis                       |  28
| Belum diperiksa                    |  14, text-muted
| +--------------------------------+ |
| | Jelaskan dengan kata sendiri   | |
| | Tutup bahannya, lalu tulis     | |  14, text-muted
| | seolah menjelaskan ke teman.   | |
| | ______________________________ | |  Lora bergaris, min 6 baris
| | ______________________________ | |
| | [     Periksa penjelasan     ] | |  satu-satunya primary
| | Sisa pemeriksaan AI hari ini: 1| |  14, text-muted
| +--------------------------------+ |
| +--------------------------------+ |
| | > Lihat bahan       Ubah bahan | |  details, tertutup
| +--------------------------------+ |
| Hapus materi                       |  tautan kecil danger
+------------------------------------+
```

**Materi, review**
```
+------------------------------------+
| Review hari ini                    |
| 1. Apa hasil fotosintesis?         |  16/600
|    ______________________________  |  Jawabanmu, Lora bergaris
| 2. Kenapa daun berwarna hijau?     |
|    Hubungkan dengan pemahamanmu    |  14, text-muted (elaborasi)
|    ______________________________  |
| [         Lihat jawaban          ] |  primary
+------------------------------------+
setelah "Lihat jawaban":
| 1. Apa hasil fotosintesis?         |
|    <jawabanmu>                     |
|  +------------------------------+  |
|  | Menurut bahan                |  |  primary-soft, radius 16
|  | Glukosa dan oksigen.         |  |
|  +------------------------------+  |
|  Seberapa ingat?                   |
|  ( Lupa | Ragu | Ingat )           |  kontrol segmen
| [         Simpan review          ] |  primary
setelah tersimpan:
|  Muncul lagi Kamis, 19 November    |  14, text-muted
|  Diperiksa AI dari bahanmu         |  14, text-muted
|  <umpan balik>                     |  16
```

## 9. Mode krisis

Saat `risk_flag` aktif, layar berubah total: latar `surface-muted`, **tanpa cincin skor, delta, streak, atau elemen gamifikasi**, tanpa animasi. Isinya teks respons krisis (dari `crisis.ts`), satu tombol primary untuk menelepon layanan (tautan `tel:`, instruksi extension ditulis sebagai teks di bawahnya), tautan ke situs layanan, dan tautan "Lanjut menulis".

## 10. Landing page

**Versi 2026-11-01 (dirombak atas permintaan user: "lebih menarik dan interaktif"; arah komposisi dari skill taste-skill, arahan `one-motif`, dengan token, font, dan komponen tetap dari file ini).** Satu motif menjalankan seluruh halaman: lingkaran stempel "1%" dari logo. Ia muncul raksasa dan terpotong tepi layar di hero, sebagai dial kalkulator, sebagai penanda poin privasi, sebagai pemilih lama paket, dan sebagai cap penutup di atas footer.

Urutan: (1) hero: judul "Jadi 1% lebih baik tiap hari" (Fraunces 300 sampai 80 px, tanpa baris kecil di atasnya), satu kalimat penjelas, tombol primary "Mulai gratis", tautan "Lihat harga", dan pratinjau hasil analisa berlabel "Contoh"; (2) **satu hal hidup**: dial "Satu persen itu kecil", penggeser 1 sampai 365 hari yang menghitung 1,01 pangkat jumlah hari (dan 0,99 sebagai pembanding), dengan catatan "Ilustrasi cara kebiasaan kecil menumpuk, bukan janji hasil"; (3) cara kerja: tiga bidang warna bersebelahan, tiap bidang satu kalimat dan satu potongan antarmuka (tulis, analisa, skor); (4) fitur sebagai kalimat yang diakhiri sakelar sungguhan (kebiasaan, mood dan energi, pengeluaran, laporan Senin); bidang menyala berwarna dan menampilkan akibatnya dalam angka; (5) curhat lewat WhatsApp dengan contoh chat; (6) privasi tiga poin; (7) harga: dua bidang yang bertemu di tepi keras, Gratis (lebih sempit) dan Premium (lebih lebar) dengan pemilih 1, 3, 6, 12 bulan dari `src/config/plans.ts`; (8) tanya jawab sebagai kartu indeks bertab, satu terbuka sekaligus (`<details name>`); (9) pita penutup `primary` dengan "Mulai gratis" kedua; (10) cap besar "1%" dan nama, lalu footer. Semua potongan antarmuka dibangun dari komponen asli, diberi label "Contoh", dan ditandai `data-ui`. Header: logo, tautan bagian (layar 768 px ke atas), sakelar mode, tombol sekunder "Masuk". Tanpa foto dan ilustrasi stok.

**Perbaikan 2026-11-14 (audit desain, disetujui user).** Butir ini menggantikan bagian di atas yang bertentangan dengannya:
- Huruf mengikuti versi 4 (§4): judul hero, judul bagian, kalimat langkah dan fitur, nama paket, harga, angka dial, dan angka stempel memakai Plus Jakarta Sans 700. Lora hanya untuk tulisan diary di contoh dan keterangan miring di stempel. Fraunces tidak dipakai lagi di landing.
- Cara kerja: tiga bidang tetap tiga warna di bawah satu tinta, yaitu `surface-muted`, `primary-soft`, dan `rule`.
- Fitur: keempat sakelar menyala sejak awal, sehingga pengunjung yang hanya menggulir membaca semua penjelasannya. Kalimat di bawah judul: "Semuanya bisa dipakai di paket gratis. Premium melonggarkan batasnya."
- Harga: dari 768 px kedua bidang berbagi baris (subgrid), sehingga nama paket dan harga sejajar. Isi paket berupa daftar pendek dengan centang `text-muted` (Premium diawali "Semua yang gratis, ditambah"), dan kuota token menautkan ke pertanyaan "Apa itu kuota AI bulanan?". Catatan "Pembayaran premium segera dibuka" berada tepat di bawah tombol "Pilih premium".
- Tanya jawab: rata kiri dengan bagian lain. Tab yang menjorok ke kanan hanya mulai 768 px.
- Footer: tautan Masuk, Privasi, dan Syarat layanan.

## 11. Nada tulisan

Pakai "kamu". Hangat, singkat, tidak menggurui. Tombol berupa kata kerja ("Analisa hari ini", "Coba lagi", "Simpan"). Fitur AI harian disebut **analisa** (menganalisa, dianalisa, analisa ulang), bukan "rangkum" atau "ringkasan". Pesan kosong mengajak: "Belum ada entri. Mulai dari satu kalimat saja." Pesan error berkata apa yang terjadi dan apa yang bisa dilakukan, tanpa menyalahkan user. Tanpa tanda seru beruntun, jargon motivasi, atau klaim berlebihan ("Ubah hidupmu dalam 7 hari").

## 12. Larangan UI (pencegah tampilan generik)

- Merah untuk skor, delta, mood, budget, atau status. Merah hanya untuk hapus akun dan hapus data.
- Gradien di teks, tombol, atau lembaran. Yang boleh hanya cahaya lembut di atas kertas dan area di bawah garis grafik.
- Glassmorphism: blur hanya untuk bar navigasi bawah dan latar sheet.
- Emoji, ilustrasi stok, maskot, elemen 3D, dan pola latar mencolok. Butiran kertas `--grain` yang nyaris tak terlihat adalah satu-satunya tekstur.
- Ikon sparkles atau robot dan label "AI-powered". Elemen AI memakai ikon stempel (Stamp) hanya di tombol "Analisa hari ini", status "Sedang membaca harimu", dan judul "Analisa hari ini" di atas hasil.
- Lembaran di dalam lembaran, dan deretan 3 sampai 4 kartu statistik kecil di atas layar.
- Lebih dari satu tombol primary atau lebih dari satu angka fokus per layar.
- Bayangan pada lembaran atau tombol (§3).
- Teks kapital semua dengan jarak huruf lebar, string meta yang disambung titik tengah ("A · B · C"), dan panah "→" di ujung tombol atau tautan.
- Lorem ipsum, data contoh tanpa label "Contoh", angka palsu, testimoni palsu, atau jumlah pengguna palsu.
- Gamifikasi yang menekan: lencana, level, konfeti, papan peringkat, atau pesan yang menyalahkan saat streak putus. Chip streak dengan ikon api kecil boleh, karena aturan "jangan bolos dua kali" sudah memaafkan satu hari terlewat.
- Animasi berulang atau berdenyut, parallax, dan scroll yang dibajak. Di dalam aplikasi, hanya halaman kalender Hari Ini yang naik sekali (360 ms). **Pengecualian landing (user, 2026-11-01):** tiap bagian landing naik sekali saat masuk layar (transform dan opacity, berjeda 60 sampai 160 ms), stempel hero "dicap" sekali saat halaman dibuka, kartu terangkat saat disentuh pointer atau fokus, dan busur dial mengikuti penggeser. Konten tidak pernah tersembunyi tanpa JavaScript. Semua gerak mati saat `prefers-reduced-motion`.
- Mengubah token, font, atau komponen di file ini tanpa persetujuan user.

## 13. Aksesibilitas, gerak, dan verifikasi

- Semua kontrol punya label yang terbaca screen reader. Fokus keyboard terlihat jelas (ring 2 px `primary`).
- Informasi tidak boleh hanya lewat warna: delta selalu punya teks dan ikon, kontrol terpilih punya perubahan isi.
- Transisi UI maksimal 200 ms ease-out, tanpa pantulan. Cincin skor 600 ms. Semua animasi mati saat `prefers-reduced-motion`.
- Mode siang adalah bawaan, apa pun pilihan sistem. Mode malam lewat sakelar di header (§3), diingat di cookie.

**Verifikasi tugas UI (wajib, lihat juga `AGENTS.md` §2)**
1. `npm run test:ui` (Playwright + axe) di halaman yang disentuh, ukuran 360 × 640, 768 × 1024, dan 1280 × 800, mode terang dan gelap:
   - tidak ada scroll horizontal (`scrollWidth` tidak melebihi lebar layar);
   - axe tanpa pelanggaran `serious` atau `critical` (termasuk kontras dan label);
   - di 360 px, setiap tombol, tautan, dan input minimal 44 × 44 px.
2. AI **tidak boleh mengklaim tampilan sudah rapi** tanpa hasil tes di atas. Tampilan akhir dicek oleh user di HP-nya sendiri.

## 14. Versi 5 "Meja Tulis" (2026-11-17)

Dipilih user dari tiga arah mockup, lalu dijabarkan menjadi wireframe 21 layar HP dan dikoreksi user. Wireframe acuan: https://claude.ai/artifact/DdKUfohKNt5JupsTwBxiS2 (privat, milik user). Bila wireframe dan teks ini berbeda, **teks ini yang berlaku**. Angka dan teks di wireframe hanya ilustrasi.

Tetap dari versi 4: palet satu tinta (§3), Plus Jakarta Sans untuk antarmuka, Lora untuk yang tertulis, Newsreader hanya untuk wordmark (§4), skor 0 sampai 100 tidak pernah tampil, hari buruk tidak pernah merah, satu tombol primary per layar (§2), dan aksesibilitas (§13).

### 14.1 Prinsip

1. **Karakter dari benda dan coretan tangan, bukan dari warna.** Kertas bertumpuk, catatan tempel, cap tinta, dan coretan pulpen, semuanya dalam satu tinta.
2. **Kertas hanya untuk yang ditulis atau dibaca sebagai catatan.** Grafik, pengaturan, dan isi buku tidak pernah diletakkan di atas kertas (user, 2026-11-17: grafik di atas kertas "aneh", Akun "jangan terlalu banyak kertas, yang relevan saja").
3. **Coretan hanya untuk poin highlight**: angka atau frasa kunci, **tidak pernah judul**. Paling banyak satu garis bawah coretan per blok, dan tidak pernah di teks yang sudah punya garis di bawahnya (user, 2026-11-17: garis di bawah judul "nabrak").
4. **Isi buku di Ruang baca tampil apa adanya dari file** (user, 2026-11-17: "itu perjanjian kita"). Gaya MyProgres hanya berlaku di luar buku: bar atas, panel Aa, dan bar bawah.

### 14.2 Kapan memakai apa

| Wadah | Dipakai untuk | Tidak dipakai untuk |
| --- | --- | --- |
| Lembaran binder | Tulisan Hari Ini (termasuk mode fokus), hasil analisa, "Centang hari ini" di Kebiasaan, buku kas dan daftar catatan Uang, "Review hari ini" di Belajar, menjelaskan dan review materi, tulisan lampau di Riwayat, laporan terbaru | Daftar "Review hari ini" di layar Belajar (pindah ke deret catatan, §20), Grafik, Akun, Paket, WhatsApp, isi buku, sheet bawah, mode krisis |
| Kartu polos (`surface`, garis rambut, radius 14, tanpa lubang dan garis buku) | Grup status atau alat yang bukan catatan: kalender Riwayat, Perkembangan uang, kuota AI, nomor WhatsApp, bahan tertutup, paket Gratis di landing, kartu profil dan grup menu Akun | Tulisan user |
| Langsung di halaman, dengan kepala bagian (§14.3) | Mood dan energi, kebiasaan di Hari Ini, Materimu, Ruang baca, Kelola kebiasaan, form Profil, isi Premium, laporan sebelumnya, grafik | |
| Catatan tempel | Pemantik, "Untuk besok", "Menurut bahan", "Fokus minggu ini" atau "Fokus bulan ini", pilihan paket premium, "Rencana hari ini" (§19), materi yang menunggu di "Review hari ini" (§20) | Tombol, peringatan, error (satu-satunya pengecualian: daftar centang "Rencana hari ini", §19.1) |
| Cap tinta | Selisih di hasil analisa Hari Ini dan contohnya di landing | Angka lain |

### 14.3 Komponen

Butir-butir ini menggantikan butir §6 dengan nama yang sama.

- **Lembaran binder.** `surface`, garis rambut `border`, radius 14, padding 18 px (kiri 52 px), tanpa bayangan. Di kiri tiga lubang binder 14 px (isi `background`, tepi `border`): 64 px dari atas, di tengah, dan 64 px dari bawah. Garis margin ganda `rule-strong` (dua garis 1 px berjarak 2 px) 40 px dari tepi kiri. Di bawahnya dua lembar mengintip (masuk 5 dan 10 px dari sisi, turun 5 dan 10 px), `surface` bergaris rambut. Garis buku (`paper-lines`) dan garis ganda pemisah menembus sampai tepi lembaran. Fokus pada editor tetap mengubah garis lembaran menjadi `primary`. Menggantikan "Lembaran tulisan" versi 4 (radius 20).
- **Kop Hari / Tanggal.** Grid dua kolom di atas lembaran: label 14 `text-muted`, isian Lora miring 18 `primary` di atas garis titik `control`, ditutup garis ganda `rule-strong` 3 px. Varian Laporan: "Laporan / Periode".
- **Kepala bagian.** Judul 16/700 `text` di kiri, info 14 `text-muted` di kanan ("2 dari 3", "1 buku"), garis ganda `rule-strong` 3 px di bawah. Baris di bawahnya minimal 56 px, dipisah garis `rule` 1 px. Pola ini dipakai untuk semua bagian yang langsung di halaman.
- **Catatan tempel.** `primary-soft`, radius 3, miring -1°, padding 14 × 16 px, selotip `rule` 48 × 15 px (opasitas 85%, miring 2°) di tengah atas. Judul 14/700 `primary`, isi Lora miring 18 `text` (atau 16 `text` biasa untuk "Menurut bahan"). Tanpa bayangan. Di deret yang bisa digeser, kemiringan bergantian -1° dan +1°.
- **Cap tinta.** 112 px, miring -8°: cincin luar `primary` 2,5 px, cincin dalam titik-titik `primary` 1 px, selisih ("+4%") Plus Jakarta Sans 32/700 `primary`, "dari kemarin" Lora miring 13 `primary`. Kalimat delta 17/600 di sampingnya, dengan garis bawah coretan di bagian angkanya ("4% lebih baik"). Cap bersifat `aria-hidden`; kalimatnya yang dibaca. Analisa pertama: ikon tunas dan "Ini analisa pertamamu…", tanpa cap. Menggantikan angka 44 px di hasil analisa versi 4.
- **Coretan tangan.** SVG garis `primary`, ujung bulat, selalu dari bentuk di bawah. Jangan menggambar bentuk baru tanpa persetujuan user.

  | Bentuk | viewBox | path | Dipakai untuk |
  | --- | --- | --- | --- |
  | Garis bawah | `0 0 100 9`, `preserveAspectRatio="none"`, `vector-effect="non-scaling-stroke"` | `M1 6C18 2 30 7.5 49 4.5S82 2.5 99 5.5` | Angka atau frasa kunci. Tebal 1,6 sampai 2, tinggi 7 sampai 8 px, 3 px lebih lebar di tiap sisi, 5 px di bawah teks |
  | Lingkaran pilihan | `0 0 52 52` | `M27 4C15 3 5 12 4.5 25.5 4 39 13.5 48.5 26.5 48 39 47.5 48 38.5 48 26 48 13.5 39.5 5.5 25 3.5` | Mood dan energi terpilih (52 px), titik hari ini di grafik. Tebal 1,8 |
  | Centang | `0 0 32 30` | `M5 17c2.5 2 4.5 4.5 6 7.5C14.5 16 20 9 28 4` | Kotak kebiasaan, "Yang sudah bagus", isi Premium, poin privasi. Tebal 2,6 sampai 3 |
  | Lingkaran kecil | `0 0 24 24` | `M12.5 5C8 4.5 5 8 5 12s3 7.5 7.5 7 7-3.5 6.5-8S15.5 4.5 11 5.5` | "Ruang untuk tumbuh", "Pola yang terlihat", "Kaitan antar bagian". Tebal 2 |
  | Turus | `0 0 20 18` | 1 sampai 4 garis tegak `M3 2.5v13`, `M7 2v13.5`, `M11 2.5v13`, `M15 2v13.5`; hari kelima garis miring `M1 12.5 17.5 5` | Streak kebiasaan, di samping "5 hari" (warna `text-muted`, tebal 1,5) |

- **Mood dan energi.** Langsung di halaman. Ikon garis 24 px dan kata 12 px `text-muted`; terpilih: ikon dan kata `primary` 700, dilingkari coretan. Tanpa lingkaran berisi `primary`. Kata terpilih juga tampil di kanan pertanyaan dalam Lora miring `primary`.
- **Baris kebiasaan.** Kotak 26 px radius 6, tepi `control` 1,5 px. Tercentang: centang coretan `primary` yang keluar dari kotak (kotaknya tetap kosong). Nama 16 px; di halaman Kebiasaan, identitas Lora miring 14 `text-muted` di bawahnya. Di kanan turus dan "5 hari" 14 `text-muted`. Target sentuh seluruh baris, minimal 56 px.
- **Navigasi bawah: tab pembatas.** Garis `border` di atas bar. Item aktif berupa tab `surface` dengan tepi `border` di kiri, kanan, dan bawah, radius bawah 14, ikon dan teks `primary` 700, `aria-current`. Item lain `text-muted` 500. Titik penanda Belajar (§5) tetap. Menggantikan garis emas pendek di bar bawah. Lingkaran profil aktif mendapat cincin `primary` 2 px berjarak 2 px.
- **Tulisan yang belum terkirim (2026-11-18).** Setiap perubahan tulisan juga disimpan di browser sampai server menerimanya. Saat koneksi putus, status simpan menulis "Belum terkirim, aman di perangkat ini" (atau "Koneksi terputus, mencoba lagi" bila browser menolak menyimpan), lalu mencoba lagi sendiri dan langsung saat koneksi kembali. Saat Hari Ini dibuka dan tulisan di server masih sama dengan saat draf ditulis, draf langsung dipakai tanpa pemberitahuan. Bila tulisan hari ini sudah diubah di tempat lain, sebuah kartu polos muncul di atas lembaran tulisan: judul "Ada tulisan yang belum terkirim" 16/700, penjelasan 14 `text-muted`, cuplikan draf Lora 16 `text` (paling banyak 6 baris), tombol sekunder "Pakai tulisan ini" dan tautan "Tetap pakai yang tersimpan". Tidak ada tulisan yang dibuang tanpa user memilih.
- **Hasil analisa.** Satu lembaran binder, berurutan: label "Analisa hari ini" dengan ikon Stamp; cap tinta dengan kalimat delta; strip minggu (batang `rule`, hari ini `primary`, radius atas 3, hari tanpa analisa garis 2 px); alasan skor 16 px; garis ganda; teks analisa Lora 18 di garis buku; "Yang sudah bagus" (centang coretan) dan "Ruang untuk tumbuh" (lingkaran kecil), judul 14/700 di garis buku; lalu catatan tempel "Untuk besok". Di bawah lembaran: kepala bagian "Tulisanmu" dengan tautan "Ubah tulisan", lalu empat baris tulisan Lora `primary`.
- **Grafik.** Tidak pernah di atas kertas. Angka fokus 44/700 `primary`, kalimat perbandingan 14 `text-muted` dengan garis bawah coretan di angkanya ("5% di atas"). Garis 2,5 px `primary`, area di bawah garis `primary` 7% rata (tanpa gradasi), kisi putus-putus `border`, sumbu bawah `control`, titik hari ini 4 px dengan lingkaran coretan dan label "hari ini" Lora miring 14 `primary`. Batang dimensi: track `surface-muted`, isi `primary`, angka 14 `text-muted` di kanan. Grafik batang uang: Masuk `primary`, Keluar `rule-strong`; karena kontras batang Keluar rendah, legenda teks dan tabel tersembunyi tetap wajib (§6 Perkembangan uang).
- **Uang.** Buku kas di lembaran binder: bulan dengan panah 44 px, "Sisa uang bulan ini" 14 `text-muted`, angka rupiah 36/700 `primary` dengan garis bawah coretan, baris Masuk dan Keluar di bawah garis ganda, sisa budget dengan track, tautan "Atur budget". Lalu tombol primary "Tambah pengeluaran", sekunder "Tambah pemasukan", dan tautan "Dari screenshot atau struk". Perkembangan di kartu polos. Daftar catatan bulan ini di lembaran binder, satu kepala bagian per hari (total hari di kanan), ikon kategori dalam lingkaran `primary-soft` 36 px.
- **Pilihan paket premium (Akun > Paket dan landing).** Deret catatan tempel 262 px yang digeser ke samping (scroll-snap ke tengah); catatan berikutnya mengintip di tepi. Urutan 12, 6, 3, lalu 1 bulan. Isi catatan: lama paket Lora miring 20 `primary`, harga 34/700 `primary`, "Rp 16.583 sebulan, hemat 43%" 14 `text-muted` dengan coretan di "hemat 43%", lalu kalimat `note` paket. Harga, harga per bulan, dan persen hemat diambil dari `src/config/plans.ts` (`PREMIUM_PACKAGES`, `packageValue`), tidak ditulis tangan. Di bawahnya titik penanda 8 px (aktif `primary`, lainnya `rule-strong`) dan **satu** tombol primary yang labelnya mengikuti catatan yang tampil ("Pilih 12 bulan"), lalu "Pembayaran premium segera dibuka." Judul "Premium" polos. Di Paket, isi Premium berupa daftar centang coretan langsung di halaman di bawah tombol; di landing, paket Gratis berupa kartu polos dengan tombol sekunder "Mulai gratis".
- **Akun, Profil, Paket, WhatsApp.** Tanpa lembaran binder dan tanpa garis buku. Profil berupa form di layar Profil dengan input biasa (Plus Jakarta Sans, bukan Lora), tombol sekunder "Simpan". Kuota AI dan nomor WhatsApp di kartu polos. "Hapus akun" tetap tautan kecil `danger` paling bawah.
- **Akun sebagai menu (varian C, dipilih user 2026-11-19 dari mockup: "layout menu akun pada umumnya", menggantikan susunan blok identitas dan kepala bagian sebelumnya).** Judul "Akun" tanpa kalimat penjelas. Urutan:
  1. **Kartu profil**: kartu polos yang seluruhnya tautan ke Profil: lingkaran profil 56 px `primary` berisi inisial (sama dengan header), nama 16/700, email 14 `text-muted` (tanpa nama: email saja), chevron di kanan.
  2. **Grup menu**: judul grup 14/600 `text-muted` (bukan kapital), lalu kartu polos berisi baris. Baris minimal 60 px, dipisah garis `rule`: ikon garis dalam lingkaran `primary-soft` 36 px (pola ikon kategori Uang), judul 16/600, keterangan 14 `text-muted` bila perlu, nilai 14 `text-muted` di kanan, chevron bila membuka layar lain. Hover berlatar `surface-muted`; cincin fokus di dalam baris karena kartu memotong yang keluar.
     - **Langganan**: Paket, dengan keterangan "Kuota AI 26% terpakai bulan ini" ("sudah habis" bila lewat batas, "belum bisa dibaca" bila gagal dibaca), batang kuota 6 px (track `surface-muted`, isi `primary`), dan chip "Gratis" `surface-muted` atau "Premium" `primary-soft` di kanan.
     - **Pengaturan**: Zona waktu (nilai "WIB", "WITA", "WIT", atau nama zona; membuka Profil) dan WhatsApp (nilai "Terhubung", "Belum terhubung", atau "Segera dibuka" selama belum dikonfigurasi di server).
     - **Data dan privasi**: Unduh semua datamu (nilai "JSON", tanpa chevron), Kebijakan privasi, Syarat layanan.
  3. Tombol sekunder **"Keluar"** berikon `LogOut`, selebar kolom, lalu tautan kecil `danger` "Hapus akun" di tengah, paling bawah.

  Bagian "Tampilan" dengan sakelar mode malam tidak ada di Akun karena sakelarnya sudah di header.
- **Profil (`/settings/profile`).** Tautan kembali "Akun" seperti Paket dan WhatsApp, judul "Profil", kalimat "Nama dan zona waktumu." Lalu lingkaran profil 56 px dengan email 16 dan "Masuk dengan Google" (atau "email dan password") 14 `text-muted`. Form: "Nama", "Zona waktu" (zona Indonesia di atas dalam grup "Indonesia" dengan nama WIB, WITA, WIT; zona lain di bawahnya), keterangan 14 `text-muted` "Sekarang pukul 14.32 di zona ini. Hari baru dimulai pukul 00.00." yang mengikuti zona terpilih, tombol sekunder "Simpan" selebar kolom, dan baris status di bawahnya.
- **WhatsApp belum dikonfigurasi (2026-11-19).** Keadaan kosong seperti Grafik: kartu polos di tengah dengan ikon `MessageCircle` dalam lingkaran `primary-soft` 56 px, judul "Segera dibuka" 16/700, satu kalimat 16 `text-muted` ("Curhat lewat WhatsApp sedang disiapkan. Sementara itu, ceritakan harimu di Hari Ini."), dan tombol soft "Tulis di Hari Ini". Tanpa kalimat teknis ("server", "pengelola aplikasi") dan tanpa tombol yang tidak bisa jalan.
- **Keadaan kosong (2026-11-19).** Satu pola untuk Grafik, Laporan, Kebiasaan, dan WhatsApp: kartu polos rata tengah, ikon garis dalam lingkaran `primary-soft` 56 px, kalimat 16 `text-muted` yang menyebut apa yang akan muncul dan kapan, lalu satu aksi (tombol soft, atau primary bila layarnya mengizinkan, §2). Laporan kosong memakai ikon `FileText` dan tombol soft "Mulai menulis". Tautan aksi kecil seperti "Tambah kebiasaan" di Hari Ini memakai ikon di depannya, sama seperti "Unggah buku".
- **Pembaca.** Area buku memakai warna, huruf, dan tata letak file, tanpa kertas, garis buku, Lora, atau warna tinta; seleksi teks memakai sorotan bawaan perangkat. Bar atas, panel Aa, dan bar bawah memakai gaya versi 5. Panel Aa tetap `surface-muted`.
- **Sheet bawah.** `surface`, radius atas 28, pegangan 40 × 4 px, latar meredup. Label terlihat 14/600, input radius 12 minimal 52 px tinggi, satu tombol primary, tautan "Batal" bila perlu.
- **Mode krisis.** Seperti §9: `surface-muted`, tanpa lembaran binder, catatan tempel, cap, coretan, atau turus.

### 14.4 Radius dan ukuran versi 5

Lembaran binder dan kartu polos 14, input 12, catatan tempel 3, kotak kebiasaan 6, sheet bawah 28 (atas), tombol dan chip bulat penuh. Judul layar 28/700; judul bagian 16/700; angka fokus 44/700 (rupiah 36/700, harga paket 34/700); teks 16; pendukung 14; label navigasi dan strip 12. Tombol primary 56 px, sekunder dan soft 48 px, target sentuh minimal 44 px.

### 14.5 Token tambahan

`rule-strong` (siang `#C5D0E3`, malam `#3B4767`) masuk ke tabel §3. Dekoratif saja, sama seperti `border` dan `rule`: dilarang sebagai satu-satunya penanda batas kontrol interaktif. Warna lain di wireframe yang tidak ada di §3 dipetakan ke token terdekat: garis bar navigasi dan tepi tab ke `border`, lubang binder ke `background` dan `border`, pegangan sheet ke `border`.

### 14.6 Untuk fitur atau menu baru

Sebelum menggambar atau menulis kode layar baru, jawab berurutan:

1. **Apakah user menulis, atau membaca catatan yang ditulis?** Ya: lembaran binder (kop Hari/Tanggal bila terikat ke tanggal). Grup status atau pengaturan: kartu polos, atau langsung di halaman dengan kepala bagian. Grafik dan data: langsung di halaman.
2. **Ada satu hal yang perlu diingat (saran, kutipan, fokus, jawaban acuan)?** Catatan tempel, paling banyak satu per blok.
3. **Apa angka atau frasa terpenting?** Boleh satu garis bawah coretan per blok, bukan di judul.
4. **Memilih satu dari beberapa?** Pilihan pendek: kontrol segmen. Pilihan yang masing-masing punya penjelasan dan harga: deret catatan tempel yang digeser, dengan satu tombol yang labelnya mengikuti.
5. **Daftar?** Kepala bagian lalu baris 56 px bergaris `rule`. Status selesai: centang coretan. Hitungan beruntun: turus.
6. Pakai token §3 dan komponen di atas. **Jangan menambah warna, font, bentuk coretan, atau wadah baru** tanpa persetujuan user. Tetap ikuti §2 (satu fokus, satu primary), §12, dan §13.

### 14.7 Larangan dan pengecualian versi 5

Menambah dan melonggarkan §12:
- Miring hanya untuk catatan tempel (±1°) dan cap tinta (-8°). Kemiringannya diam, tidak beranimasi.
- Lubang binder, garis margin, dan selotip hanya ada di lembaran binder dan catatan tempel; tidak pernah menjadi pola latar.
- Coretan tangan selalu SVG dari bentuk §14.3, bukan font tulisan tangan, gambar, atau emoji.
- Lembaran binder tidak boleh di dalam lembaran atau kartu lain. Catatan tempel boleh di dalam lembaran binder.
- Garis bawah coretan tidak boleh di judul atau di teks yang sudah bergaris bawah.

### 14.8 Belum diputuskan

Jangan dikerjakan atau ditebak sampai user memutuskan:
- ~~Layar Masuk dan Onboarding masih memakai lembaran binder di wireframe.~~ Diputuskan 2026-11-22: kartu polos (§15.6).
- Garis bawah coretan pada frasa kunci di "Untuk besok" butuh AI menandai frasanya, yang berarti mengubah skema output AI (PRD). Sampai diputuskan, "Untuk besok" tanpa coretan.
- §6 "Isi buku" menyuntikkan warna mode malam ke buku, sedangkan prinsip 4 meminta isi buku tidak diubah. User perlu memilih salah satu.
- ~~Mode malam versi 5 dan tampilan laptop belum digambar.~~ Diputuskan 2026-11-22 (§15.1, §15.4).
- Layar yang belum digambar di wireframe: lupa dan reset password, form tambah materi, isi dari screenshot, tambah pemasukan, atur budget, halaman privasi dan syarat, serta keadaan kosong, memuat, dan gagal. Saat dibuat, ikuti §14.6.

### 14.9 Landing (keputusan user 2026-11-17)

User meminta landing "sesuai dengan wireframe". Untuk landing, **artboard Landing di wireframe yang berlaku**, menggantikan susunan §10 (stempel raksasa, dial bertombol, bidang warna cara kerja, kartu indeks tanya jawab, dan animasi masuk). Termasuk tiga hal yang di bagian lain §14 dibatasi:
- contoh hasil di hero berada di lembaran binder, dengan cap tinta "+4%" dan satu baris Lora di garis buku;
- judul hero "Jadi 1% lebih baik tiap hari" memakai garis bawah coretan di "1% lebih baik" (pengecualian prinsip 3, hanya di judul hero ini);
- "Satu persen itu kecil" memakai cap tinta ("37,8×", "setelah 365 hari") dengan satu penggeser hari. Cap ini miring **ke kanan 6°** (permintaan user 2026-11-17), pengecualian dari -8° di §14.7; cap hasil analisa tetap -8°.

Urutan: header (logo, sakelar mode, tombol sekunder "Masuk"), hero, Satu persen itu kecil, Cara kerja (kepala bagian, tiga baris dengan turus), Yang ikut dicatat (baris dengan sakelar sungguhan yang memperlihatkan penjelasannya), Curhat lewat WhatsApp (kartu polos berisi contoh chat), Privasi (centang coretan), Harga (Gratis di kartu polos, Premium berupa deret catatan tempel §14.3), Tanya jawab (baris yang terbuka di tempat), pita penutup `primary`, lalu wordmark besar dan tautan Masuk, Privasi, Syarat layanan. Teks yang di wireframe masih tanda kurung siku diisi dari landing sebelumnya; angka paket dari `src/config/plans.ts`.

**Lebar layar (user 2026-11-17: "plek ketiplek wireframe di HP jadi paksa di web padahal kamu sesuaikan aja").** Wireframe hanya menggambar HP. Di bawah 768 px landing mengikuti wireframe apa adanya. Dari 768 px potongan yang sama ditata untuk layar lebar dalam bingkai 1080 px: header dengan tautan bagian; hero dua kolom (judul sampai 60 px di kiri, contoh lembaran di kanan); cap "37,8×" 240 px di kiri dengan kalimat, penggeser, dan catatan di kanan; Cara kerja dan Privasi tiga kolom; Yang ikut dicatat dua kolom; WhatsApp teks dan contoh chat berdampingan; Harga: Gratis dan Premium berdampingan dari 1024 px, di baris yang sama (CSS subgrid) sehingga judul keduanya sejajar dan kartu Gratis setinggi grid catatan, berisi "Rp 0", daftar isi paket bercentang coretan (angka dari `plans.ts`), dan tombol di bawah (user 2026-11-17: kartu kecil "kaya aneh"); di bawah 1024 px kartu Gratis tetap seperti wireframe; tanya jawab selebar 760 px; pita penutup dan footer satu baris. Pilihan paket premium (di landing dan Akun > Paket) dari 768 px berupa grid 2 × 2 yang dipilih dengan mengetuk catatannya (catatan terpilih diberi cincin `primary`), karena di layar lebar tidak ada catatan "di tengah"; di HP tetap digeser. Setiap catatan berisi radio sungguhan.

## 15. Optimasi versi 5.1 (disetujui user 2026-11-22)

Dua belas usulan dari kanvas optimasi. Tetap dalam token §3, huruf §4, dan komponen §14. Butir ini menggantikan butir lama yang bertentangan.

### 15.1 Laptop dua kolom (usulan 1)

Dari 1024 px, Hari Ini, Uang, dan Belajar (§20) memakai bingkai 1040 px dengan dua kolom: kiri selebar sisa ruang (lembaran binder, tetap fokus), kanan 300 px untuk isian pendek dan satu tombol primary. Di bawah 1024 px tetap satu kolom dengan urutan yang sama seperti sekarang.
- **Hari Ini, kanan:** mood, energi, kebiasaan, lalu tombol "Analisa hari ini". Setelah dianalisa, kolom kanan tetap berisi mood, energi, dan kebiasaan.
- **Uang, kanan:** tombol "Catat uang" (§15.3) lalu kartu Perkembangan. Kiri: buku kas dan catatan bulan ini.
- Tanpa baris petunjuk pintasan keyboard.

### 15.2 Hari Ini: yang ikut dianalisa (usulan 2)

Di bawah 1024 px dan sebelum dianalisa, tepat di atas tombol "Analisa hari ini": kepala bagian "Yang ikut dianalisa" dengan info "3 dari 4 terisi" (tanpa kebiasaan: "dari 3"), lalu baris 48 px: Tulisan (jumlah kata), Perasaan (kata terpilih, Lora miring `primary`), Energi, dan Kebiasaan ("2 dari 3", hanya bila ada kebiasaan). Yang terisi diberi centang coretan; yang belum diberi garis pendek `text-muted`, kalimat "belum diisi", dan tautan "Isi" yang melompat ke bagiannya. Tidak ada yang wajib kecuali satu kalimat tulisan (§7). Di laptop bagian ini tidak tampil, karena semuanya sudah terlihat di kolom kanan.

### 15.3 Uang: satu tombol catat (usulan 3)

Menggantikan tombol primary "Tambah pengeluaran", tombol sekunder "Tambah pemasukan", dan tautan "Dari screenshot atau struk" di §2 dan §14.3. Di halaman hanya ada satu tombol primary "Catat uang" (ikon Plus). Sheet "Catat uang" diawali kontrol segmen "Uang keluar | Uang masuk" (bawaannya keluar, jadi pengeluaran tetap satu ketukan), lalu form biasa yang kategorinya mengikuti jenis. Tautan "Dari screenshot atau struk" (ikon ScanText) ada tepat di bawah kontrol segmen dan membuka alur §8 "Isi dari screenshot". Judul sheet pengeluaran dan pemasukan baru: "Catat uang".

### 15.4 Mode malam versi 5 (usulan 4)

Semua bentuk versi 5 di mode malam memakai token malam §3 tanpa warna baru. Butir §14.8 "Mode malam versi 5 belum digambar" ditutup.

### 15.5 Memuat, gagal, dan kosong (usulan 5)

- **Memuat:** Hari Ini, Uang, Kebiasaan, Belajar, dan Progres punya bentuk memuat masing-masing yang meniru susunan layarnya (kepala layar, lembaran, baris), supaya isi tidak melompat saat tampil. Bidang diam `surface-muted` tanpa denyut, dan "Memuat…" untuk pembaca layar.
- **Gagal:** kartu polos rata tengah, ikon garis dalam lingkaran `primary-soft` 56 px, judul "Halaman ini belum bisa dibuka", kalimat "Yang sudah tersimpan tetap aman.", dan tombol sekunder "Coba lagi".
- **Progres kosong:** selama hari berskor belum cukup untuk persen (3 hari), kartu kosong memakai turus dan "2 dari 3 hari" sebagai hitungan menuju grafik. Ini pengecualian dari §14.6 butir 5 (turus untuk hitungan beruntun).

### 15.6 Masuk (usulan 6)

Masuk, Lupa password, dan Buat password baru memakai kartu polos radius 14 (§14.4), bukan lembaran binder. Butir §14.8 tentang Masuk ditutup. Di Masuk, tombol sekunder "Masuk dengan Google" ada paling atas, lalu pemisah "atau dengan email", lalu form email dan password dengan satu tombol primary. Onboarding tetap seperti sekarang.

### 15.7 Kebiasaan (usulan 7 sampai 9)

- **Pekan ini:** hanya di halaman Kebiasaan. Di bawah tiap baris ada tujuh tanda untuk tujuh hari terakhir sampai hari ini, masing-masing dengan nama hari pendek 12 px: centang coretan `primary` untuk hari yang dicentang, garis pendek `control` untuk yang terlewat, lingkaran titik-titik untuk hari ini yang belum dicentang. Satu label untuk pembaca layar per baris.
- **Kemarin terlewat:** bila sebuah kebiasaan kemarin terlewat, hari ini belum dicentang, dan streak-nya masih hidup, satu catatan tempel muncul di atas daftar "Centang hari ini": judul "Kemarin terlewat, tidak apa-apa", isi Lora miring "Centang {nama} hari ini, streak-nya tetap jalan." (beberapa kebiasaan disambung "dan"). Barisnya menulis "Kemarin terlewat" 14 `text-muted` di bawah nama, juga di Hari Ini. Tidak pernah muncul setelah streak putus.
- **Satu daftar:** bagian "Kelola" dihapus. Tiap baris di "Centang hari ini" mendapat tombol ikon titik tiga 44 px ("Atur {nama}") di kanan, terpisah dari area centang, yang membuka sheet "Ubah kebiasaan". Di sheet, di bawah tombol Simpan dan garis `rule`: tautan "Arsipkan kebiasaan" dengan kalimat "Hilang dari daftar, riwayat centangnya tetap tersimpan.", lalu konfirmasi di tempat "Ya, arsipkan" (sekunder) dan "Batal".

### 15.8 Belajar (usulan 10 sampai 12)

- **Review satu kartu:** lembaran "Review hari ini" menampilkan satu pertanyaan sekali waktu, dengan "1 dari 3" dan titik penanda di kepala bagian. Urutannya: jawab dari ingatan, "Lihat jawaban", nilai (Lupa, Ragu, Ingat), lalu "Lanjut" ke pertanyaan berikutnya; di pertanyaan terakhir tombolnya "Simpan review" dan semua penilaian disimpan sekaligus. Tautan "Sebelumnya" untuk kembali ke kartu sebelumnya. Menggantikan sesi review di §6 dan §8.
- **Penunjuk langkah:** di bawah judul tiap materi, tiga langkah "Tempel bahan", "Jelaskan", "Review" dengan lingkaran 32 px: selesai berisi centang coretan di `primary-soft`, langkah sekarang berisi angka di `primary` dan labelnya tebal, sisanya bertepi `control`. Diambil dari status materi.
- **Ringkasan dan lanjut:** setelah review tersimpan, lembaran "Review hari ini selesai" diawali hitungan Ingat, Ragu, dan Lupa, lalu "Muncul lagi" per tanggal. Bila materi lain masih menunggu review hari ini, di bawah lembaran ada tombol primary "Lanjut ke {judul}" dengan "{n} pertanyaan menunggu"; bila tidak ada, tautan "Kembali ke Belajar".

## 16. Uang: e-statement dan Analisa (disetujui user 2026-11-22)

Untuk PRD EXP-9 dan EXP-10. Arah Analisa dipilih user dari tiga arah di kanvas https://claude.ai/artifact/1mGgjfW3Y1gox1rG23o5rj (privat): **C, layar Analisa sendiri**. Bila kanvas dan teks ini berbeda, teks ini yang berlaku. Tidak ada token, font, bentuk coretan, atau wadah baru (§14.6).

### 16.1 Dari e-statement (EXP-9)

- **Pintu masuk.** Di sheet "Catat uang", tepat di bawah kontrol segmen, dua tautan sejajar (turun ke baris berikutnya bila sempit): "Dari screenshot atau struk" (ScanText) dan "Dari e-statement" (FileText). Keduanya tautan, tidak bersaing dengan "Simpan". Pemilih file menerima PDF, CSV, XLSX, dan XLS.
- **Akun gratis.** Mengetuk "Dari e-statement" tidak membuka pemilih file; sheet berganti judul "Dari e-statement" dan berisi satu kalimat 16 ("Baca e-statement ada di Premium. Mutasi dari PDF, CSV, atau Excel bankmu jadi daftar transaksi yang tinggal dicentang."), tombol soft "Lihat Premium" ke Paket, dan tautan "Isi manual".
- **Membaca.** Judul "Dari e-statement", status 16 dengan progres sungguhan ("Membuka file…", "Membaca halaman 2 dari 5…", "Merapikan transaksinya…"), dua garis skeleton `surface-muted`, dan satu kalimat 14 `text-muted` bahwa file tidak diunggah dan hanya tulisannya yang dikirim dengan nomor rekening dan nama disamarkan.
- **PDF berpassword.** Kalimat "PDF ini dikunci password.", input password berlabel "Password PDF" (16 px, `autocomplete="off"`), tombol primary "Buka", dan tautan "Pilih file lain". Password salah: "Password-nya belum cocok." di baris status. Password tidak disimpan di mana pun.
- **Cek hasil.** Judul "Cek hasil e-statement". Kotak `surface-muted` radius 12 berisi "38 transaksi terbaca. Centang yang mau disimpan.", ditambah bila perlu "3 sepertinya sudah tercatat, tidak dicentang.", "2 lebih dari setahun lalu, dilewati.", atau "Sebagian isi file belum terbaca, jadi mungkin ada yang terlewat." Di bawahnya tautan kecil "Centang semua" atau "Kosongkan centang". Lalu daftar baris minimal 56 px bergaris `rule`: kotak centang 22 px radius 6 (tepi `control`; tercentang berisi `primary` dengan ikon Check `primary-foreground`, penanda state kecil §2), catatan 16 (atau nama kategori bila tanpa catatan) satu baris terpotong, di bawahnya 14 `text-muted` "Sab, 15 Nov · Makan" dan "· Sudah tercatat" bila sama dengan catatan yang ada, nominal di kanan (pemasukan diberi "+"). Satu tombol primary "Simpan 35 transaksi" menempel di bawah sheet selama daftar digulir; tanpa centang tombolnya nonaktif dengan label "Pilih transaksinya dulu". Gagal membaca: kalimat penyebab dan langkahnya, tombol sekunder "Pilih file lain", dan tautan "Isi manual".
- **Setelah simpan.** Sheet tertutup; baris status di bawah buku kas menulis "35 transaksi tersimpan." dan, bila sebagian besar transaksinya di bulan lain, tautan "Lihat Oktober 2026".

### 16.2 Analisa uang (EXP-10, arah C)

- **Di Uang.** Satu kartu polos yang seluruhnya tautan, tepat di bawah tombol "Catat uang" (di laptop: kolom kanan, di antara tombol dan Perkembangan), mengikuti baris menu Akun (§14.3): ikon ChartLine dalam lingkaran `primary-soft` 36 px, judul 16/600 "Analisa November", keterangan 14 `text-muted` berupa satu fakta yang dihitung server ("Makan paling besar, 37%"), chevron. Tidak tampil bila bulan itu belum punya pengeluaran.
- **Layar Analisa** (`/expenses/analysis`, lebar 640 px seperti Uang). Tautan kembali "Uang" seperti Paket, judul "Analisa uang", lalu berurutan:
  1. **Analisa AI (Premium, sudah ada).** Lembaran binder: kop "Bulan / November 2026" dan "Dibaca / sampai 22 November" (§14.3 Kop), paragraf analisa Lora 18 di garis buku **tanpa garis bawah coretan** (teks di garis buku sudah bergaris, §14.1 aturan 3), lalu catatan tempel "Untuk bulan depan" di dalam lembaran.
  2. **Analisa AI (Premium, belum ada).** Keadaan kosong §14.3: kartu polos rata tengah, ikon Stamp dalam lingkaran `primary-soft` 56 px, kalimat 16 `text-muted` "AI membaca angka dan catatan uangmu bulan ini, lalu menuliskan yang menonjol.", tombol primary "Analisa bulan ini" (satu-satunya primary di layar; saat berjalan "Menganalisa…").
  3. **Akun gratis.** Kartu polos yang sama dengan kalimat "Analisa AI ada di Premium. Grafiknya tetap bisa kamu pakai." dan tombol soft "Lihat Premium". Analisa yang sudah tersimpan tetap tampil seperti butir 1, tanpa tombol perbarui.
  4. **Laju pengeluaran.** Langsung di halaman dengan kepala bagian (info kanan "1–22 November"), kalimat 16 "**Rp 4.120.000** keluar sejauh ini." (bulan lampau: "keluar bulan itu."), kalimat 14 `text-muted` dengan garis bawah coretan pada selisihnya ("Rp 226.000 lebih banyak dari 1–22 Oktober"; "lebih sedikit"; "sama dengan"). Grafik garis §14.3: bulan ini garis `primary` 2,5 px dengan area 7%, bulan sebelumnya garis `rule-strong` 2 px, kisi putus-putus `border`, sumbu bawah `control`, titik hari ini dengan lingkaran coretan dan label "hari ini" Lora miring 14 `primary` (hanya bulan berjalan). Legenda teks dan tabel tersembunyi wajib karena garis bulan lalu berkontras rendah.
  5. **Ke mana uangmu pergi.** Kepala bagian (info kanan total keluar), baris 56 px bergaris `rule`: nama kategori dan nominal, di bawahnya batang track `surface-muted` isi `primary` selebar persennya dari total, persen 14 `text-muted` di kanan. Satu tinta untuk semua kategori; tanpa warna per kategori.
  6. **Perbarui.** Di bawah semuanya, untuk Premium yang sudah punya analisa: tombol sekunder "Perbarui analisa" (ikon RefreshCw) dan kalimat 14 `text-muted` "Dibaca AI dari catatanmu, 22 November 14.05". Bila sudah diperbarui hari ini, tombolnya nonaktif dengan label "Bisa diperbarui lagi besok".
- **Kosong.** Bulan tanpa pengeluaran: keadaan kosong §14.3 dengan ikon ChartLine, "Belum ada pengeluaran di November 2026.", dan tautan "Kembali ke Uang".
- **Memuat.** Bentuk memuat meniru susunan layar (§15.5): judul, lembaran, kepala bagian, dan baris.

## 17. Tujuan (disetujui user 2026-11-29)

Untuk PRD GOAL. Dari tiga arah di kanvas https://claude.ai/artifact/FHBtfbXEfPGLs8aHijVA4h (privat), user memilih rekomendasi: **arah B** (baris tujuan ringkas di halaman Kebiasaan, detail di halaman tujuan sendiri) **ditambah blok tujuan dari arah A** di dalam lembaran analisa Hari Ini, dengan label menu tetap "Kebiasaan". Catatan tempel yang digeser (A) dan tujuan di halaman menulis (C) tidak dipakai. Bila kanvas dan teks ini berbeda, teks ini yang berlaku; angka di kanvas hanya contoh. Tidak ada token, font, bentuk coretan, atau wadah baru (§14.6).

### 17.1 Tujuan & Kebiasaan (`/habits`)

- **Kepala layar.** Baris tanggal 14 `text-muted`, judul "Tujuan & Kebiasaan" 28/700, kalimat 16 `text-muted` "Tujuan besar, langkah kecil tiap hari." Label menu bawah dan header tetap "Kebiasaan".
- **Bagian Tujuan.** Langsung di halaman dengan kepala bagian "Tujuan" (info kanan "2 tujuan"), di atas lembaran "Centang hari ini". Fokus layar tetap daftar centang (§2), jadi bagian ini sengaja ringkas. Tiap tujuan aktif satu baris tautan bergaris `rule`, padding 14 px: judul 16/600 dengan persen 14 `text-muted` `tabular-nums` di kanan; di bawahnya batang 6 px (track `surface-muted`, isi `primary`, bulat penuh) selebar kolom; lalu keterangan 14 `text-muted` "35 hari bergerak", ditambah ", 2 langkah naik hari ini" bila ada; chevron `text-muted` di kanan baris. Tujuan tercapai: keterangan "Tercapai 3 Mei". Di bawah daftar, tautan "Tujuan baru" dengan ikon Plus.
- **Kosong.** Keadaan kosong §14.3: kartu polos rata tengah, ikon `Target` dalam lingkaran `primary-soft` 56 px, judul "Belum ada tujuan" 16/700, kalimat 16 `text-muted` "Tulis satu hal besar yang sedang kamu kejar. Analisa harian akan mencatat tiap langkahmu ke sana.", tombol soft "Tulis tujuanmu". Lembaran "Centang hari ini" tetap di bawahnya.
- **Batas gratis.** Di tempat tautan "Tujuan baru": teks 14 "Paket gratis memuat 1 tujuan aktif. Tujuan lebih banyak ada di Premium." dan tautan "Lihat paket" (§6 Batas premium; angka mengikuti `src/config/plans.ts`).
- **Kebiasaan yang terkait tujuan** tidak diberi tanda di halaman ini. Kaitannya terlihat dan dipilih di halaman tujuan (§17.2, "Kaitkan kebiasaan").

### 17.2 Halaman tujuan (`/habits/goals/[id]`)

Lebar 640 px seperti Kebiasaan, item menu Kebiasaan tetap aktif. Berurutan:
1. Tautan kembali "Tujuan & Kebiasaan" (ChevronLeft), judul layar = judul tujuan 28/700, baris 14 `text-muted` "Sejak 12 Oktober, target Juni 2027" (tanpa target: "Sejak 12 Oktober").
2. **Angka fokus**: persen 44/700 `primary`, kalimat 14 `text-muted` "35 hari bergerak dari 49 hari sejak mulai" dengan garis bawah coretan di "35 hari bergerak", lalu batang 6 px selebar kolom. Tujuan tercapai: kalimatnya "Tercapai 3 Mei, setelah 52 hari bergerak".
3. **Catatan tempel** "Kenapa ini penting" berisi alasan dalam Lora miring 18; tidak tampil bila alasan kosong.
4. **Langkah**: kepala bagian (info "1 dari 5 selesai"), baris 56 px bergaris `rule`. Kiri kotak 26 px seperti kebiasaan (centang coretan bila selesai). Judul 16; langkah berhitungan diberi batang 140 px di bawah judul dan angka "2 dari 3" 14 `text-muted` di kanan; keterangan 14 `text-muted` "Naik hari ini" atau "Selesai 3 November" bila ada. Ketuk langkah centang untuk mencentang atau membatalkan. Ketuk langkah berhitungan untuk membuka sheet "Ubah langkah": judul langkah, angka besar di tengah dengan tombol − dan + 44 px bertepi `control`, "dari 20" 14 `text-muted`, satu tombol primary "Simpan".
5. **Kebiasaan pendukung**: kepala bagian (info "1 kebiasaan"), baris kebiasaan tanpa kotak centang (nama 16, identitas Lora miring 14 `text-muted`, turus dan "12 hari" di kanan), lalu tautan "Kaitkan kebiasaan" (ikon Plus) yang membuka sheet "Kaitkan kebiasaan" berisi daftar kebiasaan aktif sebagai pilihan centang dan satu tombol primary "Simpan". Tanpa kebiasaan aktif: kalimat 14 `text-muted` "Belum ada kebiasaan aktif untuk dikaitkan."
6. **Jejak**: kepala bagian (info "35 hari"). Tiap hari bergerak satu baris tautan ke Riwayat tanggal itu, padding 12 px: tanggal 14/600 `text` ("Minggu, 29 November"), kalimat bukti 16, lalu kemajuan yang ditandai 14 `text-muted` ("Portofolio jadi 2 dari 3, lamaran jadi 9 dari 20"). Usulan yang belum ditandai dan masih berlaku menampilkan tombol soft kecil 44 px "Tandai" di kanan baris (di luar area tautan). Lima terbaru, lalu tautan "Lihat semua jejak". Belum ada jejak: kalimat 14 `text-muted` "Hari pertama yang menggerakkan tujuan ini akan tercatat di sini setelah kamu menganalisa hari."
7. Tombol sekunder "Ubah tujuan" selebar kolom, lalu tautan kecil `text-muted` "Arsipkan tujuan" di tengah. Arsip memakai konfirmasi di tempat seperti arsip kebiasaan (§15.7): kalimat "Hilang dari daftar dan dari analisa. Langkah dan jejaknya tetap tersimpan.", tombol sekunder "Ya, arsipkan", dan tautan "Batal".

Tidak ada tombol primary di halaman ini, kecuali di dalam sheet.

### 17.3 Tujuan baru dan ubah tujuan

`/habits/goals/new`; ubah tujuan memakai form yang sama dengan judul "Ubah tujuan" dan isian terisi. Lebar 640 px.
- Tautan kembali "Tujuan & Kebiasaan", judul "Tujuan baru" 28/700, kalimat 16 `text-muted` "Satu hal besar, lalu langkah-langkah ke sana."
- Label terlihat 14/600. "Tujuanmu" dan "Kenapa ini penting buatmu?" berupa textarea Lora 18 `primary` bergaris dengan garis bawah `control`, sama dengan Form materi (§6, komponen `LinedTextarea`), minimal 2 baris supaya tinggi sentuhnya lewat 44 px, dan tumbuh mengikuti isi. Form ada di kartu polos seperti Materi baru. "Target waktu" dengan keterangan "(boleh kosong)" 14 `text-muted` berupa input bulan biasa (Plus Jakarta Sans, tinggi 52).
- **Langkah ke sana**: kepala bagian dengan info kanan "Hitungan". Tiap baris minimal 56 px bergaris `rule`: teks langkah 16 yang turun baris (bukan terpotong), dan di kanan kolom hitungan 64 px (input angka, radius 12, tepi `control`, rata tengah, "–" bila kosong), keduanya berlabel untuk pembaca layar ("Langkah 2", "Hitungan langkah 2"). Placeholder baris pertama "Contoh: kirim 20 lamaran". Di bawahnya tautan "Tambah langkah" (ikon Plus), sampai 10 langkah.
- **"Bantu susun langkahnya"**: tombol soft selebar kolom dengan ikon `ListChecks`, hanya selama belum ada langkah yang diisi. Saat berjalan: label "Menyusun…" nonaktif dan baris status 14 `text-muted` "Sedang menyusun langkah dari tujuanmu…". Setelah berhasil: tombol hilang, kotak `surface-muted` radius 12 berisi kalimat 14 "Disusun AI dari tujuan dan alasanmu. Ubah, hapus, atau tambah sendiri.", lalu langkah terisi. Gagal: kalimat "Langkahnya belum bisa disusun. Coba lagi, atau tulis sendiri." dan tombol sekunder "Coba lagi". Krisis: teks tetap §9 di tempat itu.
- Satu tombol primary "Simpan tujuan" (ubah: "Simpan") selebar kolom di bawah. Kesalahan isian ditulis di bawah field yang bersangkutan.

### 17.4 Hari Ini: Tujuanmu hari ini

- Di dalam lembaran hasil analisa (§14.3 Hasil analisa), **setelah alasan skor dan sebelum garis ganda teks analisa**, dibuka garis ganda `rule-strong` yang menembus tepi lembaran. Hanya tampil bila ada tujuan yang bergerak; tidak tampil di mode krisis. Hasil analisa tetap satu lembar.
- Judul 14/700 `text` "Tujuanmu hari ini" tanpa ikon. Per tujuan: judul 16/600 dan persen 14 `text-muted` di kanan, lalu kalimat bukti dalam Lora 18 `primary` di garis buku.
- Tiap usulan satu baris minimal 56 px bergaris `rule` yang menembus tepi: judul langkah 16, keterangan 14 `text-muted` ("Jadi 2 dari 3, sebelumnya 1"; langkah centang "Selesai hari ini"), dan tombol soft kecil 44 px "Tandai" di kanan. Setelah ditandai: tombol diganti centang coretan dan "Tercatat" 14/600 `primary`, keterangan "2 dari 3", dan persen tujuan di atasnya ikut berubah.
- Di bawah usulan satu kalimat 14 `text-muted` dengan `aria-live="polite"`: "Kalau dua-duanya ditandai, tujuan ini naik dari 33% ke 42%." (satu usulan: "Kalau ditandai, …"; sebagian: "Tandai satu lagi, tujuan ini jadi 42%."; semua: "Tercatat. Tujuan ini sekarang 42%."). Angkanya dari `progress.ts`, bukan dari AI.
- Tujuan yang bergerak tanpa usulan hanya menampilkan judul, persen, dan buktinya.
- Tanpa garis bawah coretan di blok ini (§14.1 aturan 3: coretan hari itu sudah di kalimat delta). Laptop: tetap di lembaran kolom kiri (§15.1).

### 17.5 Memuat dan gagal

Bentuk memuat Kebiasaan ditambah kepala bagian dan dua baris tujuan; halaman tujuan punya bentuk memuat sendiri (kepala, angka, catatan, baris) seperti §15.5. Gagal memuat memakai pola §15.5. "Tandai" yang gagal menulis "Belum tersimpan. Coba lagi." 14 di baris itu dan tombolnya kembali bisa diketuk.

### 17.6 Resolusi tahunan (PRD GOAL-12, keputusan user 2026-12-09)

Perluasan kecil dari §17.1 sampai §17.3. Tanpa token, font, komponen, atau wadah baru (§14.6).
- **Form.** Di atas "Target waktu", satu baris pilihan centang minimal 56 px bergaris `rule`, sama dengan pilihan di sheet "Kaitkan kebiasaan": label 16 "Jadikan resolusi 2027". Saat dicentang, input bulan diganti kalimat 14 `text-muted` "Target Desember 2027".
- **Daftar.** Di bagian Tujuan, kelompok resolusi paling atas: label 14/600 `text` "Resolusi 2027", kalimat 14 `text-muted` "1 dari 3 tercapai, 47 hari bergerak" di bawahnya, lalu baris tujuan persis §17.1. Tujuan lain menyusul di bawah label 14/600 "Tujuan lain"; label ini hanya muncul bila ada resolusi. Info kanan kepala bagian tetap jumlah semua tujuan aktif.
- **Halaman tujuan.** Baris 14 `text-muted` di bawah judul: "Resolusi 2027, sejak 9 Desember".
- **Memuat dan gagal.** Mengikuti §17.5 tanpa perubahan.

## 18. Hutang & piutang (disetujui user 2026-12-05)

Untuk PRD EXP-11. Dari tiga arah di kanvas https://claude.ai/artifact/A6wB99azyUUvhqpbXDDhhh (privat, halaman "Wireframe alur"), user memilih rekomendasi: **arah B, layar sendiri** ("B aja, lanjut kerjain"). Pola yang sama dengan Analisa uang (§16.2): Uang hanya bertambah satu kartu, detail di layar sendiri. Tab di Uang (A) dan baris di buku kas dengan segmen "Pinjam" (C) tidak dipakai. Bila kanvas dan teks ini berbeda, teks ini yang berlaku; nama dan angka di kanvas hanya contoh. Tidak ada token, font, bentuk coretan, atau wadah baru (§14.6). Kata "piutang" untuk uang yang dipinjam orang dari user, "hutang" untuk yang user pinjam; judul fitur selalu "Hutang & piutang".

### 18.1 Di Uang

- **Kartu.** Satu kartu polos yang seluruhnya tautan, tepat di bawah kartu Analisa (di laptop: kolom kanan, di bawah Analisa, di atas Perkembangan), sama persis dengan kartu Analisa: ikon `ArrowRightLeft` dalam lingkaran `primary-soft` 36 px, judul 16/600 "Hutang & piutang", keterangan 14 `text-muted` paling banyak dua baris: "Belum kembali Rp 450.000" dan "Belum kamu bayar Rp 600.000" (baris yang nol tidak tampil). Tanpa yang belum lunas: "Semua sudah lunas" bila pernah ada, "Catat yang pinjam dan yang kamu pinjam" bila belum pernah. Akun gratis tanpa catatan: "Ada di Premium". Kartu tampil di semua bulan.
- **Catatan uang otomatis di buku kas.** Baris yang dibuat Hutang & piutang tetap di daftar hari seperti catatan lain, tetapi: ikon `ArrowRightLeft`, judul nama orangnya, keterangan nama kategorinya ("Bayar hutang", "Pinjaman kembali"), nominal di kanan seperti biasa. Barisnya tautan ke halaman hutang itu (§18.3), bukan pembuka sheet ubah.

### 18.2 Layar Hutang & piutang (`/expenses/debts`)

Lebar 640 px seperti Analisa uang, item menu Uang tetap aktif. Berurutan:
1. Tautan kembali "Uang" (ChevronLeft), judul "Hutang & piutang".
2. **Ringkasan** di lembaran binder: label 14 `text-muted` "Orang pinjam ke kamu, belum kembali", rupiah 36/700 `primary` dengan garis bawah coretan, "dari 2 orang" 14 `text-muted`; lalu garis ganda `rule-strong` menembus tepi, label "Kamu pinjam ke orang, belum lunas", rupiah 20/700 `text` tanpa coretan, "ke 1 orang". Jumlah orang dihitung dari nama yang berbeda.
3. Satu tombol primary "Catat hutang" (ikon Plus) selebar kolom.
4. **Daftar** di lembaran binder kedua: kepala bagian "Orang pinjam ke kamu" (info jumlah), lalu "Kamu pinjam ke orang". Bagian tanpa isi tidak tampil. Baris tautan minimal 56 px bergaris `rule`: nama 16/600, keterangan 14 `text-muted`, sisa di kanan `tabular-nums`. Urutan: yang punya jatuh tempo, terdekat dulu; lalu yang terbaru. Keterangan: "Lewat 3 hari dari jatuh tempo", "Jatuh tempo hari ini", atau gabungan "Sisa dari Rp 500.000 · tempo 10 Des · 2 kali bayar" (bagian yang tidak ada dilewati; tanpa ketiganya "Sejak 12 Nov"). Tanpa warna merah untuk yang lewat (§2, §12).
5. **Sudah lunas** dilipat: tautan "Sudah lunas (4)" dengan ChevronDown; dibuka menjadi "Sembunyikan yang lunas" (ChevronUp) dan baris nama 16 (bukan tebal), "Lunas 20 November" atau "Kamu bayar lunas 8 November", nominal awal di kanan. Yang lunas terbaru dulu.

- **Kosong (Premium).** Keadaan kosong §14.3 dengan ikon `ArrowRightLeft`, judul 16/700 "Belum ada hutang atau piutang", kalimat "Catat uang yang dipinjam orang darimu, atau yang kamu pinjam. Cicilannya ikut dihitung ke sisa uangmu.", tombol primary "Catat hutang".
- **Akun gratis tanpa catatan.** Keadaan kosong yang sama dengan judul "Ada di Premium", kalimat "Catat siapa yang pinjam ke kamu dan yang kamu pinjam, lalu cicil sampai lunas. Sisa uangmu ikut menghitungnya.", tombol soft "Lihat Premium".
- **Premium berakhir (SUB-3).** Ringkasan dan daftar tetap tampil; tombol "Catat hutang" diganti kotak `surface-muted` radius 12 berisi "Premium-mu sudah berakhir. Yang sudah tercatat tetap bisa kamu cicil sampai lunas, tapi untuk mencatat yang baru perlu Premium lagi." dan tautan "Lihat paket".

### 18.3 Halaman satu hutang (`/expenses/debts/[id]`)

1. Tautan kembali "Hutang & piutang", judul = nama orang 28/700, baris 14 `text-muted` "Pinjam ke kamu sejak 12 November" atau "Kamu pinjam sejak 12 November".
2. **Angka fokus**: sisa 44/700 `primary` dengan garis bawah coretan, kalimat 14 `text-muted` "belum kembali, dari Rp 500.000" (hutang: "belum kamu bayar, dari …"), batang 6 px selebar kolom (track `surface-muted`, isi `primary`, `role="img"` dengan label "Sudah kembali 40 persen"), lalu "Rp 200.000 sudah kembali · jatuh tempo 10 Desember, 6 hari lagi" (hutang: "sudah kamu bayar"). Lunas: angka fokusnya kata "Lunas", kalimatnya "Kamis, 4 Desember. Rp 500.000 kembali semua dalam 3 kali bayar." (hutang: "kamu bayar lunas dalam …"), batang penuh.
3. **Catatan tempel** "Catatan" dengan isi Lora miring; tidak tampil bila catatan kosong.
4. **Riwayat**: kepala bagian (info "2 kali bayar"), baris 56 px bergaris `rule`, terbaru dulu: "Kembali" (hutang: "Kamu bayar") dengan "Sel, 2 Des · masuk ke uang masuk" atau "· tidak dicatat di uang masuk", nominal di kanan (uang masuk diberi "+"). Baris paling bawah adalah pinjamannya sendiri: "Dipinjamkan" (hutang: "Pinjaman") dengan "· masuk ke uang keluar". Pembayaran bisa dihapus dari barisnya: ketuk baris membuka konfirmasi di tempat "Hapus pembayaran ini? Catatan uangnya ikut terhapus." dengan tombol sekunder bertepi `danger` "Ya, hapus" dan tautan "Batal".
5. Tombol primary "Catat pembayaran" (tidak tampil bila lunas), tombol sekunder "Ubah", lalu tautan kecil `danger` "Hapus piutang ini" (atau "hutang"). Konfirmasi di tempat: "Hapus piutang Raka? Catatan uangnya ikut terhapus: Rp 500.000 keluar dan Rp 200.000 masuk." (bagian catatan uang hanya menyebut yang memang tercatat), tombol sekunder bertepi `danger` "Ya, hapus", tautan "Batal".

### 18.4 Sheet

- **Catat hutang.** Kontrol segmen "Orang pinjam ke kamu" | "Kamu pinjam ke orang" (bawaan yang pertama), lalu "Nama", "Nominal" (field rupiah Uang), "Tanggal" dan "Jatuh tempo (boleh kosong)" berdampingan (bertumpuk di bawah 400 px), "Catatan (boleh kosong)" Lora `primary`. Lalu kotak centang 22 px "Catat juga di uang keluar" (piutang) atau "di uang masuk" (hutang), menyala bawaan, dengan keterangan 14 `text-muted` yang mengikuti pilihan: "Sisa uang Desember berkurang Rp 500.000." / "bertambah" / "Sisa uang tidak berubah.", ditambah "Matikan untuk pinjaman lama yang uangnya sudah keluar sebelum kamu mencatat." (hutang: "sudah kamu terima"). Satu tombol primary "Simpan".
- **Catat pembayaran.** Baris 14 `text-muted` "Raka · sisa Rp 300.000", dua chip: "Lunas, Rp 300.000" dan "Sebagian". Lunas mengisi nominal dengan sisa; Sebagian mengosongkannya, dan di bawah field tampil "Paling banyak Rp 300.000." Lalu "Tanggal", kotak centang "Catat juga di uang masuk" (hutang: "uang keluar") dengan keterangan "Matikan kalau transfernya sudah tercatat, misalnya dari e-statement.", dan tombol primary "Simpan, Raka lunas" atau "Simpan pembayaran".
- **Ubah piutang / Ubah hutang.** Kotak `surface-muted` "Orang pinjam ke kamu · 12 November. Jenis dan tanggal tidak bisa diubah.", lalu "Nama", "Nominal" dengan keterangan "Paling sedikit Rp 200.000, yang sudah kembali." (bila sudah ada pembayaran) dan "Catatan uang keluarnya ikut berubah." (bila tercatat), "Jatuh tempo", "Catatan", tombol primary "Simpan".

### 18.5 Memuat dan gagal

Bentuk memuat meniru susunan layar (§15.5): kepala dengan tautan kembali, lembaran ringkasan, tombol, dan baris. Gagal memuat memakai pola §15.5. Kesalahan simpan ditulis di baris status sheet.

## 19. Rencana hari ini (disetujui user 2026-12-11)

Untuk PRD PLAN. Dari empat arah di kanvas https://claude.ai/artifact/Q1SXJa4HpUqdzZq21btqAU, user memilih **arah D, catatan tempel** ("oke D"). Syaratnya dari user: catatan "Rencana hari ini" tetap di atas, di bawah sapaan; tawaran dari kemarin ada di bawah catatan. A (bagian di atas lembaran), B (di kepala lembaran), dan C (di samping kebiasaan) tidak dipakai.

### 19.1 Catatan tempel berisi daftar centang (pengecualian §14.2)

Catatan tempel biasanya bukan tempat tombol. Untuk Rencana hari ini ada satu pengecualian, disetujui user: daftar centang dan "Tambah rencana" boleh berada di dalam catatan. Tombol lain (misalnya "Tambahkan" pada tawaran) tetap di luar catatan. Pengecualian ini tidak berlaku untuk catatan tempel lain.

### 19.2 Letak di Hari Ini

Urutan HP: sapaan, **catatan Rencana hari ini**, baris tawaran (bila ada), lembaran tulisan, Perasaanmu, Kebiasaan, tombol "Analisa hari ini". Laptop: kolom kiri sama (catatan, tawaran, lembaran); kolom kanan Perasaanmu, Kebiasaan, tombol.

### 19.3 Catatan

- Wadah `primary-soft`, radius 3, putar -1° di HP dan -0,5° di laptop (catatan lebar), selotip `rule` 48×15 di tengah atas (sama dengan catatan tempel §14.3). Seluruh catatan ikut miring.
- Kepala: "Rencana hari ini" 14/700 `primary` (judul `h2`), di kanan "1 dari 2 selesai" 14 `text-muted`. Kalimat ini dibuat kode, bukan AI.
- Baris: kotak centang 24 px radius 6 (tanda centang coretan tinta saat selesai) + judul Lora miring 18, satu baris tautan tujuan di bawahnya (ikon target 14 + "Lulus tepat waktu · Bab 3 selesai", 14 `text-muted`), tombol "Atur" (tiga titik) 44×44 di kanan. Seluruh baris bisa diketuk (tinggi minimal 56 px, `aria-pressed`), garis bawah `rule-strong`. Judul yang panjang boleh dua baris.
- "Tambah rencana": ikon Plus + teks 16/600 `primary`, tinggi minimal 48 px; membuka satu field "Tulis rencana" (maks 120 karakter) dengan tombol primary "Simpan" di dalam catatan. Setelah 3 rencana, baris ini hilang (tanpa kalimat larangan).
- **Kosong:** "Belum ada rencana untuk hari ini." Lora miring 18 `text-muted`, lalu "Tambah rencana".
- Mode gelap memakai token `primary-soft` dan `rule` gelap yang sudah ada; tidak ada warna baru.

### 19.4 Tawaran dari kemarin

Di bawah catatan, di luar catatan, tanpa judul kelompok, margin atas 14 px. Tiap tawaran satu baris minimal 60 px bergaris `rule`: label 14 `text-muted` di atas ("Belum sempat kemarin" untuk rencana yang belum selesai, "Saran dari analisa kemarin" untuk saran "Untuk besok"), judul 16 di bawahnya (saran memakai Lora miring `primary`), dan di kanan tombol soft pil 44 px "+ Tambahkan" (`aria-label` "Tambahkan ke rencana hari ini: {judul}"). Setelah diketuk, baris pindah ke catatan. Semua tawaran hilang bila catatan sudah berisi 3. Kata "Dari kemarin" dan "Ambil" tidak dipakai (ditolak user: tidak jelas dan terasa buatan AI).

### 19.5 Atur dan hasil analisa

- **Atur (tiga titik)** membuka sheet bawah "Ubah rencana": field "Rencana", kelompok radio "Bagian dari tujuan" dengan judul tujuan + persen dan langkahnya (radio 20 px di dalam label 52 px), pilihan "Tidak terkait", tombol primary "Simpan", tautan `danger` "Hapus rencana", tautan "Tutup".
- **Hasil analisa.** Satu baris "Rencana hari ini · 2 dari 3 selesai" di lembaran hasil, sebelum catatan "Untuk besok". Kalimatnya dibuat kode; AI hanya menulis kalimat naratif yang boleh menyebut rencana.

### 19.6 Memuat dan gagal

Memuat: catatan kosong dengan dua baris skeleton (§15.5). Gagal memuat atau menyimpan: baris status di dalam catatan "Rencana belum tersimpan. Coba lagi." dengan tautan "Coba lagi"; centang dikembalikan ke keadaan sebelumnya.

## 20. Belajar: deret catatan (disetujui user 2026-12-16)

Untuk PRD LEARN dan READ, tanpa fitur baru. Dari tiga arah di kanvas https://claude.ai/artifact/1RpazYP1BWgkbEcSPRrgcW, user memilih **arah C, deret catatan** ("C bagus kerjakan aja"). A (kartu pertama di lembaran) dan B (tangga ingatan) tidak dipakai.

### 20.1 Review hari ini

- Kepala bagian "Review hari ini" dengan total di kanan ("5 pertanyaan"). Tidak lagi di lembaran binder.
- Satu catatan tempel per materi yang punya pertanyaan jatuh tempo, urut seperti Materimu. Catatan adalah pilihan (radio sungguhan di dalam label), sama dengan pilihan paket (§14.6 langkah 4). Isi catatan: judul Lora miring 20 `primary` (dua baris), "3 pertanyaan" 34/700, "Jarak sekarang 3 hari" 14 `text-muted` (jarak dari langkah terendah yang jatuh tempo), lalu garis `rule-strong` dan pertanyaan pertama sesi, Lora 16, paling banyak tiga baris. Jawaban tidak pernah dikirim ke layar.
- HP: deret digeser ke samping dengan snap, catatan 262 px, titik posisi di bawah bila lebih dari satu. Dari 768 px: kisi. Dari 1024 px: kisi tiga kolom, tombol di kolom ketiga.
- Satu tombol primary "Review {judul}" mengikuti catatan terpilih, ke `/learn/{id}#review`. Jumlah pertanyaan tidak diulang di tombol, karena sudah besar di catatan.
- Di laptop, di bawah tombol, satu kalimat dari kode: "Besok ada 3 lagi dari 2 materi." atau "Jumat, 18 Desember ada 2 lagi dari Sejarah Majapahit.". Di HP tidak tampil.
- Catatan terpilih diberi cincin `primary` dari 768 px. Catatan lain tidak dipudarkan, supaya teksnya tetap lolos kontras (beda dari kanvas).

### 20.2 Materimu

Tiap baris diakhiri tiga titik langkah 20 px (tempel bahan, jelaskan, review) menggantikan chevron: langkah selesai berupa centang coretan di `primary-soft`, langkah sekarang berupa angka di lingkaran `primary`, langkah di depan berupa cincin `control`. Untuk pembaca layar: ", langkah 2 dari 3: Jelaskan" atau ", tiga langkah selesai". Langkahnya sama dengan yang tampil besar di halaman materi (§15.8).

### 20.3 Ruang baca

Buku yang terakhir dibuka tampil sebagai kartu polos "Lanjut baca": ikon `Library` di lingkaran `primary-soft`, judul 16/600, "EPUB · 34%" 14 `text-muted`, chevron. Buku itu tidak diulang di daftar di bawahnya. Kanvas menulis "Hlm 132 dari 216", tetapi nomor halaman tidak disimpan, jadi yang tampil format dan persen.

### 20.4 Laptop, memuat, kosong

- Dari 1024 px: bingkai 1040 px (§15). Deret catatan selebar bingkai; di bawahnya Materimu (kiri) dan Ruang baca 340 px (kanan). Keadaan kosong Belajar tetap 640 px.
- Memuat: kepala, tiga bentuk catatan kosong, lalu dua kolom baris (§15.5).
- Tidak ada yang jatuh tempo: bagian Review hari ini tidak tampil, sama seperti sebelumnya.

## 21. Tanya diary-mu dan Laporan tahunan (2026-12-18)

Untuk PRD ASK dan REPORT-5 sampai REPORT-7. Permintaan user: "kerjakan Tanya diary-mu dengan full-text Postgres, laporan tahunan". Tidak ada kanvas tiga arah: susunannya diambil dari §14.6 dan dari pola yang sudah disetujui, tanpa warna, huruf, bentuk coretan, atau wadah baru. Menunggu cek visual user; bila tidak cocok, arahnya diganti lewat kanvas.

### 21.1 Tanya diary-mu di Riwayat

Tidak ada item menu baru (menu tetap lima, §5). Bagian ini ada di tab Riwayat, **di atas kalender**, karena yang ditanya adalah riwayat.

- Kepala bagian "Tanya diary-mu" (§14.3), info 14 `text-muted` di kanan: "Sisa 2 dari 3 hari ini". Habis: "Sudah 3 dari 3 hari ini".
- Satu field teks (input biasa Plus Jakarta Sans, 16 px, tinggi 52, radius 12, maksimal 300 karakter) dengan label terlihat "Pertanyaanmu" dan placeholder contoh ("Kapan terakhir aku olahraga?"). Di sampingnya, atau di bawahnya di 360 px, tombol sekunder "Tanya" 48 px. Tidak ada tombol primary di bagian ini: tombol primary tetap milik layar lain, dan Riwayat tidak punya satu pun (§2).
- Free: satu baris 14 `text-muted` di bawah field, "Yang dicari 30 hari terakhir. Premium mencari seluruh riwayat."
- Enter di field mengirim. Tidak ada kalimat petunjuk cara pakai.

### 21.2 Jawaban

Tampil di bawah field, di atas kalender, dan diganti saat pertanyaan berikutnya dijawab.

- **Memuat:** tombol "Mencari…" dan `aria-busy`; di bawah field dua baris skeleton (§15.5). Field tetap terisi.
- **Ada jawaban:** satu catatan tempel (§14.3, jawaban acuan menurut §14.6): judul 14/700 `primary` "Jawaban", isi Lora miring 18 `text`, teks biasa (tanpa HTML dan tanpa tautan buatan model). Di bawah catatan, di luar catatan, baris "Dari tulisan:" 14 `text-muted` dan tautan tanggal ("5 Des", "7 Des"), masing-masing target 44 px, yang membuka entri itu di bawah kalender (`/history?month=…&day=…#entri`). Tidak ada tombol di dalam catatan.
- **Tidak ditemukan:** teks 16 `text-muted` ("Aku tidak menemukannya di diary-mu."), tanpa catatan tempel dan tanpa sumber. Bila AI yang menolak (misalnya diminta mendiagnosis), kalimat dari AI tampil dengan bentuk yang sama.
- **Krisis:** seperti §9: `CrisisView` dengan teks tetap, tanpa catatan tempel dan tanpa sumber.
- **Gagal:** baris `role="alert"` 14 `danger` dengan kalimat dari server dan tautan "Coba lagi". Batas kuota harian dan jeda singkat memakai kalimat dari server; jeda singkat tidak menyalahkan kuota.
- **Kosong, belum ada entri:** field tetap ada; jawabannya "Aku tidak menemukannya di diary-mu." Tidak ada layar kosong terpisah.

### 21.3 Laporan tahunan di tab Laporan

- Laporan terbaru tetap satu lembaran binder dengan Kop "Laporan / Tahunan" dan "Periode / 2026". Angka rata-rata 44/700 `primary`, kalimat perbandingan "dibanding tahun sebelumnya" (hanya bila ada), tren Lora di garis buku, "Pola yang terlihat", "Kaitan antar bagian", lalu catatan tempel "Fokus tahun ini".
- Di bawah lembaran (bukan di atasnya, grafik tidak di kertas), kepala bagian "Tahunmu dalam angka" dan baris 56 px bergaris `rule`: "Hari menulis" dengan jumlahnya, "Bulan terbaik" dengan nama bulan dan rata-ratanya, "Resolusi" dengan "2 dari 3 tercapai" (baris ini hanya tampil bila tahun itu punya resolusi). Angkanya dari kode. Tidak ada grafik baru.
- Laporan tahunan lama di daftar "Laporan sebelumnya" memakai baris yang terbuka di tempat seperti yang lain, berlabel "Tahunan, rata-rata 61". Daftar diurutkan dari akhir periode terbaru; pada akhir yang sama (31 Desember) yang tahunan di atas yang bulanan. Jadi pada 1 sampai 3 Januari laporan tahunan menjadi lembaran terbaru, lalu turun satu baris saat laporan mingguan pertama tahun itu muncul. Laporan tahunan selalu ikut dimuat walau sudah lewat dari 30 laporan terakhir.
- Keadaan kosong tidak berubah.

### 21.4 Riwayat: hari lampau lebih lengkap (PRD DIARY-5)

Di bawah lembaran tulisan hari lampau, di luar lembaran, hanya bagian yang ada datanya:

- Kepala bagian "Hari itu", lalu baris 56 px bergaris `rule`: "Perasaan" dengan nilai "Baik · Segar" (mood dan energi, kata yang sama dengan Hari Ini; satu kata saja bila hanya satu yang diisi), dan satu baris per rencana (judul di kiri; "Selesai" 14 `text-muted` dengan centang coretan di kanan bila selesai, "Belum" bila tidak).
- Kepala bagian "Analisa hari itu", lalu ringkasan analisa 16 `text` apa adanya. Tanpa skor, tanpa cap, tanpa catatan tempel. Hari bertanda krisis tidak punya bagian ini.
- Hari ini tidak memakai bagian ini: tulisannya masih bisa diubah dan analisanya dibaca di Hari Ini.
- Tidak ada bagian sama sekali bila hari itu tidak punya data selain tulisannya.

## 22. Notifikasi (disetujui user 2026-12-19)

Untuk PRD NOTIF. User memilih arah C "garis hari" dari kanvas https://claude.ai/artifact/CNX3EY3WXt5ivzzG1oWXRj. Layar ini pengaturan, jadi tanpa lembaran binder dan tanpa garis buku (§14.6).

### 22.1 Layar Notifikasi (`/settings/notifications`)

- Tautan kembali "Akun" seperti Paket dan WhatsApp, judul "Notifikasi", kalimat "Tiga macam kabar, di jam yang tetap." Kanvas menulis "Paling banyak tiga kabar sehari"; diganti karena Senin bisa empat (laporan, rencana, menulis, analisa).
- Kepala bagian "Dalam sehari", nama zona ("WIB") 14 `text-muted` di kanan.
- **Garis hari**, fokus layar: tiga baris berurutan menurut jam. Tiap baris: jam 16/700 `primary` (kolom 46 px, angka tabular), titik 12 px `primary` di atas garis tegak 2 px `rule-strong` yang menghubungkan ketiganya, judul 16/600 dan keterangan 14 `text-muted`, lalu sakelar di kanan. Seluruh baris adalah target sentuh sakelarnya. Sakelar mati: jam dan titiknya `text-muted`.

  | Jam | Judul | Keterangan |
  | --- | --- | --- |
  | 07.00 | Rencana pagi | Kalau rencana hari ini masih kosong |
  | 20.00 | Menulis malam | Kalau hari ini belum ada tulisan |
  | 22.00 | Hasil siap | Begitu analisa harimu selesai. Laporan datang Senin pagi. |

  Analisa otomatis 22.00 hanya dibuat untuk akun yang menghubungkan WhatsApp (PRD §6). Tanpa itu, baris terakhir menulis "Senin" dan "Jam 07.00, begitu laporan mingguanmu jadi."
- Di bawahnya tautan "Matikan di perangkat ini". Tidak ada tombol primary saat notifikasi sudah nyala.
- Sakelar berlaku untuk semua perangkat akun itu; "Matikan di perangkat ini" hanya untuk browser yang sedang dipakai. Sakelar yang gagal disimpan kembali ke posisi semula, dengan kalimat `role="status"` di bawah daftar.

### 22.2 Belum nyala dan tidak bisa dipakai

Pola keadaan kosong (§14.3): kartu polos rata tengah, ikon dalam lingkaran `primary-soft` 56 px, judul 16/700, satu kalimat 16 `text-muted`.

| Keadaan | Ikon | Judul | Kalimat | Aksi |
| --- | --- | --- | --- | --- |
| Belum nyala | Bell | Biar nggak kelewat | Ajakan singkat di pagi dan malam hari, dan kabar saat analisamu jadi. Isi tulisanmu tidak pernah ikut tampil. | Primary "Nyalakan notifikasi" |
| iPhone atau iPad, belum dipasang | Smartphone | Pasang MyProgres dulu | Di iPhone dan iPad, notifikasi hanya jalan dari aplikasi yang dipasang di layar utama. Buka menu Bagikan, pilih Tambah ke Layar Utama, lalu buka MyProgres dari sana. | Tidak ada |
| Izin ditolak | BellOff | Notifikasi diblokir | Browser ini memblokir notifikasi dari MyProgres. Izinkan lewat pengaturan situs di browser, lalu buka lagi halaman ini. | Tidak ada |
| Browser tidak mendukung | BellOff | Belum bisa di browser ini | Browser ini tidak mendukung notifikasi. Coba buka MyProgres di Chrome, Edge, Firefox, atau Safari versi terbaru. | Tidak ada |
| Server belum dikonfigurasi | Bell | Segera dibuka | Notifikasi sedang disiapkan. | Tidak ada |

Kalau notifikasi sudah nyala di perangkat lain, kartu "Belum nyala" menambah satu baris 14 `text-muted`: "Sudah nyala di 1 perangkat lain." Selama browser diperiksa, tempatnya diisi bentuk abu-abu (§15.5). Gagal menyalakan: kalimat `role="status"` di bawah tombol, tombolnya tetap ada.

### 22.3 Di Akun dan di layar kunci

- Grup "Pengaturan" di Akun mendapat baris "Notifikasi" (ikon Bell) dengan nilai "Mati", "1 perangkat", atau "Segera dibuka".
- Teks notifikasi tetap di kode (NOTIF-4): "Mau fokus ke apa hari ini?", "Gimana harimu?", "Analisa harimu sudah jadi", "Laporanmu sudah jadi", masing-masing dengan satu kalimat pendek. Tanpa emoji, tanpa nama, tanpa angka.
- Notifikasi jenis yang sama menggantikan yang lama, tidak menumpuk.

## 23. Afiliasi (disetujui user 2026-12-19)

Untuk PRD AFF. User memilih arah B "tautan dulu" dari kanvas yang sama. Yang perlu diingat di layar ini adalah tautannya, jadi tautan itulah yang memakai catatan tempel (§14.6).

### 23.1 Layar Afiliasi (`/settings/affiliate`)

Berurutan dari atas:

1. Tautan kembali "Akun", judul "Afiliasi", kalimat "Ajak temanmu. Tiap kali mereka bayar Premium, 20% untukmu." Angka persen dari `src/config/affiliate.ts`.
2. **Catatan tempel "Tautanmu"**, fokus layar: tautan dalam Lora miring 18 `text`, dipatahkan di mana saja bila tidak muat.
3. Tombol primary "Salin tautan" (ikon Copy). Setelah berhasil, tulisannya "Tersalin" (ikon Check) selama beberapa detik. Bila browser menolak menyalin, baris `role="status"` menulis "Belum tersalin. Tekan lama tautannya untuk menyalin."
4. Kepala bagian "Komisimu", info kanan "9 mendaftar, 4 premium". Tiga baris 56 px: "Bisa dicairkan", "Masih menunggu" (keterangan "Cair 14 hari setelah pembayaran"), "Sudah dibayar", masing-masing dengan rupiah 16/700 di kanan. Baris "Sedang diproses" (keterangan "Kami hubungi lewat emailmu") hanya tampil bila ada permintaan yang belum dibayar.
5. Tombol sekunder "Ajukan pencairan Rp 75.800" selebar kolom, hanya saat saldo yang bisa dicairkan mencapai minimum. Di bawah minimum, satu baris 14 `text-muted`: "Bisa dicairkan mulai Rp 50.000." Menekan tombol membuka sheet konfirmasi dengan jumlahnya dan satu tombol primary "Ajukan".
6. Kepala bagian "Komisi terbaru", info kanan "4 pembayaran". Baris 56 px: "Paket 6 bulan" 16/600, keterangan 14 `text-muted` "18 Des, bisa dicairkan 1 Jan" (atau "bisa dicairkan", "sedang diproses", "sudah dibayar", "dibatalkan"), rupiah di kanan. Paling banyak 20 baris. Komisi yang dibatalkan memakai `text-muted`.

Tidak pernah ada nama, email, atau tanggal daftar orang yang diajak.

### 23.2 Keadaan lain

- **Belum ikut:** kartu polos rata tengah dengan ikon Users, judul "Ajak teman, dapat 20%", kalimat "Kamu dapat tautan sendiri. Kalau temanmu mendaftar lewat situ lalu bayar Premium, 20% dari tiap pembayarannya jadi komisimu.", tombol primary "Jadi afiliator". Tanpa kalimat "Ajak temanmu…" di bawah judul, supaya tidak dobel.
- **Belum ada komisi:** tiga baris tetap tampil dengan Rp 0, bagian "Komisi terbaru" diganti satu baris 16 `text-muted` "Belum ada komisi. Yang pertama muncul di sini begitu temanmu bayar Premium."
- **Dijeda pengelola:** tautan dan tombol salin diganti kartu polos "Tautanmu sedang dijeda", "Akun baru dari tautan ini tidak dihitung untuk sementara. Komisi yang sudah ada tetap milikmu."
- **Memuat:** bentuk abu-abu sesuai susunan (§15.5). **Gagal:** layar gagal bersama (§15.5).

### 23.3 Di Akun

Grup "Langganan" mendapat baris "Afiliasi" (ikon Users) di bawah Paket, tanpa nilai.

## 24. Alat uang (2026-12-21)

Untuk PRD EXP-12 sampai EXP-16. User meminta langsung dibangun tanpa wireframe, jadi semua layar memakai ulang pola Hutang & piutang (§18): Uang bertambah satu kartu, detailnya di layar sendiri. Tidak ada token, font, atau bentuk baru. Penilaian akhir tetap di user.

### 24.1 Di Uang

- **Satu kartu, empat baris**, di bawah kartu Hutang & piutang. Bentuknya sama dengan grup menu Akun (§14.3, `src/components/menu-rows.tsx`): Dompet (`Wallet`), Target tabungan (`PiggyBank`), Transaksi rutin (`CalendarClock`), Kategori & budget (`Tags`). Tiap baris satu keterangan: gunanya selama belum dipakai, lalu satu angka yang penting ("Rp 1.150.000 di 2 dompet", "Laptop baru, 25%", "Kos, 5 Januari", "1 kategori lewat budget").
- **Form Catat uang:** kategori sendiri menyusul kategori bawaan sebagai chip dengan ikon `Tag`. Baris chip "Dompet" hanya tampil bila user punya dompet, dengan "Tanpa dompet" di ujungnya.
- **Buku kas:** nama dompet menyusul catatan di baris kedua ("makan siang · Tunai").

### 24.2 Dompet (`/expenses/wallets`)

Lembaran binder: "Total di semua dompet", rupiah 36/700 bergaris coretan, lalu baris tiap dompet; yang diarsipkan dilipat di bawahnya. Tombol primary "Tambah dompet", tombol sekunder "Pindah uang" bila ada dua dompet, lalu "Pindahan terakhir" (paling banyak 10). Saldo minus ditulis "−Rp 5.000" tanpa warna merah.

### 24.3 Target tabungan (`/expenses/savings` dan `/expenses/savings/[id]`)

Daftar: nama, persen, batang 6 px, "Rp 500.000 dari Rp 2.000.000", dan satu kalimat. Halaman satu target mengikuti §18.3: yang terkumpul 44/700 sebagai fokus, batang, kalimat, "Sisihkan uang" primary, "Ambil uang" sekunder, riwayat, lalu ubah, arsipkan, hapus.

### 24.4 Transaksi rutin (`/expenses/recurring`)

Dua bagian di satu lembaran: "Berjalan" dan "Berhenti". Baris: ikon kategori, catatannya (atau nama kategori), "Tiap tanggal 5 · berikutnya 5 Januari", nominal. Form memakai susunan Catat uang ditambah "Tiap bulan | Tiap minggu", "Mulai", dan "Sampai (boleh kosong)". Bila mulainya hari ini: "Yang pertama langsung tercatat hari ini."

### 24.5 Kategori & budget (`/expenses/categories`)

"Uang keluar" lalu "Uang masuk". Baris dengan budget mendapat batang 6 px `primary`; lewat budget ditulis "Lewat Rp 30.000 dari Rp 100.000" dengan warna batang yang sama. Ketuk baris untuk mengatur budget. Akun gratis melihat pengeluarannya per kategori dan satu kalimat bahwa kategori sendiri dan budgetnya ada di Premium.

### 24.6 Jatah penuh, memuat, gagal

Jatah gratis yang penuh mengganti tombol tambah dengan kotak `surface-muted` radius 12: "Paket gratis sampai 3 dompet." dan tautan "Lihat Premium". Memuat dan gagal mengikuti §15.5.

### 24.7 Cek hasil e-statement

Tiap baris mendapat tombol pensil 44 px. Mengetuknya membuka kategori dan catatan baris itu di tempat, satu baris sekaligus, dengan tombol soft "Selesai".
