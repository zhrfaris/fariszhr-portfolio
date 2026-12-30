# Sticky Notes · Preview terisolasi dan pemulihan

Production selalu memakai mode lokal di Vercel. Perintah dalam dokumen ini untuk operator dengan izin QA. Jangan menjalankannya pada main, default, production, data pengunjung atau branch tanpa bukti isolasi. Tidak ada migrasi saat build. Kegagalan verifikasi harus menghentikan proses.

## 1. Periksa target sebelum koneksi

1. Verifikasi SHA yang ditinjau, identitas project Vercel, perlindungan Preview dan akses anonim yang ditolak. Periksa apakah kuota gratis cukup untuk branch, compute, transfer dan retensi. Catat waktu pemeriksaan dan batas umur branch.
2. Periksa project Neon, ID branch, nama, parent, endpoint dan status default, primary dan protected melalui konsol. Pastikan hanya data sintetis yang dapat dibuang berada di sana. Branch otomatis dari default bisa membawa data parent. Bila isi parent belum disetujui untuk QA, berhenti sebelum membuat Preview. Jangan menyimpulkan isolasi hanya karena label Preview.
3. Cocokkan nama host langsung dari metadata endpoint dengan `NOTES_QA_ENDPOINT` dan ID branch dengan `NOTES_QA_BRANCH`. Jangan salin URL, password, IP atau token ke tiket, log, repo, argumen CLI atau chat. Jangan memakai `PORTFOLIO_*` ataupun mewariskan kredensial produksi ke build atau runtime.
4. Jika belum ada database QA kosong atau akses operator berizin, berhenti di sini. Jangan mengubah main atau membuat resource secara otomatis. Migrasi Neon memerlukan persetujuan tersendiri dan tidak dijalankan oleh CLI latihan.

## 2. Persiapan schema dan backup sebelum perubahan

- Untuk database baru dan kosong, catat bukti kosong dan daftar role. Untuk database berisi data QA, tahan penulisan dan ambil snapshot terverifikasi sebelum upgrade. Catat kebijakan kuota terpisah. Jangan mencoba bootstrap pada schema yang sudah ada.
- Pada branch QA yang sudah diizinkan untuk migrasi manual, periksa ulang identitas endpoint dan role lewat koneksi direct terverifikasi TLS. Gunakan role migrator khusus tanpa superuser atau keanggotaan admin. Tinjau `migrations/001_hall.sql`, `002_submission_limits.sql`, `003_network_limits.sql` dan `grants-qa.sql`. Hanya terapkan versi yang belum ada, berurutan, dengan penghentian pada galat pertama. Setiap file mempunyai transaksi sendiri. Verifikasi tabel, indeks GiST, dua fungsi reservasi dan hak akses setelah tiap tahap.
- Runtime memakai database dan login `sticky_notes_qa`. Role `sticky_notes_backup` hanya boleh membaca notes dan allocator. Role moderator terpisah. Jangan gunakan login pemilik. Setelah verifikasi branch, operator berizin perlu menetapkan parameter role per database `studio.qa_branch` dengan nilai ID branch aktual untuk login runtime dan backup. Jangan menaruh penanda ini pada parent. Verifikasi `current_setting('studio.qa_branch', true)` dari sesi baru melalui koneksi pooled dan direct. Parameter ini pertahanan tambahan terhadap salah sasaran. Identitas cabang harus dibuktikan secara independen di Neon. Bila pooling tidak meneruskan penanda, hentikan pengujian.
- Untuk operator backup Neon, gunakan proses privat di luar Vercel. Sediakan `NOTES_OPERATOR_ENV=neon-preview`, `NOTES_QA_PROJECT`, `NOTES_QA_BRANCH`, `NOTES_QA_BRANCH_NAME` (awalan `preview/` atau `preview-`), `NOTES_QA_ENDPOINT`, `NOTES_NEON_READ_KEY` dan `NOTES_BACKUP_DATABASE_URL`. Berikan akses baca metadata minimum, URL direct khusus role backup di port 5432 dan TLS tervalidasi. Jangan longgarkan kebijakan channel binding. CLI menolak opsi yang tidak didukung. Tanpa metadata yang sesuai dari kedua GET Neon, hentikan sebelum SQL. Jangan memasukkan kunci operator ke runtime.
- Gunakan kunci acak khusus `NOTES_BACKUP_KEY` 32 byte dalam 64 karakter hex kecil. Simpan di tempat terpisah dari arsip dan kunci HMAC. Pilih nama file absolut baru `BACKUP_FILE` di direktori 0700 di luar seluruh repo. File snapshot 0600 terenkripsi AES-256-GCM. Periksa checksum salinan terenkripsi dan uji restore lokal sebelum mengandalkannya. File memuat pesan, nama, status termasuk tombstone, ID, waktu dan seluruh posisi serta cursor. Catat versi schema, ID sumber dan kebijakan kuota terpisah. Penanda anti-spam, kunci, role dan grants tidak disalin.

