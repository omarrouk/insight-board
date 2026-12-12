const Article = require("../models/Article.model");
const gnewsService = require("../services/gnews.service");
const articleSummaries = require("../services/article-summaries.service");

/**
 * @desc    Get news articles
 * @route   GET /api/news
 * @access  Public
 */
exports.getNews = async (req, res, next) => {
  try {
    const { category, page = 1, limit = 10 } = req.query;

    // Fetch from GNews
    const newsData = await gnewsService.getTopHeadlines({
      category,
      page: parseInt(page),
      pageSize: parseInt(limit),
    });

    // Save only server-sourced article fields. A failed staging write must not hide news.
    try {
      if (newsData.articles.length) {
        await Article.bulkWrite(newsData.articles.map((article) => ({
          updateOne: {
            filter: { articleId: article.articleId },
            update: { $set: { ...article, content: article.content ?? null, description: article.description ?? null } },
            upsert: true,
          },
        })), { ordered: false });
      }
    } catch {
      console.error("Could not stage articles for summaries");
    }

    res.status(200).json({
      status: "success",
      results: newsData.articles.length,
      totalResults: newsData.totalResults,
      page: parseInt(page),
      data: {
        articles: newsData.articles,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Search news articles
 * @route   GET /api/news/search
 * @access  Public
 */
exports.searchNews = async (req, res, next) => {
  try {
    const { q, page = 1, limit = 10 } = req.query;

    if (!q) {
      return res.status(400).json({
        status: "error",
        message: "Search query is required",
      });
    }

    // Search using GNews
    const newsData = await gnewsService.searchArticles(q, {
      page: parseInt(page),
      pageSize: parseInt(limit),
    });

    res.status(200).json({
      status: "success",
      results: newsData.articles.length,
      totalResults: newsData.totalResults,
      page: parseInt(page),
      data: {
        articles: newsData.articles,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get news by category
 * @route   GET /api/news/categories/:category
 * @access  Public
 */
exports.getByCategory = async (req, res, next) => {
  try {
    const { category } = req.params;
    const { page = 1, limit = 10 } = req.query;

    const validCategories = [
      "technology",
      "business",
      "science",
      "health",
      "entertainment",
      "sports",
      "general",
    ];

    if (!validCategories.includes(category)) {
      return res.status(400).json({
        status: "error",
        message: "Invalid category",
      });
    }

    const newsData = await gnewsService.getTopHeadlines({
      category,
      page: parseInt(page),
      pageSize: parseInt(limit),
    });

    res.status(200).json({
      status: "success",
      results: newsData.articles.length,
      totalResults: newsData.totalResults,
      category,
      page: parseInt(page),
      data: {
        articles: newsData.articles,
      },
    });
  } catch (error) {
    next(error);
  }
};

/** Public batch: accepts only IDs, and summarizes saved provider text. */
exports.getArticleSummaries = async (req, res, next) => {
  try {
    const { articleIds } = req.body || {};
    if (!Array.isArray(articleIds) || articleIds.length < 1 || articleIds.length > 10 ||
        !articleIds.every((id) => typeof id === "string" && /^\d{1,10}$/.test(id))) {
      return res.status(400).json({ status: "error", message: "Provide 1 to 10 article IDs" });
    }
    const ids = [...new Set(articleIds)];
    const articles = await Article.find({ articleId: { $in: ids } });
    const summaries = {};
    const reasons = {};
    const providerStatuses = {};
    const missing = ids.length - articles.length;
    if (missing > 0) reasons.article_not_staged = missing;
    for (const article of articles) {
      const { text, reason, status } = await articleSummaries.get(article);
      if (text) summaries[article.articleId] = text;
      reasons[reason] = (reasons[reason] || 0) + 1;
      if (status !== undefined) providerStatuses[status] = (providerStatuses[status] || 0) + 1;
    }
    console.info(JSON.stringify({ event: "news_summary_batch", requested: ids.length, reasons, providerStatuses }));
    res.json({ status: "success", data: { summaries } });
  } catch (error) {
    next(error);
  }
};
