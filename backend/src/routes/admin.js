const express = require("express");
const bcrypt = require("bcryptjs");
const nodemailer = require("nodemailer");
const pool = require("../config/db");
const requireAdmin = require("../middleware/adminAuth");
const router = express.Router();

async function notifyPublishedReport(report) {
  const host = String(process.env.SMTP_HOST || "").trim();
  const user = String(process.env.SMTP_USER || "").trim();
  const pass = String(process.env.SMTP_PASS || "");
  if (!host || !user || !pass) return "not_configured";

  try {
    const recipients = await pool.query(
      "SELECT email FROM users WHERE business_id=$1 AND is_active=true AND email IS NOT NULL AND email<>''",
      [report.business_id]
    );
    const emails = [...new Set(recipients.rows.map((row) => String(row.email).trim().toLowerCase()).filter(Boolean))];
    if (!emails.length) return "no_recipient";

    const port = Number(process.env.SMTP_PORT || 587);
    const secure = String(process.env.SMTP_SECURE || "").toLowerCase() === "true" || port === 465;
    const transport = nodemailer.createTransport({
      host, port, secure, auth: { user, pass },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000
    });
    const appUrl = String(process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "https://nexora-bzmc.onrender.com").replace(/\/$/, "");
    await transport.sendMail({
      from: process.env.SMTP_FROM || user,
      to: emails,
      subject: "Novo relatório financeiro disponível — Nexora",
      text: [
        "Olá!",
        "",
        "Um novo relatório financeiro foi publicado para o seu comércio na Nexora.",
        "",
        "Relatório: " + report.title,
        report.period_start || report.period_end ? "Período: " + [report.period_start, report.period_end].filter(Boolean).join(" até ") : "",
        "",
        "Acesse sua conta para consultar o relatório:",
        appUrl
      ].filter(Boolean).join("\n")
    });
    transport.close();
    return "sent";
  } catch (error) {
    console.error("Falha ao notificar publicação de relatório:", error.message);
    return "failed";
  }
}
const loginFailures = new Map();
function loginKey(req, email) { return String(req.ip || "unknown") + "|" + email; }
function blockedLogin(req, email) {
  const now = Date.now();
  const key = loginKey(req, email);
  const recent = (loginFailures.get(key) || []).filter((stamp) => now - stamp < 15 * 60 * 1000);
  loginFailures.set(key, recent);
  return recent.length >= 5;
}
function recordLoginFailure(req, email) {
  const key = loginKey(req, email);
  const recent = loginFailures.get(key) || [];
  recent.push(Date.now());
  loginFailures.set(key, recent);
  if (loginFailures.size > 5000) {
    const now = Date.now();
    for (const [k, stamps] of loginFailures) if (!stamps.some((stamp) => now - stamp < 15 * 60 * 1000)) loginFailures.delete(k);
  }
}

