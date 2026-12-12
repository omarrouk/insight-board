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

beforeEach(() => {
  jest.resetAllMocks();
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
    expect.objectContaining({ model: "openrouter/free" }),
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer fixture-only" }) }),
  );
  expect(axios.post.mock.calls[0][1]).not.toHaveProperty("models");
  expect(JSON.parse(axios.post.mock.calls[0][1].messages[1].content).description).toBe(description);
  expect(article.summary).toBe(description);
  expect(article.aiSummary.version).toBe("rephrased-v1");
  expect((await batch(payload).expect(200)).body.data.summaries).toEqual({ [id]: generated });
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(axios.post).toHaveBeenCalledTimes(1);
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
