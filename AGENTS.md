# PrintSpace

PrintSpace adalah ruang berbagi publik untuk kebutuhan cetak. Semua pengunjung memakai daftar yang sama, tanpa akun. Stack proyek mencakup SvelteKit, TypeScript, Tailwind CSS, pnpm, dan Vercel Blob.

## Struktur

- `src/routes/+page.svelte` dan `src/lib/components/` memuat daftar, unggah, pratinjau, dan dialog hapus. Terjemahan ada di `src/lib/i18n.ts`.
- `src/routes/api/files/` membaca daftar Blob per halaman. `src/routes/api/manage/` memeriksa izin, menerbitkan token unggah, dan menangani penghapusan.
- `src/lib/server/` menangani konfigurasi PIN dan akses Blob. `src/lib/files.ts` memuat aturan format, nama, retensi, dan pengelompokan Asia/Jakarta.
- `tests/` memuat tes Node dan skenario Chromium dengan respons penyimpanan tiruan.

## Perintah

Jalankan dari akar proyek dengan Node.js 26 dan pnpm 10.

```fish
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm format:check
pnpm test
pnpm exec playwright install chromium
pnpm test:browser
pnpm build
```

Jaga token permanen Blob serta PIN di environment server. Gunakan `.env.example` untuk mendokumentasikan variabel dan simpan nilai lokal di `.env.local` yang diabaikan Git. Pertahankan unggah langsung ke Blob dengan token terbatas dan retensi 30 hari. Operasi tulis pada build memerlukan aturan Vercel Firewall `printspace-write`. Laporkan integrasi live hanya setelah diuji dengan store dan deployment nyata. Perubahan akun, deploy, DNS, commit, dan push memerlukan izin pengguna.

## Debugging Brave

Periksa apakah sesi debugging masih aktif sebelum meminta izin. Gunakan ulang koneksi yang sama untuk seluruh pekerjaan browser, termasuk saat menunggu tindakan pengguna. Minta izin satu kali jika perlu membuka sesi baru, lalu pertahankan koneksi tersebut selama pekerjaan berlangsung.
