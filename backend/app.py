"""Sistem Peminjaman Buku Perpustakaan Kampus - Backend (Flask REST API).

Tanpa database: semua data disimpan di dict Python (hardcoded) dan akan
kembali ke data awal setiap server di-restart. Frontend berkomunikasi dengan
API ini lewat protokol HTTP (fetch + JSON). Autentikasi memakai token Bearer.

Akun contoh:
    admin (pustakawan) : admin@perpus.example / admin123
    anggota            : 1301220001 atau rifa@example.com / password123
"""
import os
import secrets
from datetime import date, timedelta
from functools import wraps

from flask import Flask, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)
CORS_ORIGIN = os.environ.get("CORS_ORIGIN", "*")


# ---------------------------------------------------------------------------
# CORS (agar frontend di origin/port lain bisa memanggil API lewat HTTP)
# ---------------------------------------------------------------------------
@app.after_request
def add_cors_headers(resp):
    resp.headers["Access-Control-Allow-Origin"] = CORS_ORIGIN
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
    return resp


# ---------------------------------------------------------------------------
# Data awal (pengganti database)
# ---------------------------------------------------------------------------
books = {
    1: {"id": 1, "title": "Algoritma dan Pemrograman", "author": "Budi Santoso", "stock": 3},
    2: {"id": 2, "title": "Basis Data", "author": "Sari Wulandari", "stock": 5},
    3: {"id": 3, "title": "Jaringan Komputer", "author": "Andi Pratama", "stock": 2},
}
members = {
    1: {"id": 1, "name": "Rifa Nurwulan", "nim": "1301220001", "email": "rifa@example.com",
        "role": "member", "password_hash": generate_password_hash("password123")},
    2: {"id": 2, "name": "Dimas Aditya", "nim": "1301220002", "email": "dimas@example.com",
        "role": "member", "password_hash": generate_password_hash("password123")},
    3: {"id": 3, "name": "Petugas Perpustakaan", "nim": "ADMIN01", "email": "admin@perpus.example",
        "role": "admin", "password_hash": generate_password_hash("admin123")},
}
loans = {
    1: {"id": 1, "book_id": 1, "member_id": 2, "borrow_date": "2026-11-15",
        "due_date": "2026-11-22", "status": "borrowed"},  # borrowed | returned
}
books[1]["stock"] -= 1  # stok sudah berkurang karena loan #1

next_id = {"books": 4, "members": 4, "loans": 2}
tokens = {}  # token -> member_id (sesi login, disimpan di memori)


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------
def error(message, code=400):
    return jsonify({"error": message}), code


def take_id(kind):
    value = next_id[kind]
    next_id[kind] += 1
    return value


def missing_fields(data, fields):
    return [f for f in fields if str(data.get(f, "")).strip() == ""]


def clean_stock(value):
    try:
        stock = int(value)
    except (TypeError, ValueError):
        return None
    return stock if stock >= 0 else None


def parse_date(value):
    try:
        return date.fromisoformat(str(value).strip())
    except ValueError:
        return None


def has_active_loan(key, item_id):
    return any(l[key] == item_id and l["status"] == "borrowed" for l in loans.values())


def public_member(member):
    return {k: v for k, v in member.items() if k != "password_hash"}


def loan_view(loan):
    """Gabungkan data Loan dengan Book dan Member (fitur multi-entitas)."""
    book = books.get(loan["book_id"])
    member = members.get(loan["member_id"])
    return {
        **loan,
        "book_title": book["title"] if book else "(buku dihapus)",
        "member_name": member["name"] if member else "(anggota dihapus)",
    }


def visible_loans(user):
    """Admin melihat semua pinjaman, anggota hanya pinjamannya sendiri."""
    items = loans.values()
    if user["role"] != "admin":
        items = [l for l in items if l["member_id"] == user["id"]]
    return sorted(items, key=lambda l: l["id"])


def create_member_record(data):
    """Validasi dan simpan anggota baru (dipakai register dan tambah anggota)."""
    missing = missing_fields(data, ["name", "nim", "email", "password"])
    if missing:
        return None, error(f"Field wajib diisi: {', '.join(missing)}")
    nim = str(data["nim"]).strip()
    email = str(data["email"]).strip().lower()
    if "@" not in email:
        return None, error("Format email tidak valid")
    if len(str(data["password"])) < 6:
        return None, error("Kata sandi minimal 6 karakter")
    if any(m["nim"] == nim for m in members.values()):
        return None, error("NIM sudah terdaftar", 409)
    if any(m["email"].lower() == email for m in members.values()):
        return None, error("Email sudah terdaftar", 409)
    member_id = take_id("members")
    members[member_id] = {
        "id": member_id,
        "name": str(data["name"]).strip(),
        "nim": nim,
        "email": email,
        "role": "member",
        "password_hash": generate_password_hash(str(data["password"])),
    }
    return members[member_id], None


# ---------------------------------------------------------------------------
# Autentikasi
# ---------------------------------------------------------------------------
def current_user():
    header = request.headers.get("Authorization", "")
    if header.startswith("Bearer "):
        return members.get(tokens.get(header[7:]))
    return None


