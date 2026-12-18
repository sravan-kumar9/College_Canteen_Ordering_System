const jwt = require("jsonwebtoken");

function requireAuth(request, response, next) {
  const authorization = request.get("Authorization");
  const [scheme, token] = authorization ? authorization.split(" ") : [];

  if (scheme !== "Bearer" || !token) {
    return response.status(401).json({ message: "Sign in is required" });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    if (typeof payload === "string" || !payload.sub || payload.role !== "student") {
      return response.status(401).json({ message: "Sign-in token is invalid" });
    }

    response.locals.userId = payload.sub;
    return next();
  } catch (_error) {
    return response.status(401).json({ message: "Sign-in token is invalid or expired" });
  }
}

module.exports = requireAuth;
