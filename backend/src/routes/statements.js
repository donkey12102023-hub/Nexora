const express=require("express");
const multer=require("multer");
const nodemailer=require("nodemailer");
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
 if(!process.env.SMTP_USER||!process.env.SMTP_PASS)return res.status(503).json({error:"O recebimento de extratos ainda não está configurado. Tente novamente mais tarde."});
 const port=Number(process.env.SMTP_PORT||465);
 const transporter=nodemailer.createTransport({host:process.env.SMTP_HOST||"smtp.gmail.com",port,secure:process.env.SMTP_SECURE?process.env.SMTP_SECURE==="true":port===465,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
 const filename=req.file.originalname.replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,120)||"extrato";
 try{
  await transporter.sendMail({from:process.env.SMTP_USER,to:process.env.STATEMENTS_TO||"Nexoraassessoriass@gmail.com",replyTo:process.env.SMTP_USER,subject:"Novo extrato para análise — "+(req.session.user.business_name||"Comércio"),text:"Novo extrato enviado pelo painel Nexora.\n\nComércio: "+(req.session.user.business_name||"Não informado")+"\nResponsável: "+(req.session.user.name||"Não informado")+"\nE-mail da conta: "+(req.session.user.email||"Não informado")+"\nID da conta: "+req.session.user.id+"\n\nO arquivo está anexado.",attachments:[{filename,content:req.file.buffer,contentType:req.file.mimetype}]});
  recent.push(now);attempts.set(key,recent);res.json({message:"Extrato enviado com sucesso. Nossa equipe poderá iniciar a análise."});
 }catch(error){console.error("Falha ao encaminhar extrato por e-mail:",error.message);res.status(502).json({error:"Não foi possível enviar o extrato agora. Tente novamente mais tarde."});}
 finally{transporter.close();}
});
module.exports=router;
