const express=require("express");
const multer=require("multer");
const requireAuth=require("../middleware/auth");
const router=express.Router();

const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:15*1024*1024,files:1},fileFilter:(req,file,cb)=>{
 const ext=(file.originalname.split(".").pop()||"").toLowerCase();
 const allowed={pdf:["application/pdf"],ofx:["application/x-ofx","application/ofx","application/octet-stream","text/plain"],csv:["text/csv","application/vnd.ms-excel","application/csv","text/plain","application/octet-stream"]};
 if(!allowed[ext]||!allowed[ext].includes(file.mimetype))return cb(new Error("Formato não permitido. Envie PDF, OFX ou CSV."));
 cb(null,true);
}});

const attempts=new Map();

function validContent(file){
 const ext=file.originalname.split(".").pop().toLowerCase(),b=file.buffer;
 if(ext==="pdf")return b.subarray(0,5).toString("ascii")==="%PDF-";
 const value=b.toString("utf8");
 if(value.includes("\u0000"))return false;
 if(ext==="ofx")return /OFXHEADER:|<OFX[\s>]/i.test(value);
 return value.trim().length>0&&value.split(/\r?\n/).length>=2&&/[;,]/.test(value);
}

router.post("/upload",requireAuth,(req,res,next)=>upload.single("statement")(req,res,error=>{
 if(error)return res.status(error.code==="LIMIT_FILE_SIZE"?413:400).json({error:error.code==="LIMIT_FILE_SIZE"?"O arquivo ultrapassa o limite de 15 MB.":error.message||"Não foi possível receber o arquivo."});
 next();
}),async(req,res)=>{
 if(!req.file)return res.status(400).json({error:"Selecione um arquivo para enviar."});
 if(!validContent(req.file))return res.status(400).json({error:"O conteúdo não corresponde a um extrato PDF, OFX ou CSV válido."});

 const key=String(req.session.user.id),now=Date.now(),recent=(attempts.get(key)||[]).filter(t=>now-t<600000);
 if(recent.length>=3)return res.status(429).json({error:"Limite de envios atingido. Aguarde 10 minutos."});

 const endpoint=process.env.APPS_SCRIPT_URL;
 const token=process.env.APPS_SCRIPT_TOKEN;
 if(!endpoint||!token)return res.status(503).json({error:"O recebimento de extratos ainda não foi configurado. Tente novamente mais tarde."});

 const filename=req.file.originalname.replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,120)||"extrato";
 const user=req.session.user;
 const payload={
  token,
  filename,
  mimeType:req.file.mimetype,
  fileBase64:req.file.buffer.toString("base64"),
  businessName:String(user.business_name||"Não informado").slice(0,150),
  userName:String(user.name||"Não informado").slice(0,150),
  userEmail:String(user.email||"Não informado").slice(0,254),
  userId:String(user.id).slice(0,80)
 };

 try{
  const response=await fetch(endpoint,{
   method:"POST",
   headers:{"Content-Type":"application/json"},
   body:JSON.stringify(payload),
   signal:AbortSignal.timeout(90000),
   redirect:"follow"
  });
  const responseText=await response.text();
  let result;
  try {
   result = JSON.parse(responseText);
  } catch {
   const contentType = response.headers.get("content-type") || "desconhecido";
   let finalHost = "desconhecido";
   try { finalHost = new URL(response.url).hostname; } catch {}
   const titleMatch = responseText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
   const pageTitle = titleMatch
    ? titleMatch[1].replace(/<[^>]+>/g, "").trim().slice(0, 100)
    : "sem título";
   console.error("Resposta não JSON do Apps Script:", {
    status: response.status,
    contentType,
    finalHost,
    pageTitle
   });
   throw new Error("O serviço do Google retornou uma resposta inesperada.");
  }
  if(!response.ok||result.success!==true)throw new Error(result.error||"O Google não confirmou o envio do e-mail.");

  recent.push(now);attempts.set(key,recent);
  res.json({message:"Extrato enviado com sucesso. Nossa equipe poderá iniciar a análise."});
 }catch(error){
  console.error("Falha ao encaminhar extrato pelo Google Apps Script:",error.name==="TimeoutError"?"tempo limite excedido":error.message);
  res.status(502).json({error:"Não foi possível concluir o envio do extrato. Tente novamente mais tarde."});
 }
});

module.exports=router;
