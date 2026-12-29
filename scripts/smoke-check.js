const fs=require("fs");const path=require("path");const {execFileSync}=require("child_process");
const root=path.resolve(__dirname,"..");
const files=["backend/src/server.js","backend/src/config/db.js","backend/src/middleware/auth.js","backend/src/routes/auth.js","backend/src/routes/dashboard.js","backend/src/routes/transactions.js","backend/src/routes/categories.js","backend/src/routes/goals.js","backend/src/routes/settings.js","frontend/js/app.js"];
for(const file of files){const full=path.join(root,file);if(!fs.existsSync(full))throw new Error("Arquivo ausente: "+file);execFileSync(process.execPath,["--check",full],{stdio:"inherit"});}
const html=fs.readFileSync(path.join(root,"frontend/index.html"),"utf8");const js=fs.readFileSync(path.join(root,"frontend/js/app.js"),"utf8");
const ids=[...js.matchAll(/\$\("#([A-Za-z][A-Za-z0-9_-]*)"\)/g)].map(m=>m[1]);const missing=[...new Set(ids)].filter(id=>!new RegExp('id=["\\']'+id+'["\\']').test(html));
if(missing.length)throw new Error("IDs usados pelo JavaScript e ausentes no HTML: "+missing.join(", "));
for(const asset of ["css/style.css","js/app.js"])if(!fs.existsSync(path.join(root,"frontend",asset)))throw new Error("Asset ausente: "+asset);
const server=fs.readFileSync(path.join(root,"backend/src/server.js"),"utf8");
for(const route of ["auth","dashboard","transactions","categories","goals","settings"])if(!server.includes('"/api/'+route+'"'))throw new Error("Rota não registrada: "+route);
console.log("Nexora smoke-check: sintaxe, IDs, assets e rotas verificados.");
