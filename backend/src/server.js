require("dotenv").config();
const express=require("express");
const session=require("express-session");
const pgSession=require("connect-pg-simple")(session);
const path=require("path");
const crypto=require("crypto");
const pool=require("./config/db");
const authRoutes=require("./routes/auth");
const dashboardRoutes=require("./routes/dashboard");
const transactionRoutes=require("./routes/transactions");
const categoryRoutes=require("./routes/categories");
const goalRoutes=require("./routes/goals");
const settingsRoutes=require("./routes/settings");
const statementRoutes=require("./routes/statements");
const adminRoutes=require("./routes/admin");
const reportRoutes=require("./routes/reports");
if(!process.env.SESSION_SECRET)throw new Error("A variável SESSION_SECRET não foi configurada.");
const app=express();
app.disable("x-powered-by");
app.set("trust proxy",1);
app.use(express.json({limit:"100kb"}));
app.use(express.urlencoded({extended:true,limit:"100kb"}));
app.use("/api",(req,res,next)=>{res.setHeader("Cache-Control","no-store");next();});
const sessionStore=new pgSession({pool,tableName:"user_sessions",createTableIfMissing:true});
const sessionOptions={store:sessionStore,secret:process.env.SESSION_SECRET,name:"nexora.client.sid",resave:false,saveUninitialized:false,cookie:{httpOnly:true,secure:"auto",sameSite:"lax",path:"/",maxAge:1000*60*60*24*7}};
const adminSessionOptions={...sessionOptions,name:"nexora.admin.sid",cookie:{...sessionOptions.cookie,path:"/api/admin",maxAge:1000*60*60*8}};
// Cada requisição deve passar por apenas um middleware de sessão.
// Isso evita que o cookie administrativo sobrescreva o cookie da sessão do cliente.
const clientSession=session(sessionOptions);
const adminSession=session(adminSessionOptions);
app.use((req,res,next)=>{
  if(req.path.startsWith("/api/admin"))return next();
  return clientSession(req,res,next);
});
app.use("/api/admin",adminSession);

// Diagnóstico temporário de autenticação: não registra senhas, cookies ou IDs de sessão.
app.use((req,res,next)=>{
  const watched=["/api/auth/login","/api/auth/me","/api/dashboard","/api/categories"];
  if(!watched.includes(req.path))return next();
  const started=Date.now();
  const originalUrl=req.originalUrl;
  res.on("finish",()=>{
    const cookieHeader=req.headers.cookie||"";
    const cookieParts=cookieHeader.split(";").map(part=>part.trim()).filter(Boolean);
    const clientCookies=cookieParts.filter(part=>part.startsWith("nexora.client.sid="));
    const cookieValue=clientCookies[0]?.slice("nexora.client.sid=".length)||"";
    const setCookieHeader=res.getHeader("Set-Cookie");
    const setCookieLine=Array.isArray(setCookieHeader)?setCookieHeader.find(value=>value.startsWith("nexora.client.sid=")):setCookieHeader;
    const setCookieValue=typeof setCookieLine==="string"&&setCookieLine.startsWith("nexora.client.sid=")
      ? setCookieLine.slice("nexora.client.sid=".length).split(";")[0]
      : "";
    const fingerprint=value=>value
      ? crypto.createHash("sha256").update(value).digest("hex").slice(0,12)
      : null;
    const sessionFingerprint=fingerprint(req.sessionID);
    const setCookieLines=Array.isArray(setCookieHeader)?setCookieHeader:(typeof setCookieHeader==="string"?[setCookieHeader]:[]);
    const clientSetCookie=setCookieLines.find(value=>value.startsWith("nexora.client.sid="))||"";
    const cookieAttributes=clientSetCookie.split(";").slice(1).map(value=>value.trim().split("=")[0].toLowerCase()).filter(Boolean);
    console.log("[AUTH_DIAG]",JSON.stringify({
      method:req.method,
      path:originalUrl,
      status:res.statusCode,
      host:req.headers.host||null,
      origin:req.headers.origin||null,
      refererOrigin:req.headers.referer?(()=>{try{return new URL(req.headers.referer).origin}catch{return "invalid"}})():null,
      clientCookieReceived:clientCookies.length>0,
      clientCookieCount:clientCookies.length,
      clientCookieFingerprint:fingerprint(cookieValue),
      sessionFingerprint,
      setCookieFingerprint:fingerprint(setCookieValue),
      cookieAttributes,
      cookieAttributeValues:Object.fromEntries(clientSetCookie.split(";").slice(1).map(value=>value.trim()).filter(Boolean).map(value=>{const parts=value.split("=");return [parts[0].toLowerCase(),parts.length>1?parts.slice(1).join("="):true];})),
      nodeEnv:process.env.NODE_ENV||null,
      requestIsSecure:Boolean(req.secure),
      forwardedProto:req.headers["x-forwarded-proto"]||null,
      sessionLoaded:Boolean(req.session),
      userLoaded:Boolean(req.session&&req.session.user),
      sessionCookieSet:Boolean(setCookieValue),
      durationMs:Date.now()-started
    }));
  });
  next();
});
app.use(express.static(path.join(__dirname,"../../frontend"),{etag:true,maxAge:0}));
app.use("/api/auth",authRoutes);
app.use("/api/dashboard",dashboardRoutes);
app.use("/api/transactions",transactionRoutes);
app.use("/api/categories",categoryRoutes);
app.use("/api/goals",goalRoutes);
app.use("/api/settings",settingsRoutes);
app.use("/api/statements",statementRoutes);
app.use("/api/admin",adminRoutes);
app.use("/api/reports",reportRoutes);
app.get("/api/health",async(req,res)=>{
  try{await pool.query("SELECT 1");res.json({status:"ok",database:"connected"});}
  catch(error){console.error("Health check database error:",error);res.status(503).json({status:"error",database:"disconnected"});}
});
app.use("/api",(req,res)=>res.status(404).json({error:"Rota de API não encontrada."}));
app.get("/admin", (req,res)=>res.sendFile(path.join(__dirname,"../../frontend/admin/index.html")));
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"../../frontend/index.html")));
app.use((error,req,res,next)=>{
  console.error("Unhandled request error:",error);
  if(res.headersSent)return next(error);
  res.status(500).json({error:"Ocorreu um erro interno. Tente novamente."});
});
const PORT=process.env.PORT||3000;
app.listen(PORT,"0.0.0.0",()=>console.log(`Nexora iniciado na porta ${PORT}`));
