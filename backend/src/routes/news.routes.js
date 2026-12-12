const express = require("express");
const rateLimit = require("express-rate-limit");
const router = express.Router();
const {
  getNews,
  searchNews,
  getByCategory,
  getArticleSummaries,
} = require("../controllers/news.controller");

// Public routes
router.get("/", getNews);
router.get("/search", searchNews);
router.get("/categories/:category", getByCategory);
const summaryLimiter = rateLimit({
  windowMs: 60_000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
});
router.post("/summary", summaryLimiter, getArticleSummaries);

module.exports = router;
