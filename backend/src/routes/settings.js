const express=require("express");
const pool=require("../config/db");
const requireAuth=require("../middleware/auth");
const router=express.Router();

router.get("/",requireAuth,async(req,res)=>{
  try{
    const result=await pool.query("SELECT b.name AS business_name,u.name AS user_name,u.email,u.role,COALESCE(s.monthly_revenue_goal,0) AS monthly_revenue_goal,COALESCE(s.default_currency,'BRL') AS default_currency FROM users u JOIN businesses b ON b.id=u.business_id LEFT JOIN business_settings s ON s.business_id=b.id WHERE u.id=$1 AND u.business_id=$2",[req.session.user.id,req.session.user.business_id]);
    if(!result.rowCount)return res.status(404).json({error:"Configurações não encontradas."});
    const r=result.rows[0];
    res.json({...r,monthly_revenue_goal:Number(r.monthly_revenue_goal)});
  }catch(error){
    console.error("Settings read:",error);
    res.status(500).json({error:"Não foi possível carregar as configurações."});
  }
});

router.patch("/",requireAuth,async(req,res)=>{
  const body=req.body||{};
  const hasUserName=Object.prototype.hasOwnProperty.call(body,"user_name");
  const hasBusinessName=Object.prototype.hasOwnProperty.call(body,"business_name");
  const hasGoal=Object.prototype.hasOwnProperty.call(body,"monthly_revenue_goal");
  if(!hasUserName&&!hasBusinessName&&!hasGoal)return res.status(400).json({error:"Nenhuma configuração foi informada."});
  const userName=hasUserName&&typeof body.user_name==="string"?body.user_name.trim():null;
  const businessName=hasBusinessName&&typeof body.business_name==="string"?body.business_name.trim():null;
  const goal=hasGoal?Number(body.monthly_revenue_goal):null;
  if(hasUserName&&(!userName||userName.length>150))return res.status(400).json({error:"Informe um nome de usuário entre 1 e 150 caracteres."});
  if(hasBusinessName&&(!businessName||businessName.length>150))return res.status(400).json({error:"Informe um nome de comércio entre 1 e 150 caracteres."});
  if(hasBusinessName&&req.session.user.role!=="owner")return res.status(403).json({error:"Somente o proprietário pode alterar o nome do comércio."});
  if(hasGoal&&(!Number.isFinite(goal)||goal<0||goal>999999999999.99))return res.status(400).json({error:"Informe uma meta mensal válida."});
  const client=await pool.connect();
  let transactionOpen=false;
  try{
    await client.query("BEGIN");
    transactionOpen=true;
    const businessId=req.session.user.business_id;
    if(hasUserName){
      const updated=await client.query("UPDATE users SET name=$1 WHERE id=$2 AND business_id=$3 RETURNING id",[userName,req.session.user.id,businessId]);
      if(!updated.rowCount)throw new Error("Usuário não encontrado para esta empresa.");
    }
    if(hasBusinessName){
      const updated=await client.query("UPDATE businesses SET name=$1 WHERE id=$2 RETURNING id",[businessName,businessId]);
      if(!updated.rowCount)throw new Error("Comércio não encontrado.");
    }
    if(hasGoal){
      await client.query("INSERT INTO business_settings(business_id,monthly_revenue_goal) VALUES($1,$2) ON CONFLICT(business_id) DO UPDATE SET monthly_revenue_goal=EXCLUDED.monthly_revenue_goal,updated_at=NOW()",[businessId,goal]);
    }
    await client.query("COMMIT");
    transactionOpen=false;
    if(hasUserName)req.session.user.name=userName;
    if(hasBusinessName)req.session.user.business_name=businessName;
    req.session.save(saveError=>{
      if(saveError){console.error("Settings session save:",saveError);return res.status(500).json({error:"Os dados foram salvos, mas não foi possível atualizar a sessão. Entre novamente."});}
      res.json({user_name:req.session.user.name,business_name:req.session.user.business_name,monthly_revenue_goal:goal});
    });
  }catch(error){
    if(transactionOpen)await client.query("ROLLBACK").catch(()=>{});
    console.error("Settings update:",error);
    res.status(500).json({error:"Não foi possível salvar as configurações."});
  }finally{client.release();}
});
module.exports=router;
