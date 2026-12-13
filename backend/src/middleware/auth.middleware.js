const jwt = require("jsonwebtoken");
const User = require("../models/User.model");

const unauthorized = (res) => res.status(401).json({
  status: "error",
  message: "Not authorized. Please sign in again.",
});

const protect = async (req, res, next) => {
  const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || "")?.[1];
  if (!token) return unauthorized(res);

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return unauthorized(res);
  }

  try {
    const user = await User.findById(decoded.id).select("+sessionVersion");
    // Accounts that have never changed their password keep their existing sessions.
    if (!user?.isActive || (decoded.sv ?? null) !== (user.sessionVersion ?? null)) {
      return unauthorized(res);
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

const generateToken = (id, sessionVersion) => jwt.sign(
  { id, sv: sessionVersion ?? null },
  process.env.JWT_SECRET,
  { algorithm: "HS256", expiresIn: process.env.JWT_EXPIRE || "7d" },
);

module.exports = { protect, generateToken };
