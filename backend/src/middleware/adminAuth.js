module.exports = function requireAdmin(req, res, next) {
  if (!req.session || !req.session.admin || !req.session.admin.email) {
    return res.status(401).json({ error: "Acesso administrativo necessário." });
  }
  next();
};
