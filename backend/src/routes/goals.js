const express=require("express");
const pool=require("../config/db");
const requireAuth=require("../middleware/auth");
const router=express.Router();
function validId(value){return /^\\d+$/.test(String(value))&&Number.isSafeInteger(Number(value))&&Number(value)>0;}
function validMoney(value){const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=999999999999.99;}
function validDate(value){if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+"T00:00:00Z");return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value;}
router.get("/",requireAuth,async(req,res)=>{
  try{
    const result=await pool.query(`SELECT id,name,description,target_amount,current_amount,deadline,status
      FROM financial_goals WHERE business_id=$1 ORDER BY created_at DESC`,[req.session.user.business_id]);
    res.json(result.rows.map(r=>({...r,target_amount:Number(r.target_amount),current_amount:Number(r.current_amount)})));
  }catch(error){console.error("Goals list:",error);res.status(500).json({error:"Não foi possível carregar as metas."});}
});
router.post("/",requireAuth,async(req,res)=>{
  const name=typeof req.body.name==="string"?req.body.name.trim():"";
  const target=Number(req.body.target_amount);
  const current=req.body.current_amount===undefined?0:Number(req.body.current_amount);
  const deadline=req.body.deadline||null;
  if(!name||name.length>120||!Number.isFinite(target)||target<=0||!validMoney(current)||current>target){
    return res.status(400).json({error:"Confira o nome e os valores da meta. O progresso não pode superar o objetivo."});
  }
  if(deadline&&!/^\d{4}-\d{2}-\d{2}$/.test(deadline))return res.status(400).json({error:"Data limite inválida."});
  try{
    const result=await pool.query(`INSERT INTO financial_goals(business_id,name,description,target_amount,current_amount,deadline)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING id,name,description,target_amount,current_amount,deadline,status`,
      [req.session.user.business_id,name,req.body.description||null,target,current,deadline]);
    const r=result.rows[0];res.status(201).json({...r,target_amount:Number(r.target_amount),current_amount:Number(r.current_amount)});
  }catch(error){console.error("Goal create:",error);res.status(500).json({error:"Não foi possível criar a meta."});}
});
router.patch("/:id",requireAuth,async(req,res)=>{
  if(!validId(req.params.id))return res.status(400).json({error:"Identificador de meta inválido."});
  const current=Number(req.body.current_amount);
  const status=req.body.status;
  if(!validMoney(current)||!["active","completed","archived"].includes(status)){
    return res.status(400).json({error:"Informe um progresso e uma situação válidos."});
  }
  try{
    const result=await pool.query(`UPDATE financial_goals SET current_amount=$1,
      status=CASE WHEN $2='active' AND $1>=target_amount THEN 'completed' ELSE $2 END,
      updated_at=NOW()
      WHERE id=$3 AND business_id=$4 RETURNING id,name,description,target_amount,current_amount,deadline,status`,
      [current,status,req.params.id,req.session.user.business_id]);
    if(!result.rowCount)return res.status(404).json({error:"Meta não encontrada."});
    const r=result.rows[0];res.json({...r,target_amount:Number(r.target_amount),current_amount:Number(r.current_amount)});
  }catch(error){console.error("Goal update:",error);res.status(500).json({error:"Não foi possível atualizar a meta."});}
});
router.delete("/:id",requireAuth,async(req,res)=>{
  if(!validId(req.params.id))return res.status(400).json({error:"Identificador de meta inválido."});
  try{
    const result=await pool.query("DELETE FROM financial_goals WHERE id=$1 AND business_id=$2 RETURNING id",[req.params.id,req.session.user.business_id]);
    if(!result.rowCount)return res.status(404).json({error:"Meta não encontrada."});
    res.json({message:"Meta excluída."});
  }catch(error){console.error("Goal delete:",error);res.status(500).json({error:"Não foi possível excluir a meta."});}
});
module.exports=router;
