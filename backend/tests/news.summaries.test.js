const express = require("express");
const request = require("supertest");
const axios = require("axios");
const Article = require("../src/models/Article.model");
const openRouter = require("../src/services/openrouter.service");
const routes = require("../src/routes/news.routes");

jest.mock("axios", () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock("../src/models/Article.model", () => ({
  bulkWrite: jest.fn(),
  find: jest.fn(),
  updateOne: jest.fn(),
}));

const app = express();
app.use(express.json());
app.use("/api/news", routes);
const title = "City council approves a late-night transit plan";
const description = "The city council voted to extend late-night bus service. Routes will change in July.";
const generated = "Night buses will run later under a plan approved by the council. Riders will see new routes in July.";
const providerResponse = (text) => ({ data: { choices: [{ message: { content: text } }] } });
let article;
let batchLog;
let clock;
let timeoutSpy;
let testTime = Date.now();
const diagnostics = () => batchLog.mock.calls.map(([line]) => JSON.parse(line));

beforeEach(() => {
  jest.resetAllMocks();
  // Keep the real limiter active, with a separate time window for each test.
  testTime += 61_000;
  clock = jest.spyOn(Date, "now").mockReturnValue(testTime);
  batchLog = jest.spyOn(console, "info").mockImplementation(() => {});
  openRouter.apiKey = "fixture-only";
  const headline = { title, description, publishedAt: "2026-01-01T12:00:00Z", source: { name: "Fixture" } };
  axios.get.mockResolvedValue({ data: { totalArticles: 1, articles: [headline] } });
  axios.post.mockResolvedValue(providerResponse(generated));
  Article.bulkWrite.mockImplementation(async ([op]) => {
    article = { ...op.updateOne.update.$set, summary: description };
  });
  Article.find.mockImplementation(async ({ articleId }) => articleId.$in.includes(article?.articleId) ? [article] : []);
  Article.updateOne.mockImplementation(async (_filter, update) => { article.aiSummary = update.$set.aiSummary; });
});

afterEach(() => {
  timeoutSpy?.mockRestore();
  timeoutSpy = undefined;
  batchLog.mockRestore();
  clock.mockRestore();
});

const feed = () => request(app).get("/api/news").expect(200);
const batch = (body) => request(app).post("/api/news/summary").send(body);

test("feed returns without AI; public ID batch uses saved provider text and reuses only versioned output", async () => {
  const first = await feed();
  const id = first.body.data.articles[0].articleId;
  expect(first.body.data.articles[0]).not.toHaveProperty("summary");
  expect(axios.post).not.toHaveBeenCalled();
  expect(Article.bulkWrite.mock.calls[0][0][0].updateOne.update.$set).not.toHaveProperty("summary");

  const payload = { articleIds: [id], description: "Client supplied text" };
  const result = await batch(payload).expect(200);
  expect(result.body.data.summaries).toEqual({ [id]: generated });
  expect(axios.post).toHaveBeenCalledWith(
    "https://openrouter.ai/api/v1/chat/completions",
    expect.objectContaining({
      model: "nvidia/nemotron-3.5-lightning:free",
      reasoning: { enabled: false },
      max_tokens: 512,
      temperature: 0.3,
    }),
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer fixture-only" }),
      timeout: 8000,
    }),
  );
  expect(axios.post.mock.calls[0][1]).not.toHaveProperty("models");
  expect(JSON.parse(axios.post.mock.calls[0][1].messages[1].content).description).toBe(description);
  expect(article.summary).toBe(description);
  expect(article.aiSummary.version).toBe("rephrased-v1");
  expect((await batch(payload).expect(200)).body.data.summaries).toEqual({ [id]: generated });
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(diagnostics()).toEqual([
    { event: "news_summary_batch", requested: 1, reasons: { generated: 1 }, providerStatuses: {} },
    { event: "news_summary_batch", requested: 1, reasons: { cache_hit: 1 }, providerStatuses: {} },
  ]);
});