def login_required(admin=False):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = current_user()
            if not user:
                return error("Silakan login terlebih dahulu", 401)
            if admin and user["role"] != "admin":
                return error("Hanya pustakawan yang boleh melakukan ini", 403)
            g.user = user
            return fn(*args, **kwargs)
        return wrapper
    return decorator


@app.get("/")
def root():
    return jsonify({"service": "perpus-kampus-api", "status": "ok", "docs": "/api/health"})


@app.get("/api/health")
def health():
    """Dipakai load balancer / script monitoring untuk health check."""
    return jsonify({"status": "ok", "books": len(books), "members": len(members), "loans": len(loans)})


@app.post("/api/register")
def register():
    member, err = create_member_record(request.get_json(silent=True) or {})
    if err:
        return err
    return jsonify(public_member(member)), 201


@app.post("/api/login")
def login():
    data = request.get_json(silent=True) or {}
    identifier = str(data.get("identifier", "")).strip().lower()
    password = str(data.get("password", ""))
    if not identifier or not password:
        return error("NIM/Email dan kata sandi wajib diisi")
    user = next((m for m in members.values()
                 if identifier in (m["nim"].lower(), m["email"].lower())), None)
    if not user or not check_password_hash(user["password_hash"], password):
        return error("NIM/Email atau kata sandi salah", 401)
    token = secrets.token_urlsafe(24)
    tokens[token] = user["id"]
    return jsonify({"token": token, "user": public_member(user)})


@app.post("/api/logout")
@login_required()
def logout():
    tokens.pop(request.headers["Authorization"][7:], None)
    return jsonify({"logged_out": True})


@app.get("/api/me")
@login_required()
def me():
    return jsonify({"user": public_member(g.user)})


# ---------------------------------------------------------------------------
# Dashboard (Book + Member + Loan)
# ---------------------------------------------------------------------------
@app.get("/api/dashboard")
@login_required()
def dashboard():
    mine = visible_loans(g.user)
    return jsonify({
        "total_titles": len(books),
        "total_stock": sum(b["stock"] for b in books.values()),
        "total_members": sum(1 for m in members.values() if m["role"] == "member"),
        "active_loans": sum(1 for l in mine if l["status"] == "borrowed"),
        "recent_loans": [loan_view(l) for l in reversed(mine)][:5],
    })


# ---------------------------------------------------------------------------
# CRUD Book (baca: semua pengguna login; ubah: pustakawan)
# ---------------------------------------------------------------------------
@app.get("/api/books")
@login_required()
def list_books():
    return jsonify(list(books.values()))


@app.get("/api/books/<int:book_id>")
@login_required()
def get_book(book_id):
    book = books.get(book_id)
    return jsonify(book) if book else error("Buku tidak ditemukan", 404)


@app.post("/api/books")
@login_required(admin=True)
def create_book():
    data = request.get_json(silent=True) or {}
    missing = missing_fields(data, ["title", "author", "stock"])
    if missing:
        return error(f"Field wajib diisi: {', '.join(missing)}")
    stock = clean_stock(data["stock"])
    if stock is None:
        return error("Stok harus berupa angka 0 atau lebih")
    book_id = take_id("books")
    books[book_id] = {"id": book_id, "title": str(data["title"]).strip(),
                      "author": str(data["author"]).strip(), "stock": stock}
    return jsonify(books[book_id]), 201


@app.put("/api/books/<int:book_id>")
@login_required(admin=True)
def update_book(book_id):
    book = books.get(book_id)
    if not book:
        return error("Buku tidak ditemukan", 404)
    data = request.get_json(silent=True) or {}
    if "stock" in data:
        stock = clean_stock(data["stock"])
        if stock is None:
            return error("Stok harus berupa angka 0 atau lebih")
        book["stock"] = stock
    for field in ("title", "author"):
        if str(data.get(field, "")).strip():
            book[field] = str(data[field]).strip()
    return jsonify(book)


@app.delete("/api/books/<int:book_id>")
@login_required(admin=True)
def delete_book(book_id):
    if book_id not in books:
        return error("Buku tidak ditemukan", 404)
    if has_active_loan("book_id", book_id):
        return error("Buku masih dipinjam, tidak bisa dihapus", 409)
    del books[book_id]
    return jsonify({"deleted": book_id})


# ---------------------------------------------------------------------------
# CRUD Member (khusus pustakawan; pendaftaran mandiri lewat /api/register)
# ---------------------------------------------------------------------------
@app.get("/api/members")
@login_required(admin=True)
def list_members():
    return jsonify([public_member(m) for m in members.values() if m["role"] == "member"])


@app.get("/api/members/<int:member_id>")
@login_required(admin=True)
def get_member(member_id):
    member = members.get(member_id)
    return jsonify(public_member(member)) if member else error("Anggota tidak ditemukan", 404)


@app.post("/api/members")
@login_required(admin=True)
def create_member():
    member, err = create_member_record(request.get_json(silent=True) or {})
    return err if err else (jsonify(public_member(member)), 201)


