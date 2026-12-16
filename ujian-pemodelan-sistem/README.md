# Ujian Pemodelan & Berpikir Sistem — TI5003

Situs latihan ujian pilihan ganda dari **Bank Soal PG Pemodelan dan Berpikir Sistem (100 soal)**. Soal dikerjakan seperti ujian, tetapi begitu satu opsi dipilih, benar/salah dan pembahasannya langsung muncul.

![Pratinjau beranda](preview/beranda.png)

## Fitur utama

- **100 soal pilihan ganda A–E**, lengkap dengan kunci, uraian, alasan, dan penjelasan mengapa setiap opsi lain kurang tepat.
- **Umpan balik instan**: setelah opsi diklik, opsi terkunci, kunci ditandai, pilihan yang salah ditandai, lalu panel pembahasan terbuka otomatis.
- **Terasa seperti ujian**: navigator 100 nomor, progres terjawab, statistik benar/salah, timer opsional, pengacakan urutan, konfirmasi sebelum mengakhiri, serta layar hasil.
- **Hasil yang informatif**: skor, jumlah benar/salah/kosong, waktu, rincian penguasaan per kategori, catatan belajar, dan ulasan tiap soal.
- **Ulangi soal yang belum benar** dari layar hasil, atau mulai ujian baru dengan cakupan, jumlah soal, dan batas waktu pilihan sendiri.
- **Cakupan fleksibel**: semua soal, per rumpun (Materi Kerangka, Review 10 Paper SSM, Hard System Methodology), atau per kategori A–O.
- **Progres tersimpan otomatis** di browser (localStorage) dan dapat dilanjutkan setelah halaman ditutup atau dimuat ulang.
- **Responsif** untuk desktop, tablet, dan ponsel; tanpa dependensi eksternal dan dapat digunakan offline setelah berkas dimuat.
- **Pintasan keyboard**: `A`–`E` atau `1`–`5` untuk menjawab, `←`/`→` untuk berpindah soal, `Esc` untuk menutup navigator.

## Cara membuka

### 1. Lewat server lokal (disarankan)

Dari folder ini, jalankan:

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

lalu buka **http://127.0.0.1:4173/**.

### 2. Buka langsung berkasnya

Klik dua kali `index.html`. Situs tetap dapat dipakai layaknya file:// (Chrome/Edge modern). Progres berbasis localStorage juga sudah diuji berjalan pada mode ini.

> Catatan: data tersimpan per alamat/asal (origin). Progres yang dibuat lewat `http://127.0.0.1:4173/` tidak otomatis muncul saat membuka `file://`. Pilih satu cara dan gunakan secara konsisten.

## Isi bank soal

| Rumpun | Kategori | Jumlah |
|---|---|---:|
| Rumpun 1 · Materi Kerangka | A–C | 19 |
| Rumpun 2 · Review 10 Paper SSM | D–N | 67 |
| Rumpun 3 · Hard System Methodology | O | 14 |
| **Total** | **15 kategori** | **100** |

Sebaran kunci: masing-masing A, B, C, D, dan E menjadi kunci untuk 20 soal. Sebaran tingkat kesulitan: 37 mudah, 46 sedang, 17 sulit.

## Alur singkat

1. Pilih cakupan, jumlah soal, batas waktu (opsional), dan apakah urutan soal diacak.
2. Tekan **Mulai ujian**.
3. Pilih satu opsi. Jawaban langsung dinilai dan pembahasan terbuka; jawaban tidak dapat diubah lagi.
4. Pindah soal lewat tombol **Soal berikutnya**, navigator nomor, atau tombol panah. Soal boleh dilewati; soal kosong dihitung belum benar.
5. Tekan **Akhiri ujian** kapan saja. Setelah dikonfirmasi, layar hasil dan ulasan lengkap ditampilkan.
6. Dari layar hasil, ulangi soal yang belum benar atau mulai ujian baru.

Jika waktu habis, sesi otomatis berakhir dan jawaban yang sudah tersimpan tetap dinilai. Jika halaman dimuat ulang di tengah ujian, sesi dapat dilanjutkan dari banner di beranda.

## Struktur folder

```text
ujian-pemodelan-sistem/
├─ index.html                 # kerangka halaman
├─ assets/
│  ├─ styles.css              # tampilan dan tata letak responsif
│  ├─ app.js                  # logika ujian, penyimpanan, timer, hasil
│  └─ questions.js            # bank soal yang ditanam untuk browser
├─ data/
│  └─ questions.json          # data soal terstruktur (sumber questions.js)
├─ preview/                   # pratinjau tangkapan layar
├─ tools/
│  ├─ extract_questions.py    # ekstraksi PDF → questions.json
│  └─ build_questions_js.py   # questions.json → questions.js
└─ README.md
```

## Menyusun ulang data dari PDF

Data soal diekstrak dari:

`Bank_Soal_PG_Pemodelan_Berpikir_Sistem_100_Soal.pdf`

Untuk membuat ulang data:

```powershell
python tools/extract_questions.py "path\ke\Bank_Soal_PG_Pemodelan_Berpikir_Sistem_100_Soal.pdf" data/questions.json
python tools/build_questions_js.py data/questions.json assets/questions.js
```

Skrip ekstraksi membutuhkan Python 3 dan pustaka `pypdf`. Skrip ini memetakan glyph khusus PDF, memisahkan soal dan pembahasan, memasangkan kunci, serta memeriksa bahwa setiap soal memiliki opsi A–E, kunci, alasan, dan empat penjelasan opsi lain. Data akhir telah diverifikasi silang: 100 soal, 100 kunci, 100 pembahasan, tidak ada opsi atau penjelasan yang hilang, dan teks soal konsisten dengan bagian pembahasan.

## Catatan

- Situs ini murni statis; tidak ada pengiriman data ke server maupun layanan pihak ketiga.
- Progres, sesi tertunda, dan riwayat hanya disimpan di localStorage browser perangkat tersebut. Menghapus data situs akan menghapusnya.
- Skor di layar hasil adalah alat bantu belajar, bukan nilai resmi mata kuliah.
- Materi kategori O (Hard System Methodology) merupakan materi tambahan dalam bank soal asli, di luar berkas perkuliahan utama.
