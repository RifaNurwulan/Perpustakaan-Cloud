#!/usr/bin/env bash
# Load test sederhana (curl): kirim N request ke endpoint, hitung rata-rata & maksimum waktu respons.
# Pemakaian: bash scripts/loadtest.sh [jumlah_request] [url]
N="${1:-200}"; URL="${2:-http://127.0.0.1/api/health}"
tmp=$(mktemp)
for ((i = 1; i <= N; i++)); do
  curl -s -o /dev/null -w '%{http_code} %{time_total}\n' "$URL" >> "$tmp"
done
awk -v n="$N" '{ if ($1==200) ok++; t=$2*1000; s+=t; if (t>m) m=t }
  END { printf "Request: %d | HTTP 200: %d | rata-rata: %.1f ms | maksimum: %.1f ms\n", n, ok, s/n, m }' "$tmp"
rm -f "$tmp"
