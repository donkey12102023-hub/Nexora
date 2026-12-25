require("dotenv").config();

const express = require("express");
const session = require("express-session");
const path = require("path");
const pool = require("./config/db");

const authRoutes = require("./routes/auth");
const dashboardRoutes = require("./routes/dashboard");
const transactionRoutes = require("./routes/transactions");

const app = express();

app.disable("x-powered-by");

app.use(express.json({ limit: "20kb" }));

app.use(session({
    name: "nexora.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 1000 * 60 * 60 * 8
    }
}));

app.use(express.static(
    path.join(__dirname, "../../frontend")
));

app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/transactions", transactionRoutes);

app.get("/api/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        res.json({
            status: "online",
            database: "connected"
        });

    } catch (error) {
        res.status(503).json({
            status: "offline",
            database: "disconnected"
        });
    }
});

app.get("/", (req, res) => {
    res.sendFile(
        path.join(__dirname, "../../frontend/index.html")
    );
});

app.use((error, req, res, next) => {
    console.error(error);

    res.status(500).json({
        error: "Erro interno do servidor."
    });
});

const PORT = process.env.PORT || 3000;

async function startServer() {
    if (!process.env.DATABASE_URL || !process.env.SESSION_SECRET) {
        throw new Error("Configure DATABASE_URL e SESSION_SECRET no .env");
    }

    await pool.query("SELECT 1");

    app.listen(PORT, () => {
        console.log(`Nexora rodando na porta ${PORT}`);
    });
}

startServer().catch((error) => {
    console.error("Falha ao iniciar a Nexora:", error.message);
    process.exit(1);
});
