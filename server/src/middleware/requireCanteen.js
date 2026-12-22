const jwt = require("jsonwebtoken");

function requireCanteen(request, response, next) {
  const authorization = request.get("Authorization");
  const [scheme, token] = authorization ? authorization.split(" ") : [];

  if (scheme !== "Bearer" || !token) {
    return response.status(401).json({ message: "Canteen sign-in is required" });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    if (typeof payload === "string" || !payload.sub || payload.role !== "canteen") {
      return response.status(403).json({ message: "Canteen owner access is required" });
    }

    response.locals.userId = payload.sub;
    return next();
  } catch (_error) {
    return response.status(401).json({ message: "Sign-in token is invalid or expired" });
  }
}

module.exports = requireCanteen;
