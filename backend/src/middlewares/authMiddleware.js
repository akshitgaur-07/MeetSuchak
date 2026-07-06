// authMiddleware.js
// This middleware protects routes that require authentication.
// It reads the JWT from the Authorization header, verifies it,
// and attaches the decoded user info to req.user so controllers can use it.
//
// How to use it on any route:
//   router.get('/some-route', authMiddleware, yourController)

import jwt from "jsonwebtoken";

const authMiddleware = (req, res, next) => {
  try {
    // 1. Read the Authorization header
    //    Expected format: "Bearer <token>"
    //    This is the industry standard way to send JWTs in HTTP headers
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Access token missing or malformed." });
    }

    // 2. Extract just the token part (remove "Bearer ")
    const token = authHeader.split(" ")[1];

    // 3. Verify token — this checks both signature and expiry
    //    If expired → throws TokenExpiredError
    //    If tampered → throws JsonWebTokenError
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);

    // 4. Attach decoded payload to req.user
    //    Now any controller after this middleware can do req.user.user_id
    req.user = decoded;

    // 5. Call next() to pass control to the next middleware or controller
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      // This is the signal for mobile app to call /auth/refresh
      return res.status(401).json({ message: "Access token expired.", code: "TOKEN_EXPIRED" });
    }
    return res.status(401).json({ message: "Invalid access token." });
  }
};

export default authMiddleware;