test("missing or copied provider output does not become a summary", async () => {
  await feed();
  const id = article.articleId;
  axios.post.mockResolvedValueOnce(providerResponse(description.split(". ")[0]));
  axios.post.mockRejectedValueOnce(new Error("Fixture provider failure"));
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await batch({ articleIds: [id] }).expect(200)).body.data.summaries).toEqual({});
    expect((await batch({ articleIds: [id] }).expect(200)).body.data.summaries).toEqual({});
    expect(Article.updateOne).not.toHaveBeenCalled();
  } finally { log.mockRestore(); }
});

test("unknown IDs and invalid batches do not generate summaries", async () => {
  expect((await batch({ articleIds: ["42"] }).expect(200)).body.data.summaries).toEqual({});
  await batch({ articleIds: Array(11).fill("42") }).expect(400);
  expect(axios.post).not.toHaveBeenCalled();
});

test("feed remains available if server-side staging fails", async () => {
  Article.bulkWrite.mockRejectedValueOnce(new Error("Fixture DB failure"));
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await feed()).body.data.articles[0].title).toBe(title);
    expect(axios.post).not.toHaveBeenCalled();
  } finally { log.mockRestore(); }
});

test("overlapping requests for one article share one provider call", async () => {
  await feed();
  const id = article.articleId;
  let release;
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  axios.post.mockImplementationOnce(() => {
    started();
    return new Promise((resolve) => { release = resolve; });
  });
  const first = batch({ articleIds: [id] }).expect(200).then((res) => res.body);
  await waiting;
  const second = batch({ articleIds: [id] }).expect(200).then((res) => res.body);
  while (Article.find.mock.calls.length < 2) await new Promise(setImmediate);
  release(providerResponse(generated));
  expect((await first).data.summaries).toEqual({ [id]: generated });
  expect((await second).data.summaries).toEqual({ [id]: generated });
  expect(axios.post).toHaveBeenCalledTimes(1);
});


test("valid batches distinguish missing key and missing staged article without logging IDs", async () => {
  await feed();
  openRouter.apiKey = "openrouter_key";
  expect((await batch({ articleIds: [article.articleId, "42", "42"] }).expect(200)).body.data.summaries).toEqual({});
  expect(axios.post).not.toHaveBeenCalled();
  expect(diagnostics()).toEqual([
    { event: "news_summary_batch", requested: 2, reasons: { article_not_staged: 1, key_not_configured: 1 }, providerStatuses: {} },
  ]);
});

test.each([
  ["provider_http_error", { response: { status: 401, data: { message: "never-log-provider-body" } } }, { 401: 1 }],
  ["provider_timeout", { code: "ECONNABORTED" }, {}],
  ["provider_error", { code: "arbitrary-private-string" }, {}],
])("logs only sanitized %s diagnostics", async (reason, providerError, providerStatuses) => {
  await feed();
  axios.post.mockRejectedValueOnce({ ...providerError, config: { headers: { Authorization: "never-log-key" } } });
  expect((await batch({ articleIds: [article.articleId] }).expect(200)).body.data.summaries).toEqual({});
  expect(diagnostics()).toEqual([
    { event: "news_summary_batch", requested: 1, reasons: { [reason]: 1 }, providerStatuses },
  ]);
  expect(batchLog.mock.calls[0][0]).not.toMatch(/never-log|arbitrary-private-string|city council/i);
  expect(Article.updateOne).not.toHaveBeenCalled();
});

test.each([
  ["output_empty", undefined, "stop"],
  ["output_truncated", generated, "length"],
  ["output_rejected", description, "stop"],
])("logs %s without exposing the provider output", async (reason, content, finish_reason) => {
  await feed();
  axios.post.mockResolvedValueOnce({ data: { choices: [{ finish_reason, message: { content } }] } });
  expect((await batch({ articleIds: [article.articleId] }).expect(200)).body.data.summaries).toEqual({});
  expect(diagnostics()).toEqual([
    { event: "news_summary_batch", requested: 1, reasons: { [reason]: 1 }, providerStatuses: {} },
  ]);
});

