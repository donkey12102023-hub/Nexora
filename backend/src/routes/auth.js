const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../config/db");

const router = express.Router();

router.post("/register", async (req, res) => {
    const { name, email, password, businessName } = req.body;

    if (!name || !email || !password || !businessName) {
        return res.status(400).json({
            error: "Preencha todos os campos."
        });
    }

    if (password.length < 8) {
        return res.status(400).json({
            error: "A senha precisa ter pelo menos 8 caracteres."
        });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const existing = await client.query(
            "SELECT id FROM users WHERE email = $1",
            [normalizedEmail]
        );

        if (existing.rows.length > 0) {
            await client.query("ROLLBACK");
            return res.status(409).json({
                error: "Este e-mail já está cadastrado."
            });
        }

        const business = await client.query(
            "INSERT INTO businesses (name) VALUES ($1) RETURNING id",
            [String(businessName).trim()]
        );

        const passwordHash = await bcrypt.hash(password, 12);

        const user = await client.query(
            `INSERT INTO users
            (business_id, name, email, password_hash)
            VALUES ($1, $2, $3, $4)
            RETURNING id, business_id, name, email`,
            [
                business.rows[0].id,
                String(name).trim(),
                normalizedEmail,
                passwordHash
            ]
        );

        await client.query("COMMIT");

        req.session.user = user.rows[0];

        res.status(201).json({
            message: "Conta criada com sucesso.",
            user: req.session.user
        });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error);

        res.status(500).json({
            error: "Não foi possível criar a conta."
        });

    } finally {
        client.release();
    }
});

router.post("/login", async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({
            error: "Informe e-mail e senha."
        });
    }

    try {
        const result = await pool.query(
            `SELECT id, business_id, name, email, password_hash
             FROM users WHERE email = $1`,
            [String(email).trim().toLowerCase()]
        );

        const user = result.rows[0];

        if (!user || !(await bcrypt.compare(password, user.password_hash))) {
            return res.status(401).json({
                error: "E-mail ou senha incorretos."
            });
        }

        req.session.regenerate((error) => {
            if (error) {
                return res.status(500).json({
                    error: "Erro ao iniciar sessão."
                });
            }

            delete user.password_hash;
            req.session.user = user;

            res.json({
                message: "Login realizado.",
                user
            });
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Erro ao realizar login."
        });
    }
});

router.post("/logout", (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                error: "Não foi possível encerrar a sessão."
            });
        }

        res.clearCookie("nexora.sid");
        res.json({ message: "Sessão encerrada." });
    });
});

router.get("/me", (req, res) => {
    if (!req.session.user) {
        return res.status(401).json({
            error: "Não autenticado."
        });
    }

    res.json({ user: req.session.user });
});

module.exports = router;
