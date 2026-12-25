
const express = require("express");
const pool = require("../config/db");
const requireAuth = require("../middleware/auth");

const router = express.Router();

router.get("/", requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                COALESCE(SUM(
                    CASE WHEN type = 'income' AND status = 'paid'
                    THEN amount ELSE 0 END
                ), 0) AS income,

                COALESCE(SUM(
                    CASE WHEN type = 'expense' AND status = 'paid'
                    THEN amount ELSE 0 END
                ), 0) AS expenses,

                COUNT(*) FILTER (
                    WHERE status <> 'cancelled'
                ) AS total_transactions

             FROM transactions
             WHERE business_id = $1
               AND transaction_date >= date_trunc('month', CURRENT_DATE)
               AND transaction_date < date_trunc('month', CURRENT_DATE)
                   + INTERVAL '1 month'`,
            [req.session.user.business_id]
        );

        const income = Number(result.rows[0].income);
        const expenses = Number(result.rows[0].expenses);

        res.json({
            income,
            expenses,
            balance: income - expenses,
            totalTransactions: Number(
                result.rows[0].total_transactions
            )
        });

    } catch (error) {
        console.error("Erro no dashboard:", error);

        res.status(500).json({
            error: "Erro ao carregar o dashboard."
        });
    }
});

module.exports = router;
