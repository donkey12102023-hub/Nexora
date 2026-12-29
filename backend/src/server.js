require("dotenv").config();
const express=require("express");
const session=require("express-session");
const pgSession=require("connect-pg-simple")(session);
const path=require("path");
const pool=require("./config/db");
const authRoutes=require("./routes/auth");
const dashboardRoutes=require("./routes/dashboard");
const transactionRoutes=require("./routes/transactions");
const categoryRoutes=require("./routes/categories");
const goalRoutes=require("./routes/goals");
const settingsRoutes=require("./routes/settings");
const statementRoutes=require("./routes/statements");
if(!process.env.SESSION_SECRET)throw new Error("A variável SESSION_SECRET não foi configurada.");
const app=express();
app.disable("x-powered-by");
app.set("trust proxy",1);
app.use(express.json({limit:"100kb"}));
app.use(express.urlencoded({extended:true,limit:"100kb"}));
app.use("/api",(req,res,next)=>{res.setHeader("Cache-Control","no-store");next();});
app.use(session({
  store:new pgSession({pool,tableName:"user_sessions",createTableIfMissing:true}),
  secret:process.env.SESSION_SECRET,resave:false,saveUninitialized:false,
  cookie:{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:1000*60*60*24*7}
}));
app.use(express.static(path.join(__dirname,"../../frontend"),{etag:true,maxAge:0}));
app.use("/api/auth",authRoutes);
app.use("/api/dashboard",dashboardRoutes);
app.use("/api/transactions",transactionRoutes);
app.use("/api/categories",categoryRoutes);
app.use("/api/goals",goalRoutes);
app.use("/api/settings",settingsRoutes);
app.use("/api/statements",statementRoutes);
app.get("/api/health",async(req,res)=>{
  try{await pool.query("SELECT 1");res.json({status:"ok",database:"connected"});}
  catch(error){console.error("Health check database error:",error);res.status(503).json({status:"error",database:"disconnected"});}
});
app.use("/api",(req,res)=>res.status(404).json({error:"Rota de API não encontrada."}));
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"../../frontend/index.html")));
app.use((error,req,res,next)=>{
  console.error("Unhandled request error:",error);
  if(res.headersSent)return next(error);
  res.status(500).json({error:"Ocorreu um erro interno. Tente novamente."});
});
const PORT=process.env.PORT||3000;
app.listen(PORT,"0.0.0.0",()=>console.log(`Nexora iniciado na porta ${PORT}`));
