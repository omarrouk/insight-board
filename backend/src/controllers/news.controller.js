const { performance } = require("node:perf_hooks");
const Article = require("../models/Article.model");
const gnewsService = require("../services/gnews.service");
const articleSummaries = require("../services/article-summaries.service");

// Stage only provider-sourced text. A failed write must not hide news.
async function stageArticles(articles) {
  try {
    if (articles.length) {
      await Article.bulkWrite(articles.map((article) => ({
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
}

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

    await stageArticles(newsData.articles);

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

    await stageArticles(newsData.articles);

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

    await stageArticles(newsData.articles);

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

const SUMMARY_BATCH_BUDGET_MS = 12_000;
const BATCH_EXPIRED = Symbol("summary batch expired");

/** Public batch: accepts only IDs, and summarizes saved provider text. */
exports.getArticleSummaries = async (req, res, next) => {
  let timer;
  try {
    const { articleIds } = req.body || {};
    if (!Array.isArray(articleIds) || articleIds.length < 1 || articleIds.length > 10 ||
        !articleIds.every((id) => typeof id === "string" && /^\d{1,10}$/.test(id))) {
      return res.status(400).json({ status: "error", message: "Provide 1 to 10 article IDs" });
    }
    const ids = [...new Set(articleIds)];
    const deadline = performance.now() + SUMMARY_BATCH_BUDGET_MS;
    const expired = new Promise((resolve) => {
      timer = setTimeout(() => resolve(BATCH_EXPIRED), SUMMARY_BATCH_BUDGET_MS);
    });
    const summaries = {};
    const reasons = {};
    const providerStatuses = {};
    const articles = await Promise.race([expired, Article.find({ articleId: { $in: ids } })]);
    if (articles === BATCH_EXPIRED || performance.now() >= deadline) {
      reasons.batch_deadline = ids.length;
    } else {
      const missing = ids.length - articles.length;
      if (missing > 0) reasons.article_not_staged = missing;
      const uncached = [];
      // Collect all ready summaries before waiting on any new generation.
      for (const article of articles) {
        const text = articleSummaries.getCached(article);
        if (text) {
          summaries[article.articleId] = text;
          reasons.cache_hit = (reasons.cache_hit || 0) + 1;
        } else {
          uncached.push(article);
        }
      }
      for (let i = 0; i < uncached.length; i += 1) {
        if (performance.now() >= deadline) {
          reasons.batch_deadline = uncached.length - i;
          break;
        }
        const article = uncached[i];
        const outcome = await Promise.race([expired, articleSummaries.get(article, deadline)]);
        if (outcome === BATCH_EXPIRED || outcome.reason === "batch_deadline" || performance.now() >= deadline) {
          reasons.batch_deadline = uncached.length - i;
          break;
        }
        const { text, reason, status } = outcome;
        if (text) summaries[article.articleId] = text;
        reasons[reason] = (reasons[reason] || 0) + 1;
        if (status !== undefined) providerStatuses[status] = (providerStatuses[status] || 0) + 1;
      }
    }
    console.info(JSON.stringify({ event: "news_summary_batch", requested: ids.length, reasons, providerStatuses }));
    res.json({ status: "success", data: { summaries } });
  } catch (error) {
    next(error);
  } finally {
    clearTimeout(timer);
  }
};
