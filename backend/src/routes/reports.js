const express=require("express");
const pool=require("../config/db");
const requireAuth=require("../middleware/auth");
const router=express.Router();
router.get("/",requireAuth,async(req,res)=>{
  try{
    const result=await pool.query(`SELECT id,title,period_start,period_end,content,published_at,updated_at
      FROM financial_reports WHERE business_id=$1 AND status='published'
      ORDER BY published_at DESC NULLS LAST,updated_at DESC`,[req.session.user.business_id]);
    res.json(result.rows);
  }catch(error){
    if(error.code==="42P01")return res.status(503).json({error:"Os relatórios ainda não estão disponíveis."});
    console.error("Client reports:",error);res.status(500).json({error:"Não foi possível carregar os relatórios."});
  }
});
module.exports=router;