function configuredAdmins() {
  return [1, 2].map((n) => ({
    email: String(process.env[`ADMIN_EMAIL_${n}`] || "").trim().toLowerCase(),
    hash: String(process.env[`ADMIN_PASSWORD_HASH_${n}`] || "")
  })).filter((a) => a.email && a.hash);
}
function validId(v) {
  return /^\d+$/.test(String(v)) && Number.isSafeInteger(Number(v)) && Number(v) > 0;
}
function validDate(v) {
  if (v == null || v === "") return true;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
function audit(client, businessId, email, action, entityType, entityId, details) {
  return client.query(
    `INSERT INTO audit_logs (business_id, user_id, action, entity_type, entity_id, details)
     VALUES ($1, NULL, $2, $3, $4, $5::jsonb)`,
    [businessId, action, entityType, entityId || null, JSON.stringify({ actor_email: email, ...details })]
  );
}
router.post("/login", async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const admins = configuredAdmins();
  if (!admins.length) return res.status(503).json({ error: "Acesso administrativo ainda não foi configurado." });
  if (blockedLogin(req, email)) return res.status(429).json({ error: "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente." });
  const account = admins.find((a) => a.email === email);
  const valid = account && password && await bcrypt.compare(password, account.hash).catch(() => false);
  if (!valid) { recordLoginFailure(req, email); return res.status(401).json({ error: "E-mail ou senha incorretos." }); }
  loginFailures.delete(loginKey(req, email));
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "Não foi possível iniciar a sessão." });
    req.session.admin = { email: account.email };
    req.session.save((saveErr) => {
      if (saveErr) return res.status(500).json({ error: "Não foi possível salvar a sessão." });
      res.json({ admin: req.session.admin });
    });
  });
});
router.get("/me", requireAdmin, (req, res) => res.json({ admin: req.session.admin }));
router.post("/logout", requireAdmin, (req, res) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: "Não foi possível encerrar a sessão." });
    res.clearCookie("nexora.admin.sid", { httpOnly: true, secure: "auto", sameSite: "lax", path: "/api/admin" });
    res.json({ message: "Sessão encerrada." });
  });
});
router.use(requireAdmin);
router.get("/events", async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    await client.query("LISTEN nexora_admin_updates");
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    res.write("event: ready\ndata: connected\n\n");
    const onNotification = (msg) => {
      if (msg.channel === "nexora_admin_updates") res.write("data: " + msg.payload + "\n\n");
    };
    client.on("notification", onNotification);
    const keepAlive = setInterval(() => res.write(": keep-alive\n\n"), 25000);
    req.on("close", async () => {
      clearInterval(keepAlive);
      if (client) {
        client.removeListener("notification", onNotification);
        await client.query("UNLISTEN nexora_admin_updates").catch(() => {});
        client.release();
        client = null;
      }
    });
  } catch (error) {
    if (client) client.release();
    console.error("Admin realtime stream:", error);
    if (!res.headersSent) res.status(503).end();
    else res.end();
  }
});

