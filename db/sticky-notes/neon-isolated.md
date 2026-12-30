# Sticky Notes · Neon QA terisolasi

Hanya untuk operator berizin. Semua SQL di bawah adalah **rencana untuk ditinjau**. Menjalankan generator hanya menghasilkan teks. Pembuatan role, migrasi, pemberian izin, backup dan aktivasi membutuhkan otorisasi operator terpisah. Tidak ada koneksi saat build.

## Identitas dan syarat berhenti

Cocokkan [Neon Console](https://console.neon.tech/app/projects/billowing-sky-69853450/branches) dengan [pin server](../../lib/sticky-notes/qa-target.ts) sebelum setiap langkah. Gunakan satu branch schema-only yang masih aktif. Hentikan jika identitas, batas Free, masa berlaku atau akses minimal belum terbukti.

| Objek | Nilai |
|---|---|
| Project | `billowing-sky-69853450` |
| Branch tujuan | `portfolio-qa-isolated` • `br-steep-moon-bsu0un8s` |
| Parent, dilarang menjadi tujuan | `br-patient-boat-bsa50bc5` |
| Endpoint direct | `ep-aged-sea-bs38s2ea.c-7.ap-southeast-1.aws.neon.tech` |
| Endpoint pooled | `ep-aged-sea-bs38s2ea-pooler.c-7.ap-southeast-1.aws.neon.tech` |
| Database baru dan kosong | `sticky_notes_qa` |

Periksa branch dan endpoint melalui metadata resmi. Keduanya harus ada di project yang tepat. Endpoint harus menunjuk ke branch tujuan. Periksa juga tanggal kedaluwarsa di dashboard. Catatan operator menyebut 31 Desember 09.32 WIB. Jangan mengasumsikan masa berlaku diperpanjang. Backup memerlukan respons API yang mengonfirmasi `default=false`, `protected=false`, bukan primary, parent yang tepat, `init_source=schema-only` dan `expires_at` di masa depan. Jika kolom wajib tidak dikembalikan, hentikan. Nama berawalan preview saja tidak memberi izin. Pin baru memerlukan review kode.

## Transport dan rahasia

Driver `postgres@3.4.12` menggunakan SCRAM-SHA-256 tanpa dukungan SCRAM-SHA-256-PLUS. Runtime dan backup memerlukan port 5432, TLS minimal 1.2, SNI sesuai endpoint dan verifikasi rantai sertifikat serta hostname. Satu-satunya parameter URL yang didukung adalah `sslmode=require` atau `sslmode=verify-full`. Tanpa parameter, TLS ketat tetap digunakan. Nilai URL tidak diteruskan sebagai opsi SSL driver. Tolak parameter tak dikenal, duplikat, fragment, mode lemah dan semua bentuk `channel_binding`. Jika provider atau kebijakan memerlukan channel binding, **jangan menghapus parameter**. Tunggu driver yang mendukung kewajiban tersebut dan verifikasi ulang. Jangan memakai `NODE_TLS_REJECT_UNAUTHORIZED=0`.

Kelola koneksi melalui UI resmi. Jangan menempelkan rahasia dalam SQL, terminal, log, Git, tiket atau chat. Jangan gunakan variabel DATABASE_URL atau PORTFOLIO_*. Jangan mewariskan kredensial production. Untuk backup gunakan lingkungan operator privat sesuai [panduan pemulihan](preview-runbook.md), dengan metadata baca-saja dan rahasia backup terpisah. Bila belum ada kanal aman yang disetujui, tunda backup.

## Sebelum migrasi

1. Pastikan inspektur berwenang telah memeriksa isi branch, project, endpoint direct, waktu kedaluwarsa, batas biaya dan data sintetis. Login migrasi harus melalui TLS direct ke database di atas. Jangan mengandalkan marker SQL untuk mengidentifikasi provider.
2. Prasyarat yang harus disiapkan operator setelah izin eksplisit adalah database milik pemilik QA terpisah, tanpa grants PUBLIC untuk CONNECT, TEMP atau CREATE, serta schema public tanpa CREATE publik. Hanya role biasa tanpa superuser, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS atau keanggotaan lain. Periksa juga akses efektif lintas database pada branch tersebut. Hentikan jika wizard menambahkan hak admin. Jangan mengubah database lain.
3. `sticky_notes_qa_migrator` memerlukan CONNECT serta CREATE pada database ini selama bootstrap. `sticky_notes_qa` hanya memerlukan CONNECT sebelum bootstrap. `sticky_notes_backup` bersifat opsional dan terpisah, hanya CONNECT sebelum grant backup. Kedua role aplikasi tidak boleh memiliki objek. Tanpa login moderator untuk staging ini.
4. Setelah membuktikan identitas branch, administrator berwenang menetapkan parameter `studio.qa_branch` bernilai `br-steep-moon-bsu0un8s` di level **role dalam database sticky_notes_qa** untuk migrator, runtime dan backup bila dipakai. Jangan gunakan SET sesi. Periksa kembali di sesi baru. Rencana memeriksa `pg_db_role_setting`, koneksi TLS, marker sesi, hak role dan `neon.branch_id` jika disediakan server.
5. Review SHA saat ini, tiga migrasi dan generator. Buat keluaran di luar Git dari root worktree dengan Node 24. Jangan menyalurkan output ke klien SQL.

~~~sh
umask 077
out=$(mktemp -d)
for step in preflight bootstrap backup rollback
do
  node --import tsx scripts/notes/plan-neon-qa.ts "$step" br-steep-moon-bsu0un8s > "$out/$step.sql" || exit 1
done
~~~

## Eksekusi setelah izin terpisah

- Gunakan satu koneksi, satu berkas utuh, satu transaksi. Berhenti pada galat pertama. Jangan meneruskan dari tengah atau menjalankan perintah di luar transaksi. Jika editor tidak mendukungnya, hentikan. Login harus langsung sebagai migrator.
- `preflight.sql` hanya membaca dan diakhiri ROLLBACK. Wajib lulus sebelum melanjutkan. Schema lama atau data pengguna menghentikan bootstrap.
- `bootstrap.sql` memeriksa ulang target, membungkus migrasi 001–003 yang SHA-256-nya terkunci dan memberi akses runtime saja. Jangan menjalankan `grants-qa.sql` generik sesudahnya. Tidak ada seed pengunjung. Setelah berhasil, cabut CREATE database dari migrator melalui administrator QA.
- Verifikasi dua constraint GiST tervalidasi, cursor awal nol, notes dan recent_submissions kosong, kuota 3/20, 36/180 dan 60/600. Periksa [hak runtime](runtime-readonly.sql) dalam sesi baru login runtime direct serta pooled. Semua kolom wajib true. Jika fungsi lama, tabel kuota, modifikasi isi, DDL, akses lintas target atau marker tidak sesuai, jangan aktifkan.
- `backup.sql` hanya setelah persetujuan backup tersendiri. Role baca hanya boleh memilih notes dan allocator. Verifikasi metadata dan lakukan dry-run operator dahulu. Jangan memasukkan variabel backup ke Vercel.
- Gunakan [konfigurasi cabang Preview](preview-runbook.md) khusus `preview/sticky-notes-qa`. Opt-in harus memakai SHA yang benar-benar diaudit dan dibangun. Uji pada URL deployment unik terproteksi. API harus 404 sebelum aktivasi. Setelah izin aktivasi, mulai dengan GET viewport terbatas. Tulis satu note sintetis dan retry hanya bila uji tulis juga diizinkan. Tidak ada pengiriman email.

## Rollback

Jika terjadi kegagalan di tengah transaksi, lakukan ROLLBACK dan hentikan proses. Sesudah commit, blokir akses deployment terlebih dahulu, kembali ke preview tanpa ingress dan verifikasi API 404. Operator dapat menonaktifkan login aplikasi dan menghentikan sesi QA yang tersisa. Pertahankan marker sampai pencabutan izin selesai. Setelah verifikasi target ulang, jalankan `rollback.sql` sebagai migrator. Berkas ini mencabut grant runtime dan grant backup bila ada, mempertahankan data, schema, role dan cursor. Verifikasi tidak ada hak efektif tersisa dan batasi koneksi melalui administrator QA. Bila guard gagal, pertahankan blokir akses dan minta pemeriksaan operator. Jangan menghapus branch, melakukan restore ke Neon, mempromosikan deployment atau mengubah production.
