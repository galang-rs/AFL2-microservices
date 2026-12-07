# ==============================================================================
# Dockerfile untuk Service Web Node.js (Image 2: Web Application Microservice)
# ==============================================================================
# FROM: Menentukan base image dasar Node.js versi 22 berbasis Alpine Linux yang ringan.
FROM node:22-alpine

# WORKDIR: Menentukan direktori kerja utama di dalam container (/app).
WORKDIR /app

# COPY: Menyalin kode aplikasi web Node.js (server.js) dari host ke dalam image.
COPY server.js ./server.js

# ENV: Menentukan environment variable default:
# - PORT: Port internal tempat aplikasi Node.js berjalan (3000)
# - DB_URL: Alamat service database di dalam Docker Network (nama container/service afl2-db)
# - SESSION_SECRET: Kunci penanda cookie login agar sinkron antar-replika load balancer
ENV PORT=3000 \
    DB_URL=http://afl2-db:4000 \
    SESSION_SECRET=afl2-microservice-secret-key

# EXPOSE: Mendokumentasikan bahwa container web mendengarkan pada port 3000.
EXPOSE 3000

# CMD: Perintah yang dijalankan otomatis saat container web dinyalakan.
CMD ["node", "server.js"]