```sh
npm run --silent notes:archive -- backup "$BACKUP_FILE" --dry-run
npm run --silent notes:archive -- backup "$BACKUP_FILE" --confirm "$NOTES_QA_BRANCH"
```

## 3. Latihan PostgreSQL lokal

Gunakan dua cluster baru dengan TCP mati, direktori socket nyata berizin 0700 milik operator dan role login biasa tanpa privilege tinggi atau membership. Pakai proses terpisah dengan environment bersih untuk tiap cluster. Jangan mewarisi penanda deployment, mode storage aplikasi, URL umum atau target socket lain. `NODE_ENV=production` ditolak.

| Operasi | NOTES_OPERATOR_ENV | Database dan cluster_name | Socket |
|---|---|---|---|
| Bootstrap sumber dan backup | local-qa | sticky_notes_qa | NOTES_ADMIN_SOCKET |
| Bootstrap tujuan dan restore | local-restore | sticky_notes_restore | NOTES_RESTORE_SOCKET |

Siapkan role `sticky_notes_migrator` dengan CREATE pada database latihan kosong untuk bootstrap. Di sumber, siapkan login runtime, moderator dan backup. Di tujuan hanya gunakan `sticky_notes_recovery` untuk pemulihan. Cabut CREATE dari migrator setelah bootstrap. Skrip memilih grants sesuai target dan menyatukan seluruh bootstrap dalam satu transaksi. Dry run hanya membaca konfigurasi, role dan kondisi schema. Dry run restore mengautentikasi arsip lalu memeriksa bahwa tujuan kosong tanpa menjalankan insert.

Sumber lokal dengan `NOTES_OPERATOR_ENV=local-qa` dan hanya socket admin aktif

```sh
node --import tsx scripts/notes/migrate-qa.ts --dry-run
node --import tsx scripts/notes/migrate-qa.ts --confirm sticky_notes_qa
npm run --silent notes:archive -- backup "$BACKUP_FILE" --dry-run
npm run --silent notes:archive -- backup "$BACKUP_FILE" --confirm sticky_notes_qa
```

Tujuan lokal terpisah dengan `NOTES_OPERATOR_ENV=local-restore` dan hanya socket restore aktif

```sh
node --import tsx scripts/notes/migrate-qa.ts --dry-run
node --import tsx scripts/notes/migrate-qa.ts --confirm sticky_notes_restore
npm run --silent notes:archive -- restore "$BACKUP_FILE" --dry-run
npm run --silent notes:archive -- restore "$BACKUP_FILE" --confirm sticky_notes_restore
```

