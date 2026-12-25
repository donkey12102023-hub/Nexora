const express = require("express");
const pool = require("../config/db");
const requireAuth = require("../middleware/auth");

const router = express.Router();

router.get("/", requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT id, description, type, amount, transaction_date
             FROM transactions
             WHERE business_id = $1
             ORDER BY transaction_date DESC, id DESC
             LIMIT 100`,
            [req.session.user.business_id]
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Erro ao buscar transações."
        });
    }
});

router.post("/", requireAuth, async (req, res) => {
    const { description, type, amount, transaction_date } = req.body;

    const numericAmount = Number(amount);

    if (
        !description ||
        !["income", "expense"].includes(type) ||
        !Number.isFinite(numericAmount) ||
        numericAmount <= 0
    ) {
        return res.status(400).json({
            error: "Informe descrição, tipo e valor válido."
        });
    }

    const date = transaction_date || new Date().toISOString().slice(0, 10);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({
            error: "Data inválida."
        });
    }

    try {
        const result = await pool.query(
            `INSERT INTO transactions
            (business_id, description, type, amount, transaction_date)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id, description, type, amount, transaction_date`,
            [
                req.session.user.business_id,
                String(description).trim(),
                type,
                numericAmount,
                date
            ]
        );

        res.status(201).json(result.rows[0]);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Erro ao salvar transação."
        });
    }
});

router.delete("/:id", requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            `DELETE FROM transactions
             WHERE id = $1 AND business_id = $2
             RETURNING id`,
            [
                req.params.id,
                req.session.user.business_id
            ]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({
                error: "Transação não encontrada."
            });
        }

        res.json({ message: "Transação excluída." });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Erro ao excluir transação."
        });
    }
});

module.exports = router;
