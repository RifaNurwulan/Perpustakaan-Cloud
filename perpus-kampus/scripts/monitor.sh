#!/usr/bin/env bash
# Analisis sumber daya server: CPU, RAM, disk, load, status service, health API.
# Pemakaian: bash scripts/monitor.sh [interval_detik] [jumlah_sampel]
#   contoh : bash scripts/monitor.sh 5 12     (1 menit data)
# Hasil juga disimpan ke ~/perpus-monitor.csv untuk dibuat grafik/analisis.
INTERVAL="${1:-5}"; COUNT="${2:-1}"
CSV="$HOME/perpus-monitor.csv"
URL="${HEALTH_URL:-http://127.0.0.1/api/health}"
CPU_WARN=70; MEM_WARN=80; DISK_WARN=80

cpu_usage() {   # sampel /proc/stat selama 1 detik
  read -r _ u1 n1 s1 i1 w1 q1 sq1 _ < /proc/stat; sleep 1
  read -r _ u2 n2 s2 i2 w2 q2 sq2 _ < /proc/stat
  local idle=$(( (i2 + w2) - (i1 + w1) ))
  local total=$(( (u2+n2+s2+i2+w2+q2+sq2) - (u1+n1+s1+i1+w1+q1+sq1) ))
  echo $(( 100 * (total - idle) / (total > 0 ? total : 1) ))
}

[ -f "$CSV" ] || echo "waktu,cpu_pct,mem_pct,disk_pct,load1,api_ms,service" > "$CSV"
echo "Host: $(hostname) | OS: $(. /etc/os-release && echo "$PRETTY_NAME") | vCPU: $(nproc)"

for ((n = 1; n <= COUNT; n++)); do
  ts=$(date '+%Y-%m-%d %H:%M:%S')
  cpu=$(cpu_usage)
  mem=$(free | awk '/Mem:/ {printf "%d", $3*100/$2}')
  mem_mb=$(free -m | awk '/Mem:/ {print $3"/"$2" MB"}')
  disk=$(df / | awk 'NR==2 {gsub("%","",$5); print $5}')
  disk_h=$(df -h / | awk 'NR==2 {print $3"/"$2}')
  load=$(cut -d' ' -f1 /proc/loadavg)
  svc=$(systemctl is-active perpus 2>/dev/null || echo "n/a")
  api_ms=$(curl -s -o /dev/null -m 3 -w '%{time_total}' "$URL" 2>/dev/null | awk '{printf "%d", $1*1000}')
  [ -z "$api_ms" ] && api_ms="-1"
  echo "$ts,$cpu,$mem,$disk,$load,$api_ms,$svc" >> "$CSV"

  printf '%s | CPU %s%% | RAM %s%% (%s) | Disk %s%% (%s) | load %s | API %s ms | service %s\n' \
    "$ts" "$cpu" "$mem" "$mem_mb" "$disk" "$disk_h" "$load" "$api_ms" "$svc"
  [ "$cpu" -ge $CPU_WARN ]  && echo "  PERINGATAN: CPU >= ${CPU_WARN}% (pertimbangkan scale up/out)"
  [ "$mem" -ge $MEM_WARN ]  && echo "  PERINGATAN: RAM >= ${MEM_WARN}%"
  [ "$disk" -ge $DISK_WARN ] && echo "  PERINGATAN: Disk >= ${DISK_WARN}%"
  [ "$api_ms" = "-1" ] && echo "  PERINGATAN: API tidak merespons"
  [ "$n" -lt "$COUNT" ] && sleep "$INTERVAL"
done
echo "Data tersimpan di $CSV"
