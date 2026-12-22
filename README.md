# PrintSpace

PrintSpace adalah ruang publik untuk berbagi berkas ke tempat fotokopi. Pengunjung bisa mengunggah beberapa berkas, membuka pratinjau PDF, gambar, atau TXT, dan mengunduh berkas dari daftar yang sama tanpa akun. Daftar disusun dari unggahan terbaru dalam zona waktu Asia/Jakarta. Antarmuka mengikuti tema sistem dan menyimpan pilihan English atau Bahasa Indonesia di browser.

Aplikasi menggunakan SvelteKit, TypeScript, Tailwind CSS, pnpm, adapter Vercel, runtime Node.js 26, dan Vercel Blob. [Adapter Vercel SvelteKit](https://svelte.dev/docs/kit/adapter-vercel) · [Runtime Node.js Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)

## Pengembangan lokal

Siapkan Node.js 26 dan pnpm 10. Versi pnpm proyek tercantum di `package.json`.

```fish
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

Buka `http://localhost:5173`. Untuk mencoba alur penyimpanan nyata, salin token dari Public Blob store pengembangan ke `.env.local` dan isi variabel PIN. Jalankan ulang dev server setelah mengubahnya. Tanpa token, antarmuka tetap dapat dibuka dan menampilkan status konfigurasi penyimpanan. `pnpm dev` melewati Vercel Firewall untuk pengembangan lokal. `pnpm preview` dapat memeriksa build, dan operasi tulisnya hanya tersedia di lingkungan Vercel dengan Firewall yang berfungsi.

| Variabel server         | Nilai                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `BLOB_READ_WRITE_TOKEN` | Token read-write dari Public Vercel Blob store yang terhubung ke proyek.                                            |
| `ADMIN_PIN`             | Enam digit acak. Wajib untuk mengaktifkan operasi tulis. Dipakai untuk hapus dan unggah format di luar daftar umum. |
| `UPLOAD_PIN_REQUIRED`   | `false` secara default. Gunakan `true` untuk mewajibkan PIN pada setiap unggahan.                                   |
| `UPLOAD_PIN`            | Enam digit yang berbeda dari PIN admin. Wajib ketika `UPLOAD_PIN_REQUIRED=true`.                                    |

Vercel menyediakan variabel sistem `VERCEL`. Simpan nilai lokal di `.env.local` dan nilai deployment di Project Settings → Environment Variables. Token read-write dan PIN hanya dibaca server. PIN yang diisi pengunjung dikirim ke endpoint origin aplikasi saat meminta izin operasi.

## Unggah, pratinjau, dan unduh

- Format umum mencakup PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, JPG/JPEG, PNG, WEBP, TXT, dan ZIP. Satu pilihan menerima maksimal 10 berkas, dengan ukuran 1–20.000.000 byte per berkas. Antarmuka melaporkan progres dan hasil tiap berkas. Dalam pilihan campuran, berkas umum dapat diunggah sementara berkas format lain menunggu PIN admin. Jika PIN unggah diaktifkan, kedua PIN diperlukan untuk berkas format lain.
- Server memeriksa ekstensi nama yang sudah dibersihkan, ukuran yang dideklarasikan, dan PIN yang berlaku. Setiap token browser berlaku 10 menit untuk satu objek bernama unik, dengan batas ukuran dan tipe konten yang ditetapkan server. Byte unggahan dikirim langsung ke Blob. Validasi format bergantung pada ekstensi, sehingga berkas yang isinya diubah atau diganti nama tetap perlu dinilai sebelum dibuka di komputer. [Vercel Blob client upload](https://vercel.com/docs/vercel-blob/client-upload)
- Nama berkas PDF, JPG/JPEG, PNG, WEBP, dan TXT membuka pratinjau. PDF memakai viewer browser jika tersedia. Pratinjau TXT merender teks literal hingga 256 KiB. Tombol unduh yang terpisah memakai URL attachment Blob dan nama berkas yang sudah dibersihkan. Format lain seperti HTML dan SVG hanya tersedia melalui unduhan dari origin Blob. [Public Blob storage](https://vercel.com/docs/vercel-blob/public-storage) · [Keamanan Vercel Blob](https://vercel.com/docs/vercel-blob/security)
- Ruang ini bersifat publik. Siapa pun dengan tautan Blob dapat mengakses objeknya. Bagikan berkas yang memang boleh dilihat orang lain. [Public Blob storage](https://vercel.com/docs/vercel-blob/public-storage)

## Retensi, kapasitas, dan perlindungan

Token unggah browser membawa `ttlDays: 30`. Daftar menyembunyikan berkas saat berumur 30 hari. Blob menjadwalkan kedaluwarsa fisik pada tengah malam UTC pertama pada atau setelah periode tersebut dan biasanya menyelesaikan penghapusan dalam satu hari setelah status Pending Deletion. Untuk hapus lebih awal, gunakan tombol hapus dan masukkan PIN admin. Vercel menyebut pembersihan cache CDN setelah hapus manual dapat memakan waktu hingga satu menit. Browser juga dapat memakai salinan cache lokal. [TTL Vercel Blob](https://vercel.com/docs/vercel-blob/using-blob-sdk#expire-blobs-automatically) · [Penghapusan Blob](https://vercel.com/docs/vercel-blob/using-blob-sdk#del)

Daftar mengambil seluruh halaman Blob yang diperlukan melalui cursor. Satu panggilan `list()` per halaman dihitung sebagai satu operasi advanced. Pembukaan biasa menggunakan cache CDN untuk daftar selama 15 detik. Tombol refresh dan operasi tulis yang berhasil memuat ulang langsung. Kelompok tanggal dibentuk dari metadata waktu unggah, sementara kunci penyimpanan memakai pengenal unik per berkas. Jumlah dan ukuran di antarmuka mencakup berkas yang saat ini tampil di daftar. [Operasi Vercel Blob](https://vercel.com/docs/vercel-blob/usage-and-pricing)

Vercel Firewall berbagi penghitung percobaan berdasarkan IP di setiap region. Satu permintaan dihitung per batch unggah atau per penghapusan, termasuk permintaan dengan PIN salah. PrintSpace menolak permintaan tulis jika pemeriksaan Firewall gagal. Pengguna di jaringan yang sama dapat berbagi batas IP, dan pengguna dari banyak IP tetap memiliki batas masing-masing. Aturan ini berlaku pada penerbitan izin unggah dan penghapusan. URL Blob publik dapat diakses langsung. Pengaturan ini memakai fitur Vercel dan tidak memerlukan layanan tambahan. [Rate Limiting SDK](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk) · [Aturan rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)

Vercel Blob Hobby mencakup **1 GB-month** penyimpanan rata-rata, **10.000 operasi simple**, **2.000 operasi advanced**, dan **10 GB transfer Blob**. CDN Requests dan Fast Origin Transfer juga memakai kuota proyek. Unggah dengan TTL 30 hari menggunakan satu operasi advanced untuk unggah dan satu untuk TTL. Jika melewati batas Blob pada Hobby, akses Blob terhenti selama 30 hari. Gunakan Dashboard Vercel untuk angka resmi. Ketentuan Vercel membatasi Hobby untuk penggunaan pribadi nonkomersial, termasuk saat mempertimbangkan penggunaan layanan cetak komersial. [Penggunaan dan harga Vercel Blob](https://vercel.com/docs/vercel-blob/usage-and-pricing) · [Ketentuan Hobby](https://vercel.com/legal/terms#4-hobby-plan)

## Deployment Vercel dan domain

1. Impor repositori Git ke Vercel. Gunakan preset SvelteKit dan Node.js 26. Proyek sudah menyertakan adapter Vercel dan lockfile pnpm. Periksa bahwa build log memakai pnpm 10 dan perintah `pnpm build`. [Package manager Vercel](https://vercel.com/docs/package-managers)
2. Di tab Storage, buat atau hubungkan **Public Blob** store khusus PrintSpace. Aktifkan **Add a read-write token env var to this connection** dan pastikan `BLOB_READ_WRITE_TOKEN` tersedia di lingkungan yang dituju. Isi `ADMIN_PIN` serta konfigurasi PIN unggah sesuai tabel. [Memulai Vercel Blob](https://vercel.com/docs/vercel-blob/using-blob-sdk#create-a-blob-store)
3. Pastikan **Enable access to System Environment Variables** aktif di Project Settings → Environment Variables. Untuk menguji operasi tulis di Preview, dokumentasi SDK juga mensyaratkan **Protection Bypass for Automation**. [Variabel sistem](https://vercel.com/docs/environment-variables/system-environment-variables) · [Rate Limiting SDK](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk)
4. Buka Project → Firewall → Configure → New Rule. Tambahkan kondisi **@vercel/firewall**, pilih tindakan **Rate Limit**, lalu gunakan **Fixed Window**, misalnya 8 permintaan per 300 detik. Masukkan ID `printspace-write`, gunakan kunci IP bawaan, dan pilih **Too Many Requests (429)** saat batas terlampaui. Simpan aturan, tinjau, lalu publikasikan. Proyek Hobby menyediakan satu aturan rate limiting. [Konfigurasi Rate Limiting SDK](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk) · [Batas per paket](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
5. Deploy melalui Vercel setelah variabel tersedia. Buka Project → Settings → Domains dan tambahkan `print.arsipkecil.online`. Di penyedia DNS `arsipkecil.online`, buat atau sesuaikan CNAME untuk `print` dengan target yang ditampilkan proyek Vercel. Tambahkan TXT jika Vercel meminta verifikasi kepemilikan. Setelah DNS terverifikasi, periksa HTTPS. [Menambahkan domain Vercel](https://vercel.com/docs/domains/working-with-domains/add-a-domain)

## Verifikasi

```fish
pnpm check
pnpm format:check
pnpm test
pnpm exec playwright install chromium
pnpm test:browser
pnpm build
```

Tes unit memeriksa aturan izin, pengelompokan WIB, pagination, dan konfigurasi token unggah termasuk TTL. Tes Chromium menjalankan antarmuka serta endpoint izin lokal dengan respons Blob tiruan.

Dengan store dan deployment nyata, unggah satu berkas uji, periksa tampilannya dari browser lain, lalu konfirmasikan **Time to Live** di Dashboard Blob atau nilai `expiresAt` dari `head()`. Uji juga unduhan, PIN admin, dan respons 429 setelah melewati batas Firewall. Integrasi Blob live, penerapan aturan Firewall, serta domain memerlukan akses akun Vercel dan DNS. [Verifikasi TTL dengan SDK](https://vercel.com/docs/vercel-blob/using-blob-sdk#expire-blobs-automatically)
