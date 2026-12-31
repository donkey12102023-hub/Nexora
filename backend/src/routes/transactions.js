const express=require("express");
const pool=require("../config/db");
const requireAuth=require("../middleware/auth");
const router=express.Router();
function validId(value){return /^\d+$/.test(String(value))&&Number.isSafeInteger(Number(value))&&Number(value)>0;}
function validDate(value){if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+"T00:00:00Z");return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value;}
router.get("/",requireAuth,async(req,res)=>{
  const businessId=req.session.user.business_id;
  try{
    const values=[businessId];let filter="";
    if(["income","expense"].includes(req.query.type)){values.push(req.query.type);filter+=" AND t.type=$"+values.length;}
    if(["paid","pending","cancelled"].includes(req.query.status)){values.push(req.query.status);filter+=" AND t.status=$"+values.length;}
    const result=await pool.query(`SELECT t.id,t.description,t.type,t.amount,t.transaction_date,t.due_date,t.status,t.payment_method,t.category_id,
      COALESCE(c.name,'Sem categoria') AS category
      FROM transactions t LEFT JOIN financial_categories c ON c.id=t.category_id AND c.business_id=t.business_id
      WHERE t.business_id=$1 ${filter}
      ORDER BY t.transaction_date DESC,t.id DESC LIMIT 200`,values);
    res.json(result.rows.map(r=>({...r,amount:Number(r.amount)})));
  }catch(error){console.error("Transactions list:",error);res.status(500).json({error:"Não foi possível carregar as transações."});}
});
router.post("/",requireAuth,async(req,res)=>{
  const description=typeof req.body.description==="string"?req.body.description.trim():"";
  const type=req.body.type;const amount=Number(req.body.amount);
  const date=req.body.transaction_date||new Date().toISOString().slice(0,10);
  const status=req.body.status||"paid";const categoryId=req.body.category_id?Number(req.body.category_id):null;
  if(!description||description.length>180||!["income","expense"].includes(type)||!Number.isFinite(amount)||amount<=0||amount>999999999999.99||!validDate(date)||!["paid","pending"].includes(status)){
    return res.status(400).json({error:"Confira descrição, tipo, valor, data e situação da transação."});
  }
  if(categoryId!==null&&(!Number.isSafeInteger(categoryId)||categoryId<=0))return res.status(400).json({error:"Categoria inválida."});
  try{
    if(categoryId!==null){
      const category=await pool.query("SELECT id FROM financial_categories WHERE id=$1 AND business_id=$2 AND kind=$3 AND is_active=true",[categoryId,req.session.user.business_id,type]);
      if(!category.rowCount)return res.status(400).json({error:"Selecione uma categoria ativa do mesmo tipo da transação."});
    }
    const result=await pool.query(`INSERT INTO transactions
      (business_id,description,type,amount,transaction_date,competence_date,status,paid_at,category_id,created_by)
      VALUES($1,$2,$3,$4,$5,$5,$6::varchar,CASE WHEN $6::varchar='paid' THEN NOW() ELSE NULL END,$7,$8)
      RETURNING id,description,type,amount,transaction_date,status,category_id`,
      [req.session.user.business_id,description,type,amount,date,status,categoryId,req.session.user.id]);
    res.status(201).json({...result.rows[0],amount:Number(result.rows[0].amount)});
  }catch(error){
    if(error.code==="23503")return res.status(400).json({error:"A categoria selecionada não pertence a este comércio."});
    console.error("Transaction create:",error);res.status(500).json({error:"Não foi possível salvar a transação."});
  }
});
router.patch("/:id",requireAuth,async(req,res)=>{
  if(!validId(req.params.id))return res.status(400).json({error:"Identificador de transação inválido."});
  const status=req.body.status;
  if(!["paid","pending","cancelled"].includes(status))return res.status(400).json({error:"Situação inválida."});
  try{
    const result=await pool.query(`UPDATE transactions SET status=$1,
      paid_at=CASE WHEN $1='paid' THEN COALESCE(paid_at,NOW()) ELSE NULL END,updated_at=NOW()
      WHERE id=$2 AND business_id=$3 RETURNING id,status`,
      [status,req.params.id,req.session.user.business_id]);
    if(!result.rowCount)return res.status(404).json({error:"Transação não encontrada."});
    res.json(result.rows[0]);
  }catch(error){console.error("Transaction update:",error);res.status(500).json({error:"Não foi possível atualizar a transação."});}
});
router.delete("/:id",requireAuth,async(req,res)=>{
  if(!validId(req.params.id))return res.status(400).json({error:"Identificador de transação inválido."});
  try{
    const result=await pool.query("DELETE FROM transactions WHERE id=$1 AND business_id=$2 RETURNING id",[req.params.id,req.session.user.business_id]);
    if(!result.rowCount)return res.status(404).json({error:"Transação não encontrada."});
    res.json({message:"Transação excluída."});
  }catch(error){console.error("Transaction delete:",error);res.status(500).json({error:"Não foi possível excluir a transação."});}
});
module.exports=router;
