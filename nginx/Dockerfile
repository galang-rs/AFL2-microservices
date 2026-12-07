# ==============================================================================
# Dockerfile untuk Load Balancer Nginx (Image 3: Reverse Proxy & Load Balancer)
# ==============================================================================
# FROM: Memakai base image resmi nginx:alpine yang ringan dan siap pakai.
FROM nginx:alpine

# RUN: Mengatur worker_processes menjadi 1 agar seluruh request berbagi 1 antrean
# Round Robin yang konsisten (bergantian web-1 -> web-2 -> web-1 -> web-2 setiap refresh).
RUN sed -i 's/worker_processes  auto;/worker_processes  1;/' /etc/nginx/nginx.conf

# COPY: Menyalin file konfigurasi upstream & proxy Nginx ke folder config aktif.
COPY nginx.conf /etc/nginx/conf.d/default.conf

# EXPOSE: Mendokumentasikan port HTTP 80 di dalam container load balancer.
EXPOSE 80