router.get("/overview", async (req, res) => {
  try {
    const [clients, transactions, reports] = await Promise.all([
      pool.query("SELECT COUNT(*)::int AS total FROM businesses"),
      pool.query("SELECT COUNT(*)::int AS total FROM transactions WHERE transaction_date >= date_trunc('month', CURRENT_DATE)::date"),
      pool.query("SELECT COUNT(*)::int AS total FROM financial_reports WHERE status='published'")
    ]);
    res.json({ clients: clients.rows[0].total, transactionsThisMonth: transactions.rows[0].total, publishedReports: reports.rows[0].total });
  } catch (e) { console.error("Admin overview:", e); res.status(500).json({ error: "Não foi possível carregar o resumo." }); }
});
router.get("/clients", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim().slice(0, 100);
    const result = await pool.query(
      `SELECT b.id,b.name,b.legal_name,b.document,b.email,b.phone,b.segment,b.created_at,
        COUNT(DISTINCT u.id)::int AS users_count,
        COUNT(DISTINCT t.id)::int AS transactions_count
       FROM businesses b
       LEFT JOIN users u ON u.business_id=b.id AND u.is_active=true
       LEFT JOIN transactions t ON t.business_id=b.id
       WHERE ($1='' OR b.name ILIKE $2 OR COALESCE(b.email,'') ILIKE $2 OR COALESCE(b.document,'') ILIKE $2)
       GROUP BY b.id ORDER BY b.name LIMIT 200`,
      [q, `%${q}%`]
    );
    res.json(result.rows);
  } catch (e) { console.error("Admin clients:", e); res.status(500).json({ error: "Não foi possível carregar os clientes." }); }
});
router.get("/clients/:id", async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: "Cliente inválido." });
  try {
    const [business, transactions, reports] = await Promise.all([
      pool.query("SELECT * FROM businesses WHERE id=$1", [req.params.id]),
      pool.query(`SELECT id,description,type,amount,transaction_date,status,category_id,created_at,updated_at
        FROM transactions WHERE business_id=$1 ORDER BY transaction_date DESC,id DESC LIMIT 300`, [req.params.id]),
      pool.query("SELECT id,title,period_start,period_end,status,updated_at,published_at FROM financial_reports WHERE business_id=$1 ORDER BY updated_at DESC", [req.params.id])
    ]);
    if (!business.rowCount) return res.status(404).json({ error: "Cliente não encontrado." });
    res.json({ client: business.rows[0], transactions: transactions.rows, reports: reports.rows });
  } catch (e) { console.error("Admin client detail:", e); res.status(500).json({ error: "Não foi possível abrir o cliente." }); }
});
router.post("/clients/:id/transactions", async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: "Cliente inválido." });
  const { description, type, amount, transaction_date, status } = req.body || {};
  const value = Number(amount);
  if (typeof description !== "string" || !description.trim() || description.trim().length > 180 ||
      !["income", "expense"].includes(type) || !Number.isFinite(value) || value <= 0 ||
      !validDate(transaction_date) || !transaction_date || !["paid", "pending", "cancelled"].includes(status || "paid")) {
    return res.status(400).json({ error: "Confira descrição, tipo, valor, data e situação." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const exists = await client.query("SELECT id FROM businesses WHERE id=$1", [req.params.id]);
    if (!exists.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Cliente não encontrado." }); }
    const inserted = await client.query(
      `INSERT INTO transactions (business_id,description,type,amount,transaction_date,competence_date,status,paid_at)
       VALUES ($1,$2,$3,$4,$5,$5,$6,CASE WHEN $6::varchar='paid' THEN NOW() ELSE NULL END)
       RETURNING id,description,type,amount,transaction_date,status`,
      [req.params.id, description.trim(), type, value, transaction_date, status || "paid"]
    );
    await audit(client, Number(req.params.id), req.session.admin.email, "admin_create", "transaction", inserted.rows[0].id, { new: inserted.rows[0] });
    await client.query("COMMIT");
    res.status(201).json(inserted.rows[0]);
  } catch (e) { await client.query("ROLLBACK").catch(()=>{}); console.error("Admin transaction create:", e); res.status(500).json({ error: "Não foi possível salvar o lançamento." }); }
  finally { client.release(); }
});
router.patch("/clients/:clientId/transactions/:id", async (req, res) => {
  if (!validId(req.params.clientId) || !validId(req.params.id)) return res.status(400).json({ error: "Identificador inválido." });
  const { description, type, amount, transaction_date, status } = req.body || {};
  const value = Number(amount);
  if (typeof description !== "string" || !description.trim() || description.trim().length > 180 ||
      !["income", "expense"].includes(type) || !Number.isFinite(value) || value <= 0 ||
      !validDate(transaction_date) || !transaction_date || !["paid", "pending", "cancelled"].includes(status)) {
    return res.status(400).json({ error: "Confira os dados do lançamento." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const old = await client.query("SELECT id,description,type,amount,transaction_date,status FROM transactions WHERE id=$1 AND business_id=$2 FOR UPDATE", [req.params.id, req.params.clientId]);
    if (!old.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Lançamento não encontrado." }); }
    const updated = await client.query(
      `UPDATE transactions SET description=$1,type=$2,amount=$3,transaction_date=$4,competence_date=$4,status=$5,
       paid_at=CASE WHEN $5::varchar='paid' THEN COALESCE(paid_at,NOW()) ELSE NULL END,updated_at=NOW()
       WHERE id=$6 AND business_id=$7
       RETURNING id,description,type,amount,transaction_date,status`,
      [description.trim(), type, value, transaction_date, status, req.params.id, req.params.clientId]
    );
    await audit(client, Number(req.params.clientId), req.session.admin.email, "admin_update", "transaction", req.params.id, { old: old.rows[0], new: updated.rows[0] });
    await client.query("COMMIT");
    res.json(updated.rows[0]);
  } catch (e) { await client.query("ROLLBACK").catch(()=>{}); console.error("Admin transaction update:", e); res.status(500).json({ error: "Não foi possível corrigir o lançamento." }); }
  finally { client.release(); }
});
router.get("/clients/:id/audit", async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: "Cliente inválido." });
  try {
    const r = await pool.query("SELECT id,action,entity_type,entity_id,details,created_at FROM audit_logs WHERE business_id=$1 ORDER BY created_at DESC LIMIT 100", [req.params.id]);
    res.json(r.rows);
  } catch (e) { console.error("Admin audit:", e); res.status(500).json({ error: "Não foi possível carregar o histórico." }); }
});
router.get("/reports", async (req, res) => {
  try {
    const r = await pool.query(`SELECT r.*,b.name AS business_name FROM financial_reports r JOIN businesses b ON b.id=r.business_id ORDER BY r.updated_at DESC LIMIT 300`);
    res.json(r.rows);
  } catch (e) { if (e.code === "42P01") return res.status(503).json({ error: "A estrutura de relatórios ainda não foi instalada." }); console.error("Admin reports:",e); res.status(500).json({ error: "Não foi possível carregar os relatórios." }); }
});
router.post("/clients/:id/reports", async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: "Cliente inválido." });
  const { title, content, period_start, period_end } = req.body || {};
  if (typeof title !== "string" || !title.trim() || title.trim().length > 180 || typeof content !== "string" || content.length > 50000 || !validDate(period_start) || !validDate(period_end) || (period_start && period_end && period_end < period_start)) return res.status(400).json({ error: "Confira título, conteúdo e período." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await client.query(`INSERT INTO financial_reports (business_id,title,content,period_start,period_end,created_by_email,updated_by_email)
      SELECT id,$2,$3,$4,$5,$6,$6 FROM businesses WHERE id=$1
      RETURNING *`, [req.params.id,title.trim(),content,period_start||null,period_end||null,req.session.admin.email]);
    if (!r.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Cliente não encontrado." }); }
    await audit(client, Number(req.params.id), req.session.admin.email, "admin_create", "report", r.rows[0].id, { new: { title: title.trim(), content, period_start: period_start || null, period_end: period_end || null, status: "draft" } });
    await client.query("COMMIT");
    res.status(201).json(r.rows[0]);
  } catch (e) {
    await client.query("ROLLBACK").catch(()=>{});
    if (e.code === "42P01") return res.status(503).json({ error: "A estrutura de relatórios ainda não foi instalada." });
    console.error("Admin report create:",e); res.status(500).json({ error: "Não foi possível salvar o relatório." });
  } finally { client.release(); }
});
router.patch("/reports/:id", async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: "Relatório inválido." });
  const { title, content, period_start, period_end, status } = req.body || {};
  if (typeof title !== "string" || !title.trim() || title.trim().length > 180 || typeof content !== "string" || content.length > 50000 || !validDate(period_start) || !validDate(period_end) || !["draft","published","archived"].includes(status) || (period_start && period_end && period_end < period_start)) return res.status(400).json({ error: "Confira os dados do relatório." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const old = await client.query("SELECT * FROM financial_reports WHERE id=$1 FOR UPDATE", [req.params.id]);
    if (!old.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Relatório não encontrado." }); }
    const updated = await client.query(`UPDATE financial_reports SET title=$1,content=$2,period_start=$3,period_end=$4,status=$5::varchar,
      updated_by_email=$6,updated_at=NOW(),published_at=CASE WHEN $5::varchar='published' THEN COALESCE(published_at,NOW()) ELSE NULL END
      WHERE id=$7 RETURNING *`, [title.trim(),content,period_start||null,period_end||null,status,req.session.admin.email,req.params.id]);
    await audit(client, old.rows[0].business_id, req.session.admin.email, status==="published"?"admin_publish":"admin_update", "report", req.params.id, { old: {title:old.rows[0].title,content:old.rows[0].content,period_start:old.rows[0].period_start,period_end:old.rows[0].period_end,status:old.rows[0].status}, new:{title:title.trim(),content,period_start:period_start||null,period_end:period_end||null,status} });
    await client.query("COMMIT");
    const emailNotification = status === "published" && old.rows[0].status !== "published"
      ? await notifyPublishedReport(updated.rows[0])
      : "not_sent";
    res.json({ ...updated.rows[0], email_notification: emailNotification });
  } catch (e) { await client.query("ROLLBACK").catch(()=>{}); console.error("Admin report update:",e); res.status(500).json({ error: "Não foi possível atualizar o relatório." }); }
  finally { client.release(); }
});
module.exports = router;
