// Alamat backend.
// - Lokal: backend Flask di port 5000.
// - Vercel / EC2: "" (origin yang sama). Di Vercel, /api diteruskan ke backend lewat vercel.json.
const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
window.APP_CONFIG = { API_BASE: isLocal ? "http://localhost:5000" : "" };
