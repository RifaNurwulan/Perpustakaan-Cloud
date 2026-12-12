# Perpustakaan Kampus (Flask + HTML/JS, tanpa database).

Sistem peminjaman buku perpustakaan kampus. Frontend dan backend terpisah dan berkomunikasi lewat **HTTP (fetch + JSON)**.

```
backend/    Flask REST API (app.py, requirements.txt)
frontend/   HTML + CSS + JS statis (index.html, css/, js/, fonts/, config.js)
scripts/    deploy_ec2.sh, monitor.sh, loadtest.sh (untuk AWS EC2)
```

Entitas: Book, Member, Loan. Data disimpan di dict Python (tanpa database) dan kembali ke data awal tiap server restart.

## Akun contoh
| Peran | NIM / Email | Kata sandi |
|---|---|---|
| Pustakawan (admin) | admin@perpus.example | admin123 |
| Anggota | 1301220001 atau rifa@example.com | password123 |

## Jalankan lokal
```bash
# Terminal 1 - backend (http://localhost:5000)
cd backend
python -m venv venv && source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
python app.py

# Terminal 2 - frontend (http://localhost:8080)
cd frontend
python -m http.server 8080
```
Alamat backend diatur di `frontend/config.js` (`API_BASE`, default `http://localhost:5000`).

## Endpoint API
| Method | Path | Akses | Fungsi |
|---|---|---|---|
| POST | /api/register | publik | daftar anggota |
| POST | /api/login | publik | login, mengembalikan token Bearer |
| POST | /api/logout, GET /api/me | login | keluar / profil |
| GET | /api/health | publik | health check |
| GET | /api/dashboard | login | ringkasan + pinjaman terbaru |
| GET | /api/books, /api/books/<id> | login | lihat buku |
| POST/PUT/DELETE | /api/books[/<id>] | admin | kelola buku |
| GET/POST/PUT/DELETE | /api/members[/<id>] | admin | kelola anggota |
| GET/POST | /api/loans | login | lihat / pinjam (anggota hanya miliknya) |
| POST | /api/loans/<id>/return | login | kembalikan buku (Loan + Book) |
| PUT/DELETE | /api/loans/<id> | admin | ubah tenggat / hapus |

Token dikirim lewat header `Authorization: Bearer <token>`.

## Deploy ke AWS EC2 (Ubuntu 24.04)
1. Launch instance t3.micro (Ubuntu 24.04, gp3 10 GB). Security group: port 22 (SSH) dan 80 (HTTP).
2. `git clone <url-repo> && cd perpus-kampus`
3. `sudo bash scripts/deploy_ec2.sh`  (Nginx port 80 + Gunicorn 1 worker + systemd)
4. Buka `http://<Public-IP-EC2>/`
5. Analisis: `bash scripts/monitor.sh 5 12` dan `bash scripts/loadtest.sh 200`
