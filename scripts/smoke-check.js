const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

// Automated static verification for the Nexora release branch.
const root = path.resolve(__dirname, "..");
const files = [
  "backend/src/server.js",
  "backend/src/config/db.js",
  "backend/src/middleware/auth.js",
  "backend/src/routes/auth.js",
  "backend/src/routes/dashboard.js",
  "backend/src/routes/transactions.js",
  "backend/src/routes/categories.js",
  "backend/src/routes/goals.js",
  "backend/src/routes/settings.js",
  "backend/src/routes/statements.js",
  "backend/src/routes/admin.js",
  "backend/src/routes/reports.js",
  "backend/src/middleware/adminAuth.js",
  "frontend/admin/admin.js",
  "frontend/js/app.js"
];

for (const file of files) {
  const fullPath = path.join(root, file);
  if (!fs.existsSync(fullPath)) throw new Error("Arquivo ausente: " + file);
  execFileSync(process.execPath, ["--check", fullPath], { stdio: "inherit" });
}

const html = fs.readFileSync(path.join(root, "frontend/index.html"), "utf8");
const js = fs.readFileSync(path.join(root, "frontend/js/app.js"), "utf8");
const ids = [...js.matchAll(/\$\("#([A-Za-z][A-Za-z0-9_-]*)"\)/g)].map(match => match[1]);
const missing = [...new Set(ids)].filter(id =>
  !html.includes(`id="${id}"`) && !html.includes(`id='${id}'`)
);
if (missing.length) throw new Error("IDs ausentes no HTML: " + missing.join(", "));

for (const asset of ["css/style.css", "js/app.js"]) {
  if (!fs.existsSync(path.join(root, "frontend", asset))) throw new Error("Asset ausente: " + asset);
}
const adminHtml = fs.readFileSync(path.join(root, "frontend/admin/index.html"), "utf8");
const adminJs = fs.readFileSync(path.join(root, "frontend/admin/admin.js"), "utf8");
const adminIds = [...adminJs.matchAll(/\$\("#([A-Za-z][A-Za-z0-9_-]*)"\)/g)].map(match => match[1]);
const missingAdmin = [...new Set(adminIds)].filter(id => !adminHtml.includes(`id="${id}"`) && !adminHtml.includes(`id='${id}'`));
if (missingAdmin.length) throw new Error("IDs ausentes no HTML administrativo: " + missingAdmin.join(", "));
const server = fs.readFileSync(path.join(root, "backend/src/server.js"), "utf8");
for (const route of ["auth", "dashboard", "transactions", "categories", "goals", "settings", "statements", "admin", "reports"]) {
  if (!server.includes(`"/api/${route}"`)) throw new Error("Rota não registrada: " + route);
}
if (!fs.existsSync(path.join(root, "database/migrations/20261229_nexora_admin_reports.sql"))) throw new Error("Migração administrativa ausente.");
console.log("Nexora smoke-check: sintaxe, IDs, assets, migração e rotas verificados.");
