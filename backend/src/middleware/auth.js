function requireAuth(req, res, next) {
    if (!req.session || !req.session.user) {
        return res.status(401).json({
            error: "Você precisa entrar na sua conta."
        });
    }

    next();
}

module.exports = requireAuth;
