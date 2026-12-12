(() => {
  "use strict";
  const API = ((window.APP_CONFIG || {}).API_BASE || "").replace(/\/$/, "");
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => new Date().toISOString().slice(0, 10);
  const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

  let token = localStorage.getItem("perpus_token") || sessionStorage.getItem("perpus_token");
  let user = null, view = "", editing = null, query = "";
  const data = { books: [], members: [], loans: [] };

  /* ---------- HTTP ke backend ---------- */
  async function api(path, method = "GET", body) {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    let res;
    try {
      res = await fetch(API + "/api" + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch { throw new Error("Tidak dapat terhubung ke server"); }
    const json = await res.json().catch(() => ({}));
    if (res.status === 401 && token) { clearSession(); location.hash = "#/login"; }
    if (!res.ok) throw new Error(json.error || "Terjadi kesalahan");
    return json;
  }
  function clearSession() {
    token = null; user = null;
    localStorage.removeItem("perpus_token"); sessionStorage.removeItem("perpus_token");
  }
  function toast(msg, isError = false) {
    const t = $("#toast"); t.textContent = msg; t.className = "show" + (isError ? " err" : "");
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ""), 2800);
  }

  /* ---------- Komponen yang dipakai ulang ---------- */
  const icon = {
    book: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  };
  const field = (name, label, type = "text", value = "", extra = "") =>
    `<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const statCard = (label, value) => `<div class="card-stat"><div class="label">${label}</div><div class="value">${value}</div></div>`;
  const searchBar = (ph) => `<div class="search">${icon.search}<input id="search" type="search" placeholder="${ph}" value="${esc(query)}" aria-label="${ph}"></div>`;
  const badge = (l) => {
    if (l.status === "returned") return '<span class="badge returned">Dikembalikan</span>';
    return l.due_date < today() ? '<span class="badge overdue">Terlambat</span>' : '<span class="badge borrowed">Dipinjam</span>';
  };
  const table = (cols, rows, rowFn, emptyMsg) => {
    const head = cols.map((c) => `<th>${c}</th>`).join("");
    const body = rows.map(rowFn).join("");
    return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>` +
      (rows.length ? "" : `<div class="empty">${emptyMsg}</div>`);
  };
  const match = (obj, keys) => !query || keys.some((k) => String(obj[k]).toLowerCase().includes(query.toLowerCase()));
  const isAdmin = () => user && user.role === "admin";

  function shell(active, content) {
    const tabs = [["dashboard", "Dashboard"], ["books", "Buku"]];
    if (isAdmin()) tabs.push(["members", "Anggota"]);
    tabs.push(["loans", "Pinjaman"], ["profil", "Profil Tim"]);
    return `<header class="topbar"><div class="topbar-row">
        <h1 class="brand">Perpustakaan Kampus</h1>
        <div class="user"><div class="user-name">${esc(user.name)}<small>${isAdmin() ? "Pustakawan" : "Anggota"}</small></div>
        <button class="btn btn-light btn-sm" data-act="logout">Keluar</button></div></div>
      <nav class="tabs">${tabs.map(([k, l]) => `<a href="#/${k}" ${k === active ? 'aria-current="page"' : ""}>${l}</a>`).join("")}</nav></header>
      <main class="container">${content}</main>`;
  }

  /* ---------- Halaman ---------- */
  const viewLogin = () => `<div class="auth-page"><div class="auth-card">
      <div class="logo">${icon.book}</div><h1 class="brand">Perpustakaan Kampus</h1><p class="sub">Masuk ke akun anggota</p>
      <form class="form" data-form="login">
        ${field("identifier", "NIM / Email", "text", "", 'placeholder="1301220001" required autocomplete="username"')}
        ${field("password", "Kata sandi", "password", "", 'placeholder="••••••••" required autocomplete="current-password"')}
        <label class="check"><input type="checkbox" name="remember"> Ingat saya</label>
        <button class="btn btn-block" type="submit">MASUK</button>
      </form>
      <p class="switch">Belum punya akun? <a href="#/register">Daftar di sini</a></p>
      <p class="switch"><a href="#/profil">Profil anggota kelompok</a></p></div></div>`;

  const viewRegister = () => `<div class="auth-page"><div class="auth-card">
      <div class="logo">${icon.book}</div><h1 class="brand">Daftar Anggota</h1><p class="sub">Buat akun untuk meminjam buku</p>
      <form class="form" data-form="register">
        ${field("name", "Nama lengkap", "text", "", 'placeholder="Rifa Nurwulan" required')}
        ${field("nim", "NIM", "text", "", 'placeholder="1301220001" required')}
        ${field("email", "Email", "email", "", 'placeholder="rifa@example.com" required')}
        ${field("password", "Kata sandi", "password", "", 'placeholder="Minimal 6 karakter" minlength="6" required autocomplete="new-password"')}
        <button class="btn btn-block" type="submit">DAFTAR</button>
      </form>
      <p class="switch">Sudah punya akun? <a href="#/login">Masuk di sini</a></p></div></div>`;

  async function viewDashboard() {
    const d = await api("/dashboard");
    const quick = `<a class="btn btn-ghost" href="#/loans">+ Pinjam Buku</a>` +
      (isAdmin() ? `<a class="btn btn-ghost" href="#/books">+ Tambah Buku</a><a class="btn btn-ghost" href="#/members">+ Tambah Anggota</a>` : "");
    const rows = table(["ID", "Anggota", "Buku", "Tgl pinjam", "Tenggat", "Status"], d.recent_loans,
      (l) => `<tr><td class="mono">${l.id}</td><td>${esc(l.member_name)}</td><td>${esc(l.book_title)}</td><td class="mono">${l.borrow_date}</td><td class="mono">${l.due_date}</td><td>${badge(l)}</td></tr>`,
      "Belum ada pinjaman.");
    return shell("dashboard", `<div class="stats">${statCard("Total judul buku", d.total_titles)}${statCard("Total stok buku", d.total_stock)}
      ${statCard("Anggota terdaftar", d.total_members)}${statCard(isAdmin() ? "Sedang dipinjam" : "Pinjaman saya", d.active_loans)}</div>
      <section class="panel"><h2>Aksi cepat</h2><div class="actions-row">${quick}</div></section>
      <section class="panel"><h2>Pinjaman terbaru</h2>${rows}
      <p class="foot">Menampilkan ${d.recent_loans.length} pinjaman terbaru | Lihat semua di tab Pinjaman</p></section>`);
  }

  const booksTable = () => table(["ID", "Judul", "Penulis", "Stok", ...(isAdmin() ? ["Aksi"] : [])],
    data.books.filter((b) => match(b, ["title", "author"])),
    (b) => `<tr><td class="mono">${b.id}</td><td>${esc(b.title)}</td><td>${esc(b.author)}</td><td class="mono">${b.stock}</td>` +
      (isAdmin() ? `<td class="actions"><button class="btn btn-ghost btn-sm" data-act="edit" data-id="${b.id}">Edit</button>
      <button class="btn btn-danger btn-sm" data-act="delete" data-id="${b.id}">Hapus</button></td>` : "") + "</tr>", "Tidak ada buku.");

  function booksForm() {
    if (!isAdmin()) return "";
    const b = data.books.find((x) => x.id === editing);
    return `<section class="panel"><h2>${b ? "Ubah buku" : "Tambah buku"}</h2><form class="form" data-form="books">
      ${field("title", "Judul", "text", b?.title, "required")}${field("author", "Penulis", "text", b?.author, "required")}${field("stock", "Stok", "number", b?.stock, 'min="0" required')}
      <button class="btn" type="submit">Simpan</button>${b ? '<button class="btn btn-ghost" type="button" data-act="cancel">Batal</button>' : ""}</form></section>`;
  }

  async function viewBooks() {
    data.books = await api("/books");
    return shell("books", booksForm() + `<section class="panel"><div class="toolbar"><h2 style="margin:0">Daftar buku</h2>${searchBar("Cari judul atau penulis")}</div>
      <div id="slot">${booksTable()}</div></section>`);
  }

  const membersTable = () => table(["ID", "Nama", "NIM", "Email", "Aksi"], data.members.filter((m) => match(m, ["name", "nim", "email"])),
    (m) => `<tr><td class="mono">${m.id}</td><td>${esc(m.name)}</td><td class="mono">${esc(m.nim)}</td><td>${esc(m.email)}</td>
      <td class="actions"><button class="btn btn-ghost btn-sm" data-act="edit" data-id="${m.id}">Edit</button>
      <button class="btn btn-danger btn-sm" data-act="delete" data-id="${m.id}">Hapus</button></td></tr>`, "Tidak ada anggota.");

  async function viewMembers() {
    data.members = await api("/members");
    const m = data.members.find((x) => x.id === editing);
    return shell("members", `<section class="panel"><h2>${m ? "Ubah anggota" : "Tambah anggota"}</h2><form class="form" data-form="members">
      ${field("name", "Nama", "text", m?.name, "required")}${field("nim", "NIM", "text", m?.nim, "required")}${field("email", "Email", "email", m?.email, "required")}
      ${m ? field("password", "Kata sandi baru (opsional)", "password", "", 'minlength="6"') : field("password", "Kata sandi", "password", "", 'minlength="6" required')}
      <button class="btn" type="submit">Simpan</button>${m ? '<button class="btn btn-ghost" type="button" data-act="cancel">Batal</button>' : ""}</form></section>
      <section class="panel"><div class="toolbar"><h2 style="margin:0">Daftar anggota</h2>${searchBar("Cari nama, NIM, atau email")}</div><div id="slot">${membersTable()}</div></section>`);
  }

  const loansTable = () => table(["ID", "Anggota", "Buku", "Tgl pinjam", "Tenggat", "Status", "Aksi"],
    data.loans.filter((l) => match(l, ["member_name", "book_title"])),
    (l) => `<tr><td class="mono">${l.id}</td><td>${esc(l.member_name)}</td><td>${esc(l.book_title)}</td><td class="mono">${l.borrow_date}</td>
      <td class="mono">${l.due_date}</td><td>${badge(l)}</td><td class="actions">` +
      (l.status === "borrowed" ? `<button class="btn btn-sm" data-act="return" data-id="${l.id}">Kembalikan</button>` : "") +
      (isAdmin() ? (l.status === "borrowed" ? `<button class="btn btn-ghost btn-sm" data-act="due" data-id="${l.id}">Ubah tenggat</button>` : "") +
        `<button class="btn btn-danger btn-sm" data-act="delete" data-id="${l.id}">Hapus</button>` : "") + "</td></tr>", "Belum ada pinjaman.");

  async function viewLoans() {
    [data.loans, data.books] = await Promise.all([api("/loans"), api("/books")]);
    if (isAdmin()) data.members = await api("/members");
    const bk = data.books.filter((b) => b.stock > 0).map((b) => `<option value="${b.id}">${esc(b.title)} - stok ${b.stock}</option>`).join("");
    const mem = isAdmin() ? `<label class="field">Anggota<select name="member_id" required>${data.members.map((m) => `<option value="${m.id}">${esc(m.name)} (${esc(m.nim)})</option>`).join("")}</select></label>` : "";
    return shell("loans", `<section class="panel"><h2>Pinjam buku</h2><form class="form" data-form="loans">${mem}
      <label class="field">Buku<select name="book_id" required>${bk}</select></label>${field("due_date", "Tenggat kembali", "date", plusDays(7), `min="${today()}"`)}
      <button class="btn" type="submit">Pinjam</button></form></section>
      <section class="panel"><div class="toolbar"><h2 style="margin:0">${isAdmin() ? "Semua pinjaman" : "Pinjaman saya"}</h2>${searchBar("Cari anggota atau buku")}</div><div id="slot">${loansTable()}</div></section>`);
  }

  /* ---------- Profil Tim (halaman publik, tanpa login) ---------- */
  // GANTI dengan data anggota kelompok (nama, NIM, peran, kontribusi)
  const TEAM = [
    { nama: "Nama Anggota 1", nim: "1301220001", peran: "Front-end", kontribusi: "Halaman dan antarmuka" },
    { nama: "Nama Anggota 2", nim: "1301220002", peran: "Back-end", kontribusi: "REST API Flask" },
    { nama: "Nama Anggota 3", nim: "1301220003", peran: "Deployment", kontribusi: "AWS EC2 dan Vercel" },
    { nama: "Nama Anggota 4", nim: "1301220004", peran: "Dokumentasi", kontribusi: "Laporan dan pengujian" },
  ];
  const viewProfil = () => `<header class="topbar"><div class="topbar-row">
      <h1 class="brand">Perpustakaan Kampus</h1>
      <a class="btn btn-light btn-sm" href="${token ? "#/dashboard" : "#/login"}">${token ? "Ke aplikasi" : "Masuk"}</a></div></header>
    <main class="container"><section class="panel"><h2>Profil Anggota Kelompok</h2>
      <p class="sub">Komputasi Awan dan Terdistribusi, Universitas Telkom</p>
      <div class="team">${TEAM.map((m) => `<article class="member"><div class="avatar" aria-hidden="true">${esc(m.nama.split(" ").map((w) => w[0]).slice(0, 2).join(""))}</div>
        <h3>${esc(m.nama)}</h3><div class="mono">${esc(m.nim)}</div><span class="role">${esc(m.peran)}</span><p>${esc(m.kontribusi)}</p></article>`).join("")}</div>
    </section></main>`;

  /* ---------- Router ---------- */
  const routes = { login: viewLogin, register: viewRegister, dashboard: viewDashboard, books: viewBooks, members: viewMembers, loans: viewLoans };
  async function router() {
    const name = location.hash.replace(/^#\//, "") || "";
    if (name === "profil") { view = name; $("#app").innerHTML = viewProfil(); return; }
    const isPublic = name === "login" || name === "register";
    if (!token && !isPublic) { location.hash = "#/login"; return; }
    try {
      if (token && !user) user = (await api("/me")).user;
    } catch { return; }
    if (token && isPublic) { location.hash = "#/dashboard"; return; }
    if (!routes[name] || (name === "members" && !isAdmin())) { location.hash = token ? "#/dashboard" : "#/login"; return; }
    view = name; editing = null; query = "";
    try { $("#app").innerHTML = await routes[name](); }
    catch (e) { toast(e.message, true); }
  }
  async function refresh() { try { $("#app").innerHTML = await routes[view](); } catch (e) { toast(e.message, true); } }
  async function run(fn, okMsg) { try { await fn(); await refresh(); if (okMsg) toast(okMsg); } catch (e) { toast(e.message, true); } }

  /* ---------- Event ---------- */
  document.addEventListener("submit", async (e) => {
    const form = e.target.closest("[data-form]"); if (!form) return;
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form)), kind = form.dataset.form;
    try {
      if (kind === "login") {
        const r = await api("/login", "POST", f);
        token = r.token; user = r.user;
        (f.remember ? localStorage : sessionStorage).setItem("perpus_token", token);
        location.hash = "#/dashboard"; if (view === "dashboard") router();
      } else if (kind === "register") {
        await api("/register", "POST", f); toast("Pendaftaran berhasil, silakan masuk"); location.hash = "#/login";
      } else if (kind === "loans") {
        await run(() => api("/loans", "POST", f), "Peminjaman dicatat");
      } else if (editing) {
        await run(async () => { await api(`/${kind}/${editing}`, "PUT", f); editing = null; }, "Data diubah");
      } else {
        await run(() => api("/" + kind, "POST", f), "Data ditambahkan");
      }
    } catch (err) { toast(err.message, true); }
  });

  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const id = Number(b.dataset.id), act = b.dataset.act;
    if (act === "logout") { try { await api("/logout", "POST"); } catch {} clearSession(); location.hash = "#/login"; return router(); }
    if (act === "cancel") { editing = null; return refresh(); }
    if (act === "edit") { editing = id; await refresh(); return window.scrollTo({ top: 0, behavior: "smooth" }); }
    if (act === "delete" && confirm("Hapus data ini?")) run(() => api(`/${view}/${id}`, "DELETE"), "Data dihapus");
    if (act === "return") run(() => api(`/loans/${id}/return`, "POST"), "Buku dikembalikan");
    if (act === "due") { const v = prompt("Tenggat baru (YYYY-MM-DD):"); if (v) run(() => api(`/loans/${id}`, "PUT", { due_date: v }), "Tenggat diubah"); }
  });

  document.addEventListener("input", (e) => {
    if (e.target.id !== "search") return;
    query = e.target.value;
    const fn = { books: booksTable, members: membersTable, loans: loansTable }[view];
    if (fn) $("#slot").innerHTML = fn();
  });

  window.addEventListener("hashchange", router);
  router();
})();
