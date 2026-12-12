// Alamat backend. Saat pengembangan lokal backend berjalan di port 5000.
// Di EC2 (scripts/deploy_ec2.sh) nilai ini diganti "" agar memakai origin yang sama (Nginx -> /api).
window.APP_CONFIG = { API_BASE: "http://localhost:5000" };
