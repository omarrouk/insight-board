const { createHash } = require("node:crypto");
const Article = require("../models/Article.model");
const openRouter = require("./openrouter.service");

const VERSION = "rephrased-v1";
const MAX_CALLS_PER_MINUTE = 20;
const MAX_CONCURRENT = 2;
const inFlight = new Map();
let recentStarts = [];

async function get(article) {
  const sourceHash = createHash("sha256").update(JSON.stringify([
    article.title, article.content, article.description,
  ])).digest("hex");
  const cached = article.aiSummary;
  if (cached?.version === VERSION && cached.sourceHash === sourceHash &&
      openRouter.isUsableSummary(cached.text, article)) return cached.text;

  const key = `${article.articleId}:${sourceHash}`;
  if (inFlight.has(key)) return inFlight.get(key);
  const now = Date.now();
  recentStarts = recentStarts.filter((started) => now - started < 60_000);
  if (!openRouter.isConfigured() || !(article.content || article.description)?.trim() ||
      inFlight.size >= MAX_CONCURRENT || recentStarts.length >= MAX_CALLS_PER_MINUTE) return null;

  recentStarts.push(now);
  const work = (async () => {
    const text = await openRouter.generateSummary(article);
    if (!text) return null;
    try {
      await Article.updateOne({ articleId: article.articleId }, {
        $set: { aiSummary: { text, version: VERSION, sourceHash } },
      });
    } catch {
      console.error("Could not cache article summary");
    }
    return text;
  })();
  inFlight.set(key, work);
  try { return await work; }
  finally { inFlight.delete(key); }
}

module.exports = { get };
