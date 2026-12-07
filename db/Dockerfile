# ==============================================================================
# Dockerfile untuk Service Database SQLite (Image 1: Database Microservice)
# ==============================================================================
# FROM: Menentukan base image dasar. Memakai node:22-alpine (~150 MB) karena
# Node.js 22 sudah menyediakan modul SQLite bawaan (node:sqlite) tanpa instalasi tambahan.
FROM node:22-alpine

# WORKDIR: Mengatur direktori kerja utama di dalam container (/app).
WORKDIR /app

# RUN: Menjalankan perintah shell saat build image untuk membuat folder penyimpanan
# database SQLite (/data/sqllite) dan folder backup volume (/data/backup).
RUN mkdir -p /data/sqllite /data/backup

# COPY: Menyalin script server database dari komputer host ke dalam image.
COPY server.js ./server.js

# ENV: Menentukan environment variable default yang dipakai aplikasi database.
ENV PORT=4000 \
    DB_DIR=/data/sqllite \
    DB_FILE=/data/sqllite/users.db \
    BACKUP_DIR=/data/backup

# EXPOSE: Mendokumentasikan port 4000 sebagai port internal service database
# (hanya diakses antar-container lewat Docker Network, tidak dibuka ke publik).
EXPOSE 4000

# VOLUME: Mendeklarasikan mount point persisten agar data SQLite tetap tersimpan
# aman meskipun container dihapus atau dibuat ulang.
VOLUME ["/data/sqllite", "/data/backup"]

# CMD: Perintah utama yang dijalankan otomatis saat container database dimulai.
CMD ["node", "--no-warnings", "server.js"]
