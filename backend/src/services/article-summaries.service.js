const { createHash } = require("node:crypto");
const { performance } = require("node:perf_hooks");
const Article = require("../models/Article.model");
const openRouter = require("./openrouter.service");

const VERSION = "rephrased-v1";
const MAX_CALLS_PER_MINUTE = 20;
const MAX_CONCURRENT = 2;
const inFlight = new Map();
let recentStarts = [];

function hashSource(article) {
  return createHash("sha256").update(JSON.stringify([
    article.title, article.content, article.description,
  ])).digest("hex");
}

function getCached(article, sourceHash = hashSource(article)) {
  const cached = article.aiSummary;
  if (cached?.version === VERSION && cached.sourceHash === sourceHash &&
      openRouter.isUsableSummary(cached.text, article)) return cached.text;
}

async function get(article, deadline) {
  const sourceHash = hashSource(article);
  const cached = getCached(article, sourceHash);
  if (cached) return { text: cached, reason: "cache_hit" };
  if (performance.now() >= deadline) return { reason: "batch_deadline" };

  const key = `${article.articleId}:${sourceHash}`;
  if (inFlight.has(key)) return inFlight.get(key);
  const now = Date.now();
  recentStarts = recentStarts.filter((started) => now - started < 60_000);
  if (!openRouter.isConfigured()) return { reason: "key_not_configured" };
  if (!(article.content || article.description)?.trim()) return { reason: "source_empty" };
  if (inFlight.size >= MAX_CONCURRENT) return { reason: "concurrency_limit" };
  if (recentStarts.length >= MAX_CALLS_PER_MINUTE) return { reason: "minute_limit" };

  if (performance.now() >= deadline) return { reason: "batch_deadline" };
  recentStarts.push(now);
  const work = (async () => {
    const outcome = await openRouter.generateSummary(article);
    const { text } = outcome;
    if (!text) return outcome;
    try {
      await Article.updateOne({ articleId: article.articleId }, {
        $set: { aiSummary: { text, version: VERSION, sourceHash } },
      });
    } catch {
      return { ...outcome, reason: "generated_cache_write_failed" };
    }
    return outcome;
  })();
  inFlight.set(key, work);
  try { return await work; }
  finally { inFlight.delete(key); }
}

module.exports = { get, getCached };
