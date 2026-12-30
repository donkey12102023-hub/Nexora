
const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../config/db");

const router = express.Router();

function publicUser(user) {
    return {
        id: user.id,
        business_id: user.business_id,
        name: user.name,
        email: user.email,
        role: user.role,
        business_name: user.business_name || null
    };
}

function startSession(req, user, res, statusCode = 200) {
    req.session.regenerate((error) => {
        if (error) {
            console.error("Erro ao iniciar sessão:", error);
            return res.status(500).json({
                error: "Não foi possível iniciar sua sessão."
            });
        }

        // Force the customer cookie to cover the full site, never only /api/admin.
        req.session.cookie.path = "/";
        req.session.user = publicUser(user);

        req.session.save((saveError) => {
            if (saveError) {
                console.error("Erro ao salvar sessão:", saveError);
                return res.status(500).json({
                    error: "Não foi possível salvar sua sessão."
                });
            }

            res.status(statusCode).json({
                message: statusCode === 201
                    ? "Conta criada com sucesso."
                    : "Login realizado com sucesso.",
                user: req.session.user
            });
        });
    });
}

// CADASTRO
router.post("/register", async (req, res) => {
    const { name, businessName, email, password } = req.body || {};

    if (
        typeof name !== "string" ||
        typeof businessName !== "string" ||
        typeof email !== "string" ||
        typeof password !== "string"
    ) {
        return res.status(400).json({
            error: "Preencha todos os campos corretamente."
        });
    }

    const cleanName = name.trim();
    const cleanBusiness = businessName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName || !cleanBusiness || !cleanEmail || !password) {
        return res.status(400).json({
            error: "Preencha todos os campos."
        });
    }

    if (cleanName.length > 120 || cleanBusiness.length > 150) {
        return res.status(400).json({
            error: "Nome ou nome do comércio muito longo."
        });
    }

    if (
        cleanEmail.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
    ) {
        return res.status(400).json({
            error: "Informe um e-mail válido."
        });
    }

    if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
        return res.status(400).json({
            error: "A senha deve ter pelo menos 8 caracteres e no máximo 72 bytes."
        });
    }

    let client;
    let transactionOpen = false;

    try {
        client = await pool.connect();

        await client.query("BEGIN");
        transactionOpen = true;

        const existing = await client.query(
            "SELECT id FROM users WHERE email = $1",
            [cleanEmail]
        );

        if (existing.rows.length > 0) {
            await client.query("ROLLBACK");
            transactionOpen = false;

            return res.status(409).json({
                error: "Este e-mail já está cadastrado."
            });
        }

        const businessResult = await client.query(
            `INSERT INTO businesses (name)
             VALUES ($1)
             RETURNING id`,
            [cleanBusiness]
        );

        const businessId = businessResult.rows[0].id;

        const passwordHash = await bcrypt.hash(password, 12);

        const userResult = await client.query(
            `INSERT INTO users
                (business_id, name, email, password_hash, role)
             VALUES ($1, $2, $3, $4, 'owner')
             RETURNING id, business_id, name, email, role`,
            [businessId, cleanName, cleanEmail, passwordHash]
        );

        userResult.rows[0].business_name = cleanBusiness;

        await client.query(
            `INSERT INTO business_settings (business_id)
             VALUES ($1)`,
            [businessId]
        );

        await client.query("COMMIT");
        transactionOpen = false;

        startSession(req, userResult.rows[0], res, 201);

    } catch (error) {
        if (client && transactionOpen) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Erro no cadastro:", error);

        if (error.code === "23505") {
            return res.status(409).json({
                error: "Este e-mail já está cadastrado."
            });
        }

        res.status(500).json({
            error: "Não foi possível criar sua conta."
        });

    } finally {
        if (client) client.release();
    }
});

// LOGIN
router.post("/login", async (req, res) => {
    const { email, password } = req.body || {};

    if (
        typeof email !== "string" ||
        typeof password !== "string" ||
        !email.trim() ||
        !password
    ) {
        return res.status(400).json({
            error: "Informe e-mail e senha."
        });
    }

    try {
        const result = await pool.query(
            `SELECT u.id, u.business_id, u.name, u.email,
                    u.password_hash, u.role, u.is_active, b.name AS business_name
             FROM users u JOIN businesses b ON b.id = u.business_id
             WHERE u.email = $1`,
            [email.trim().toLowerCase()]
        );

        const user = result.rows[0];

        if (
            !user ||
            !user.is_active ||
            !(await bcrypt.compare(password, user.password_hash))
        ) {
            return res.status(401).json({
                error: "E-mail ou senha incorretos."
            });
        }

        await pool.query(
            "UPDATE users SET last_login_at = NOW() WHERE id = $1",
            [user.id]
        );

        startSession(req, user, res);

    } catch (error) {
        console.error("Erro no login:", error);

        res.status(500).json({
            error: "Não foi possível realizar o login."
        });
    }
});

// USUÁRIO AUTENTICADO
router.get("/me", (req, res) => {
    if (!req.session || !req.session.user) {
        return res.status(401).json({
            error: "Não autenticado."
        });
    }

    res.json({
        user: req.session.user
    });
});

// SAIR
router.post("/logout", (req, res) => {
    if (!req.session) {
        return res.json({ message: "Sessão encerrada." });
    }

    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                error: "Não foi possível encerrar a sessão."
            });
        }

        res.clearCookie("nexora.client.sid", {
            httpOnly: true,
            secure: "auto",
            sameSite: "lax",
            path: "/"
        });

        res.json({
            message: "Sessão encerrada."
        });
    });
});

module.exports = router;