@app.put("/api/members/<int:member_id>")
@login_required(admin=True)
def update_member(member_id):
    member = members.get(member_id)
    if not member:
        return error("Anggota tidak ditemukan", 404)
    data = request.get_json(silent=True) or {}
    new_nim = str(data.get("nim", "")).strip()
    if new_nim and any(m["nim"] == new_nim and m["id"] != member_id for m in members.values()):
        return error("NIM sudah dipakai anggota lain", 409)
    for field in ("name", "nim", "email"):
        if str(data.get(field, "")).strip():
            member[field] = str(data[field]).strip()
    if str(data.get("password", "")).strip():
        if len(str(data["password"])) < 6:
            return error("Kata sandi minimal 6 karakter")
        member["password_hash"] = generate_password_hash(str(data["password"]))
    return jsonify(public_member(member))


@app.delete("/api/members/<int:member_id>")
@login_required(admin=True)
def delete_member(member_id):
    member = members.get(member_id)
    if not member:
        return error("Anggota tidak ditemukan", 404)
    if member["role"] == "admin":
        return error("Akun pustakawan tidak bisa dihapus", 403)
    if has_active_loan("member_id", member_id):
        return error("Anggota masih punya pinjaman aktif, tidak bisa dihapus", 409)
    del members[member_id]
    return jsonify({"deleted": member_id})


# ---------------------------------------------------------------------------
# CRUD Loan (memakai Book + Member)
# ---------------------------------------------------------------------------
@app.get("/api/loans")
@login_required()
def list_loans():
    return jsonify([loan_view(l) for l in visible_loans(g.user)])


@app.get("/api/loans/<int:loan_id>")
@login_required()
def get_loan(loan_id):
    loan = loans.get(loan_id)
    if not loan or (g.user["role"] != "admin" and loan["member_id"] != g.user["id"]):
        return error("Pinjaman tidak ditemukan", 404)
    return jsonify(loan_view(loan))


@app.post("/api/loans")
@login_required()
def create_loan():
    """Pinjam buku: cek anggota + buku, kurangi stok, catat pinjaman."""
    data = request.get_json(silent=True) or {}
    try:
        book_id = int(data.get("book_id"))
        member_id = int(data.get("member_id")) if g.user["role"] == "admin" else g.user["id"]
    except (TypeError, ValueError):
        return error("book_id dan member_id wajib diisi")
    book = books.get(book_id)
    member = members.get(member_id)
    if not book:
        return error("Buku tidak ditemukan", 404)
    if not member:
        return error("Anggota tidak ditemukan", 404)
    if book["stock"] < 1:
        return error("Stok buku habis", 409)

    today = date.today()
    due = today + timedelta(days=7)
    if str(data.get("due_date", "")).strip():
        due = parse_date(data["due_date"])
        if due is None or due < today:
            return error("Tenggat harus berformat YYYY-MM-DD dan tidak boleh sebelum hari ini")
    book["stock"] -= 1
    loan_id = take_id("loans")
    loans[loan_id] = {"id": loan_id, "book_id": book_id, "member_id": member_id,
                      "borrow_date": str(today), "due_date": str(due), "status": "borrowed"}
    return jsonify(loan_view(loans[loan_id])), 201


@app.put("/api/loans/<int:loan_id>")
@login_required(admin=True)
def update_loan(loan_id):
    loan = loans.get(loan_id)
    if not loan:
        return error("Pinjaman tidak ditemukan", 404)
    data = request.get_json(silent=True) or {}
    if str(data.get("due_date", "")).strip():
        due = parse_date(data["due_date"])
        if due is None:
            return error("Tenggat harus berformat YYYY-MM-DD")
        loan["due_date"] = str(due)
    return jsonify(loan_view(loan))


@app.post("/api/loans/<int:loan_id>/return")
@login_required()
def return_loan(loan_id):
    """Kembalikan buku: ubah status pinjaman dan tambah stok buku."""
    loan = loans.get(loan_id)
    if not loan or (g.user["role"] != "admin" and loan["member_id"] != g.user["id"]):
        return error("Pinjaman tidak ditemukan", 404)
    if loan["status"] == "returned":
        return error("Buku sudah dikembalikan", 409)
    loan["status"] = "returned"
    loan["return_date"] = str(date.today())
    if loan["book_id"] in books:
        books[loan["book_id"]]["stock"] += 1
    return jsonify(loan_view(loan))


@app.delete("/api/loans/<int:loan_id>")
@login_required(admin=True)
def delete_loan(loan_id):
    loan = loans.get(loan_id)
    if not loan:
        return error("Pinjaman tidak ditemukan", 404)
    if loan["status"] == "borrowed" and loan["book_id"] in books:
        books[loan["book_id"]]["stock"] += 1  # kembalikan stok
    del loans[loan_id]
    return jsonify({"deleted": loan_id})


if __name__ == "__main__":
    # host 0.0.0.0 supaya bisa diakses dari luar saat dijalankan di EC2
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
