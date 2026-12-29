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
const server = fs.readFileSync(path.join(root, "backend/src/server.js"), "utf8");
for (const route of ["auth", "dashboard", "transactions", "categories", "goals", "settings", "statements"]) {
  if (!server.includes(`"/api/${route}"`)) throw new Error("Rota não registrada: " + route);
}
console.log("Nexora smoke-check: sintaxe, IDs, assets e rotas verificados.");
