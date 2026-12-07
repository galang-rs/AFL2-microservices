# AFL-2 Microservice Development - Aplikasi Login, Register & Dashboard (Node.js + SQLite + Nginx Load Balancer)

Proyek ini merupakan implementasi arsitektur microservice menggunakan Docker untuk tugas **AFL-2 Microservice Development**.

## Arsitektur Microservice

1. **Image 1: Database SQLite (`afl2-sqlite-db`)** ([`db/Dockerfile`](db/Dockerfile))
   - Menjalankan server database SQLite ringan berbasis Node.js (`node:22-alpine` + modul bawaan `node:sqlite`) di port internal `4000`.
   - Menyimpan file database SQLite persisten di `/data/sqllite/users.db` (terhubung ke folder lokal `./data/sqllite`) serta cadangan otomatis pada Docker Named Volume `afl2-sqlite-backup` di `/data/backup`.
   - Tidak diekspos langsung ke port host demi keamanan isolasi jaringan.

2. **Image 2: Aplikasi Web Node.js (`afl2-web`)** ([`web/Dockerfile`](web/Dockerfile))
   - Dijalankan sebagai **2 replika container** (`afl2-web1` dan `afl2-web2`) di port internal `3000`.
   - Menyediakan halaman:
     - `/register`: Form `username`, `password`, `confirm password`
     - `/login`: Form `username`, `password`
     - `/dashboard`: Menampilkan `username` yang sedang login, daftar user dari database SQLite, dan identitas container (`web-1` / `web-2`) yang melayani request.
   - Menggunakan signed cookie (`HMAC-SHA256`) agar sesi login tetap valid ketika Load Balancer memindahkan request antar `web-1` dan `web-2`.

3. **Image 3: Load Balancer Nginx (`afl2-nginx-lb`)** ([`nginx/Dockerfile`](nginx/Dockerfile))
   - Menerima trafik dari browser di `http://localhost:8082` (`8082:80`) dan membaginya secara bergantian (*Round Robin*) ke `afl2-web1:3000` dan `afl2-web2:3000`.

## Struktur Folder

```text
AFL2/
├── docker-compose.yml       # Orkestrasi lengkap + penjelasan detail + alternatif CLI 1-by-1
├── README.md                # Dokumentasi proyek
├── data/
│   └── sqllite/             # Penyimpanan file database SQLite (users.db) di host
├── db/
│   ├── Dockerfile           # Dockerfile untuk service database SQLite
│   └── server.js            # API internal SQLite (/health, /api/register, /api/login, /api/users)
├── web/
│   ├── Dockerfile           # Dockerfile untuk service web Node.js
│   └── server.js            # Aplikasi web Register, Login, Dashboard
└── nginx/
    ├── Dockerfile           # Dockerfile untuk Nginx Load Balancer
    └── nginx.conf           # Konfigurasi upstream Round Robin ke afl2-web1 & afl2-web2
```

## Cara Menjalankan

### Opsi A: Menggunakan Docker Compose (`docker-compose.yml`)
*(Pastikan plugin `docker compose` / `docker-compose-v2` sudah terpasang)*
```powershell
docker compose up -d --build
```
Untuk menghentikan:
```powershell
docker compose down
```

### Opsi B: Langkah demi Langkah via Docker CLI (1-by-1)
Lihat instruksi lengkap di bagian bawah file [`docker-compose.yml`](docker-compose.yml).

## Akses Aplikasi
Buka browser dan kunjungi:
- **URL Utama:** `http://localhost:8082`
- **Register:** `http://localhost:8082/register`
- **Login:** `http://localhost:8082/login`
- **Dashboard:** `http://localhost:8082/dashboard`
