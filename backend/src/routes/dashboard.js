const express = require("express");
const pool = require("../config/db");
const requireAuth = require("../middleware/auth");
const router = express.Router();

router.get("/", requireAuth, async (req, res) => {
  const businessId = req.session.user.business_id;
  try {
    const [summaryResult, flowResult, categoryResult, goalsResult, recentResult, settingsResult] = await Promise.all([
      pool.query(`
        SELECT
          COALESCE(SUM(amount) FILTER (WHERE type='income' AND status='paid'),0) AS income,
          COALESCE(SUM(amount) FILTER (WHERE type='expense' AND status='paid'),0) AS expenses,
          COALESCE(SUM(amount) FILTER (WHERE type='income' AND status='pending'),0) AS pending_income,
          COALESCE(SUM(amount) FILTER (WHERE type='expense' AND status='pending'),0) AS pending_expenses,
          COUNT(*) FILTER (WHERE status <> 'cancelled') AS total_transactions
        FROM transactions
        WHERE business_id=$1
          AND transaction_date >= date_trunc('month', CURRENT_DATE)
          AND transaction_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'`, [businessId]),
      pool.query(`
        WITH months AS (
          SELECT date_trunc('month', CURRENT_DATE) - (n * INTERVAL '1 month') AS month_start
          FROM generate_series(5,0,-1) AS g(n)
        )
        SELECT to_char(m.month_start,'YYYY-MM') AS month,
          COALESCE(SUM(t.amount) FILTER (WHERE t.type='income' AND t.status='paid'),0) AS income,
          COALESCE(SUM(t.amount) FILTER (WHERE t.type='expense' AND t.status='paid'),0) AS expenses
        FROM months m
        LEFT JOIN transactions t ON t.business_id=$1
          AND t.transaction_date >= m.month_start
          AND t.transaction_date < m.month_start + INTERVAL '1 month'
        GROUP BY m.month_start ORDER BY m.month_start`, [businessId]),
      pool.query(`
        SELECT COALESCE(c.name,'Sem categoria') AS category,
          SUM(t.amount) AS total
        FROM transactions t
        LEFT JOIN financial_categories c ON c.id=t.category_id AND c.business_id=t.business_id
        WHERE t.business_id=$1 AND t.type='expense' AND t.status='paid'
          AND t.transaction_date >= date_trunc('month', CURRENT_DATE)
          AND t.transaction_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'
        GROUP BY c.name ORDER BY total DESC LIMIT 6`, [businessId]),
      pool.query(`
        SELECT id, name, target_amount, current_amount, deadline, status
        FROM financial_goals WHERE business_id=$1 AND status='active'
        ORDER BY deadline NULLS LAST, created_at DESC LIMIT 5`, [businessId]),
      pool.query(`
        SELECT t.id, t.description, t.type, t.amount, t.transaction_date, t.status,
          COALESCE(c.name,'Sem categoria') AS category
        FROM transactions t
        LEFT JOIN financial_categories c ON c.id=t.category_id AND c.business_id=t.business_id
        WHERE t.business_id=$1 AND t.status <> 'cancelled'
        ORDER BY t.transaction_date DESC, t.id DESC LIMIT 6`, [businessId]),
      pool.query("SELECT monthly_revenue_goal FROM business_settings WHERE business_id=$1", [businessId])
    ]);
    const s=summaryResult.rows[0];
    const income=Number(s.income), expenses=Number(s.expenses);
    res.json({
      summary:{income,expenses,balance:income-expenses,pendingIncome:Number(s.pending_income),pendingExpenses:Number(s.pending_expenses),totalTransactions:Number(s.total_transactions),monthlyRevenueGoal:Number(settingsResult.rows[0]?.monthly_revenue_goal||0)},
      cashFlow:flowResult.rows.map(r=>({month:r.month,income:Number(r.income),expenses:Number(r.expenses)})),
      expenseCategories:categoryResult.rows.map(r=>({category:r.category,total:Number(r.total)})),
      goals:goalsResult.rows.map(r=>({...r,target_amount:Number(r.target_amount),current_amount:Number(r.current_amount)})),
      recentTransactions:recentResult.rows.map(r=>({...r,amount:Number(r.amount)}))
    });
  } catch(error) {
    console.error("Dashboard error:",error);
    res.status(500).json({error:"Não foi possível carregar o painel financeiro."});
  }
});
module.exports=router;
