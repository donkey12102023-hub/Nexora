const express=require("express");
const pool=require("../config/db");
const requireAuth=require("../middleware/auth");
const router=express.Router();
router.get("/",requireAuth,async(req,res)=>{
  try{
    const result=await pool.query(`SELECT b.name AS business_name,u.name AS user_name,u.email,u.role,
      COALESCE(s.monthly_revenue_goal,0) AS monthly_revenue_goal,
      COALESCE(s.default_currency,'BRL') AS default_currency
      FROM users u JOIN businesses b ON b.id=u.business_id
      LEFT JOIN business_settings s ON s.business_id=b.id
      WHERE u.id=$1 AND u.business_id=$2`,[req.session.user.id,req.session.user.business_id]);
    if(!result.rowCount)return res.status(404).json({error:"Configurações não encontradas."});
    const r=result.rows[0];res.json({...r,monthly_revenue_goal:Number(r.monthly_revenue_goal)});
  }catch(error){console.error("Settings read:",error);res.status(500).json({error:"Não foi possível carregar as configurações."});}
});
router.patch("/",requireAuth,async(req,res)=>{
  const goal=Number(req.body.monthly_revenue_goal);
  if(!Number.isFinite(goal)||goal<0||goal>999999999999.99)return res.status(400).json({error:"Informe uma meta mensal válida."});
  try{
    const result=await pool.query(`INSERT INTO business_settings(business_id,monthly_revenue_goal)
      VALUES($1,$2) ON CONFLICT(business_id) DO UPDATE SET monthly_revenue_goal=EXCLUDED.monthly_revenue_goal,updated_at=NOW()
      RETURNING monthly_revenue_goal`,[req.session.user.business_id,goal]);
    res.json({monthly_revenue_goal:Number(result.rows[0].monthly_revenue_goal)});
  }catch(error){console.error("Settings update:",error);res.status(500).json({error:"Não foi possível salvar as configurações."});}
});
module.exports=router;
