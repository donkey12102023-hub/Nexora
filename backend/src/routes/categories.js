const express=require("express");
const pool=require("../config/db");
const requireAuth=require("../middleware/auth");
const router=express.Router();
function validId(value){return /^\\d+$/.test(String(value))&&Number.isSafeInteger(Number(value))&&Number(value)>0;}

router.get("/",requireAuth,async(req,res)=>{
  try{
    const result=await pool.query("SELECT id,name,kind,description,is_active FROM financial_categories WHERE business_id=$1 ORDER BY kind,name",[req.session.user.business_id]);
    res.json(result.rows);
  }catch(error){console.error("Categories list:",error);res.status(500).json({error:"Não foi possível carregar as categorias."});}
});

router.post("/",requireAuth,async(req,res)=>{
  const name=typeof req.body.name==="string"?req.body.name.trim():"";
  const kind=req.body.kind;
  const description=typeof req.body.description==="string"?req.body.description.trim():null;
  if(!name||name.length>100||!["income","expense"].includes(kind)){
    return res.status(400).json({error:"Informe um nome de até 100 caracteres e um tipo válido."});
  }
  try{
    const result=await pool.query(`INSERT INTO financial_categories(business_id,name,kind,description)
      VALUES($1,$2,$3,$4) RETURNING id,name,kind,description,is_active`,
      [req.session.user.business_id,name,kind,description||null]);
    res.status(201).json(result.rows[0]);
  }catch(error){
    if(error.code==="23505")return res.status(409).json({error:"Já existe uma categoria com esse nome e tipo."});
    console.error("Category create:",error);res.status(500).json({error:"Não foi possível criar a categoria."});
  }
});

router.patch("/:id",requireAuth,async(req,res)=>{
  if(!validId(req.params.id))return res.status(400).json({error:"Identificador de categoria inválido."});
  const active=req.body.is_active;
  if(typeof active!=="boolean")return res.status(400).json({error:"Estado da categoria inválido."});
  try{
    const result=await pool.query(`UPDATE financial_categories SET is_active=$1
      WHERE id=$2 AND business_id=$3 RETURNING id,name,kind,description,is_active`,
      [active,req.params.id,req.session.user.business_id]);
    if(!result.rowCount)return res.status(404).json({error:"Categoria não encontrada."});
    res.json(result.rows[0]);
  }catch(error){console.error("Category update:",error);res.status(500).json({error:"Não foi possível atualizar a categoria."});}
});
module.exports=router;
