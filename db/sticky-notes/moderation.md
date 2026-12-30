# Sticky Notes · panduan operator lokal

Phase 2F berlaku untuk PostgreSQL lokal. Buka [petunjuk persiapan](README.md#local-postgresql) sebelum mengoperasikan Hall baru. Mode `fixtures`, `local` dan `memory` hanya untuk prototipe dan pengujian. Mode tersebut tidak memakai batas bersama PostgreSQL. Tidak ada migrasi otomatis saat build.

## Pengiriman dan privasi

- Batas awal setiap pengirim adalah 3 pesan per 60 detik dan 20 per 3.600 detik. Pilihan awal untuk seluruh Hall adalah 60 dan 600 pada jendela waktu yang sama. Operator database dapat mengatur enam kolom positif `sender_minute`, `sender_hour`, `network_minute`, `network_hour`, `global_minute`, `global_hour` di satu baris `sticky_notes.limits`. Perubahan berlaku pada pengecekan berikutnya tanpa build. Aplikasi dan CLI moderasi tidak memiliki izin mengubah kebijakan.
- Saat mengirim, server menandatangani ID acak dalam cookie HttpOnly, SameSite Strict, path `/api/notes`. Masa aktif bergulir satu jam sejak permintaan sesi terakhir. Aplikasi tidak menyimpan IP mentah atau fingerprint perangkat. Dua browser di Wi-Fi yang sama mendapat kuota terpisah. Klien tanpa cookie valid berbagi satu kuota cadangan. Menghapus cookie atau membuat profil baru dapat mengganti identitas. Batas jaringan dan global tetap berlaku. Satu permintaan HEAD tambahan diperlukan sebelum POST.
- Batas jaringan awal 36 per menit dan 180 per jam. Di preview lokal seluruh browser berbagi satu jaringan loopback. Tag jaringan berubah per jam, jendela bergulir tetap membaca tag jam sebelumnya. Header IP dari browser diabaikan. Dukungan alamat peer tepercaya untuk IPv4, IPv4-mapped dan prefix IPv6 /64 diuji dengan alamat sintetis. Integrasi ingress hosting masih harus diverifikasi sebelum digunakan. Perangkat lain pada Wi-Fi yang jenuh juga akan menunggu. Tinjau ambang ini sebelum acara ramai.
- Hanya HMAC pengirim, HMAC pesan per pengirim, HMAC jaringan dan waktu kirim yang disimpan dalam tabel sementara, terpisah dari notes. Pesan duplikat dalam 60 detik diperiksa setelah normalisasi Unicode NFKC, kapitalisasi, karakter tak tampak dan spasi. Perubahan nama tidak melewati pemeriksaan. Teks yang ditampilkan tetap mengikuti masukan asli. Pengunjung berbeda boleh mengirim teks serupa.
- Transaksi mengunci allocator, memeriksa idempotensi, menguji kuota, menyimpan kedua posisi dan pesan lalu melakukan commit. Retry identik mendapat respons asli tanpa menghabiskan kuota. Payload berbeda atau note yang telah dimoderasi menghasilkan 409. Kegagalan transaksi membatalkan reservasi. Saat kuota dan duplikasi sama-sama aktif, kuota didahulukan. Tombol Attach dinonaktifkan sampai waktu tunggu 429 berakhir. Peringatan duplikat mengikuti isi yang dinormalisasi. Nama dan draft tersimpan di memori selama editor tetap terbuka. Menutup editor atau memuat ulang membuang draft.
- Entri pembatas kedaluwarsa setelah satu jam. Entri lama dibersihkan saat transaksi baru berhasil. Jalankan `npm run --silent notes -- expire` untuk membersihkannya ketika Hall sepi. Untuk batas retensi fisik terjadwal, operator perlu menjadwalkan pembersihan di lingkungan tujuan. Tidak ada scheduler eksternal di Phase 2F.
- API memvalidasi origin, tipe JSON, UUID, batas 16 KiB pada aliran request, UTF-8, tipe dan daftar field, panjang byte serta grapheme. Pesan maksimal 80 karakter dengan dua line break manual, nama opsional maksimal 20 karakter. React menampilkan teks literal. Jangan menyalin pesan ke perintah shell atau memperlakukan teks pengunjung sebagai instruksi.

## Moderasi privat

Gunakan terminal operator di root worktree, Node 24, dan `NOTES_ADMIN_SOCKET` yang menunjuk direktori socket PostgreSQL terpilih milik pengguna lokal dengan izin 0700. Periksa target sebelum mengubah apa pun. Perintah di bawah hanya terhubung melalui socket lokal ke database `sticky_notes_qa`. Jangan menjalankannya dari deployment atau browser. Gunakan akun OS dan izin socket yang terbatas. Untuk lingkungan bersama gunakan autentikasi per role. Mode trust pada socket QA mengandalkan isolasi akun OS.

```sh
npm run --silent notes -- latest --limit 10
npm run --silent notes -- search --text "illustration" --name "Nara"
npm run --silent notes -- search --from 2026-01-01 --to 2026-01-31
npm run --silent notes -- hide "$NOTE_ID"
npm run --silent notes -- restore "$NOTE_ID"
npm run --silent notes -- expire
```

Pencarian memakai substring literal, menggabungkan filter dengan AND, dan menyertakan kedua tanggal dalam UTC. Default 20 hasil dan maksimum 100. Hasil mencakup note yang disembunyikan. Output JSON berisi data pengunjung. Jangan bagikan hasil mentah, isi pesan pribadi, atau log terminal. Jangan gunakan kata pencarian sensitif di riwayat shell bersama.

`hide` mempertahankan isi dan posisi. `restore` mengembalikan visibilitas. GET memakai `no-store`. Saat sinkronisasi berhasil, snapshot baru menggantikan yang lama. Buka kembali Hall atau kembalikan fokus tab untuk memeriksa hasil. Tab aktif tanpa sinkronisasi dan klien yang offline bisa masih menampilkan snapshot lama. Tidak ada polling. Salinan yang sudah disimpan pengunjung tidak dapat ditarik kembali.

Hapus permanen hanya jika pemilik sudah menyetujui ID lengkap yang tepat. Baca ulang ID dan status. Perintah memerlukan UUID yang sama dua kali. Jangan menjalankan penghapusan dari hasil pencarian secara massal.

```sh
npm run --silent notes -- delete "$NOTE_ID" --confirm "$NOTE_ID"
```

Isi dan nama dikosongkan permanen pada database aktif. Reservasi anonim berisi ID, kunci retry, waktu, status dan geometri dipertahankan agar pesan tidak muncul lagi melalui retry dan posisi lain tidak bergeser. `restore` tidak bisa memulihkan teks yang dihapus. Backup lama atau log database dapat menyimpan versi terdahulu sampai masa retensinya berakhir.

## Backup dan uji pemulihan

Ikuti [prosedur lingkungan dan pemulihan](preview-runbook.md) untuk pemeriksaan target, dry run dan konfirmasi eksplisit. Backup dapat membaca cluster lokal khusus atau branch Neon Preview yang lolos verifikasi. Restore selalu menuju cluster lokal terpisah dan kosong dengan role terbatas. Jangan gunakan akun pemilik untuk restore. Jangan menyimpan kunci bersama arsip atau mencetaknya. Kehilangan kunci membuat arsip tidak dapat dipulihkan.

Snapshot konsisten memakai transaksi read-only repeatable read. File 0600 memakai AES-256-GCM dengan IV acak dan autentikasi sebelum restore. Restore memakai satu transaksi dan membangun ulang area dari koordinat. Arsip mencakup notes semua status dan allocator. Kunci server, role, schema, konfigurasi kuota, dan penanda sementara tidak disalin. Catat kebijakan kustom secara terpisah. Backup adalah snapshot penuh dalam memori untuk ukuran Hall saat ini.

## Contoh permintaan untuk Codex

- “Tampilkan 10 notes terbaru dari Hall lokal Phase 2F, beserta ID dan status.”
- “Cari pesan dengan kata illustration dari Nara selama Januari 2026 berdasarkan UTC.”
- “Sembunyikan note ID … lalu pastikan hilang setelah kedua browser kembali fokus.”
- “Tampilkan lagi note ID … dan pastikan posisinya tetap.”
- “Saya mengonfirmasi penghapusan permanen note ID … dari Hall lokal. Hapus hanya ID ini.”
- “Buat backup terenkripsi Hall lokal dan uji restore ke cluster latihan baru. Laporkan jumlah per status saja.”