Cocokkan jumlah per status, kedua cursor, waktu mikrodetik, ID, posisi dan rotasi, serta riwayat moderasi sejak snapshot. Jangan menampilkan payload. Jangan restore ke database aktif. Bila terjadi kegagalan, biarkan transaksi melakukan rollback dan pertahankan arsip. Sebelum kembali ke aplikasi sebelumnya, tahan penulisan dan pastikan versi schema kompatibel. Migrasi 003 mempertahankan fungsi reservasi dua argumen untuk versi lama. Jangan membatalkan transaksi yang sudah commit dengan menghapus schema. Pemulihan layanan dari hasil latihan memerlukan keputusan terpisah.

## 4. Ingress Vercel setelah izin staging

Batasi secret hanya pada Git branch Preview yang ditentukan. Tidak ada fallback ke URL integrasi lain. Build statis hanya memilih mode dan tidak melakukan query. Runtime memeriksa endpoint dan penanda pada setiap transaksi Neon.

- `NOTES_INGRESS=vercel-direct-preview`, `NOTES_STORAGE_MODE=neon`, `NOTES_PREVIEW_SHA` berupa SHA penuh 40 digit yang telah diaudit, `NOTES_QA_BRANCH`, `NOTES_QA_ENDPOINT`, `NOTES_DATABASE_URL` pooled role QA dan `NOTES_SENDER_SECRET` khusus environment. Jangan gunakan kunci backup. Kedua pin dan URL harus mengarah ke endpoint yang telah diperiksa. Restart deployment jika konfigurasi berubah.
- Platform harus memasok `VERCEL=1`, `VERCEL_ENV=preview`, `VERCEL_TARGET_ENV=preview`, `VERCEL_GIT_COMMIT_REF=preview/sticky-notes-qa`, `VERCEL_GIT_COMMIT_SHA` yang sesuai serta `VERCEL_URL` unik. Hanya akses HTTPS melalui URL deployment langsung. Jangan gunakan alias, reverse proxy tambahan atau domain custom. Pastikan proteksi Vercel benar-benar berlaku sebelum mengaktifkan mode ini.
- Sesuai [header resmi Vercel](https://vercel.com/docs/headers/request-headers), ingress langsung menimpa X-Forwarded-For. Peer harus berupa satu alamat yang sama pada X-Vercel-Forwarded-For dan X-Forwarded-For. X-Real-IP harus konsisten jika tersedia. Forwarded, daftar, konflik atau nilai tidak valid menolak HEAD dan POST. POST wajib memiliki Origin yang sama. HEAD browser same-origin dapat tidak menyertakan Origin. Cookie memakai Secure, HttpOnly, SameSite Strict, masa berlaku satu jam. Referensi [system variables](https://vercel.com/docs/environment-variables/system-environment-variables) dan [Preview per branch](https://vercel.com/docs/environment-variables/manage-across-environments).
- QA aktual memerlukan jaringan independen, Wi-Fi bersama, IPv4 dan IPv6 /64. Verifikasi header buatan klien tidak dapat memindahkan kuota, batas browser 3/20, jaringan 36/180, global 60/600 per menit/jam, retry idempoten, 429 dan Retry-After. Periksa hanya counter agregat, tanpa IP mentah, cookie, pseudonim atau isi pesan. Verifikasi retensi log platform secara terpisah. Matikan akses bila sumber jaringan meragukan.
- Untuk rollback staging, hentikan pengiriman, nonaktifkan akses ke URL deployment yang lama, lalu gunakan deployment terverifikasi tanpa opt-in. Mengubah env saja tidak mencabut deployment terdahulu. Simpan snapshot dan status moderasi. Jangan melakukan push, aktivasi atau pemulihan produksi melalui prosedur ini.

## 5. Tes otomatis tanpa cloud

Jalankan sebagai akun biasa. `NOTES_TEST_PG_BIN` menunjuk direktori absolut berisi initdb, postgres dan pg_ctl. Tes operator membuat dua cluster sementara dan menghapus hanya direktori temuannya sendiri. Metadata Neon disimulasikan.

```sh
node --conditions=react-server --import tsx --test tests/notes/{ingress,operator,sender,storage}.integration.ts
```