test("a cache write failure does not remove a valid summary from the response", async () => {
  await feed();
  Article.updateOne.mockRejectedValueOnce(new Error("private database details"));
  expect((await batch({ articleIds: [article.articleId] }).expect(200)).body.data.summaries).toEqual({ [article.articleId]: generated });
  expect(diagnostics()).toEqual([
    { event: "news_summary_batch", requested: 1, reasons: { generated_cache_write_failed: 1 }, providerStatuses: {} },
  ]);
});

function controlBatchDeadline() {
  const realSetTimeout = global.setTimeout;
  let expire;
  const armed = new Promise((resolve) => {
    timeoutSpy = jest.spyOn(global, "setTimeout").mockImplementation((callback, ms, ...args) => {
      if (ms === 12_000) {
        expire = () => callback(...args);
        resolve();
      }
      return realSetTimeout(callback, ms, ...args);
    });
  });
  return async () => {
    await armed;
    expire();
  };
}

test("batch deadline returns ready generation and later cached articles before stalled work", async () => {
  await feed();
  const cachedArticle = { ...article, articleId: "42" };
  Article.find.mockResolvedValueOnce([cachedArticle]);
  await batch({ articleIds: ["42"] }).expect(200);
  // The cache-write fixture above saved the valid cache data on the staged article.
  cachedArticle.aiSummary = article.aiSummary;
  delete article.aiSummary;
  const stalled = { ...article, articleId: "43" };
  const skipped = { ...article, articleId: "44" };
  Article.find.mockResolvedValueOnce([article, stalled, skipped, cachedArticle]);
  let providerStarted, finishProvider, finishedCache;
  const started = new Promise((resolve) => { providerStarted = resolve; });
  const cachedLater = new Promise((resolve) => { finishedCache = resolve; });
  axios.post.mockResolvedValueOnce(providerResponse(generated));
  axios.post.mockImplementationOnce(() => new Promise((resolve) => {
    finishProvider = () => resolve(providerResponse(generated));
    providerStarted();
  }));
  Article.updateOne.mockImplementation(async ({ articleId }) => {
    if (articleId === "43") finishedCache();
  });
  const expire = controlBatchDeadline();
  const response = batch({ articleIds: [article.articleId, "43", "44", "42"] }).expect(200).then((res) => res.body);
  await started;
  await expire();
  expect((await response).data.summaries).toEqual({ [article.articleId]: generated, 42: generated });
  expect(diagnostics().at(-1)).toMatchObject({ reasons: { generated: 1, cache_hit: 1, batch_deadline: 2 } });
  finishProvider();
  await cachedLater;
  await new Promise(setImmediate);
  expect(axios.post).toHaveBeenCalledTimes(3); // Cache seed, finished article, stalled article; never the skipped article.
});

test("batch deadline also bounds the database read and never starts late provider work", async () => {
  await feed();
  let finishRead;
  Article.find.mockImplementationOnce(() => new Promise((resolve) => { finishRead = () => resolve([article]); }));
  const expire = controlBatchDeadline();
  const response = batch({ articleIds: [article.articleId] }).expect(200).then((res) => res.body);
  await expire();
  expect((await response).data.summaries).toEqual({});
  expect(diagnostics().at(-1)).toMatchObject({ reasons: { batch_deadline: 1 } });
  finishRead();
  await new Promise(setImmediate);
  expect(axios.post).not.toHaveBeenCalled();
});

test("search results stage provider text for a single on-demand summary", async () => {
  const result = await request(app).get("/api/news/search?q=transit&page=2&limit=10").expect(200);
  const id = result.body.data.articles[0].articleId;
  expect(result.body.page).toBe(2);
  expect(axios.post).not.toHaveBeenCalled();
  expect(Article.bulkWrite.mock.calls[0][0][0].updateOne.update.$set.description).toBe(description);
  expect((await batch({ articleIds: [id] }).expect(200)).body.data.summaries).toEqual({ [id]: generated });
});
