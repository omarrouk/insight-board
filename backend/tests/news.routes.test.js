const express = require("express");
const request = require("supertest");
const axios = require("axios");
const Article = require("../src/models/Article.model");
const openRouter = require("../src/services/openrouter.service");
const newsRoutes = require("../src/routes/news.routes");
const errorHandler = require("../src/middleware/error.middleware");

jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("../src/models/Article.model", () => ({
  bulkWrite: jest.fn(),
  find: jest.fn(),
}));
jest.mock("../src/services/openrouter.service", () => ({
  generateSummary: jest.fn(),
}));

const app = express();
app.use("/api/news", newsRoutes);
app.use(errorHandler);

const BASE_URL = "https://gnews.io/api/v4";

beforeEach(() => {
  jest.resetAllMocks();
  axios.get.mockImplementation(async (_url, { params }) => ({
    data: {
      totalArticles: 25,
      articles: [
        {
          title: `Article on page ${params.page ?? 1}`,
          description: "Sample description",
          publishedAt: "2026-01-01T12:00:00Z",
          source: { name: "Fixture News" },
        },
      ],
    },
  }));
  Article.bulkWrite.mockResolvedValue({});
});

const getNews = (path) => request(app).get(`/api/news${path}`);

function expectProviderRequest(endpoint, params) {
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(axios.get).toHaveBeenCalledWith(
    `${BASE_URL}/${endpoint}`,
    expect.objectContaining({ params: expect.objectContaining(params) }),
  );
}

test.each([
  ["", "top-headlines", {}],
  ["/categories/technology", "top-headlines", { category: "technology" }],
  ["/search?q=ai", "search", { q: "ai" }],
])("GET /api/news%s uses page 1 and a limit of 10 by default", async (path, endpoint, params) => {
  const { body } = await getNews(path).expect(200);
  expect(body).toMatchObject({ status: "success", page: 1, totalResults: 25 });
  expectProviderRequest(endpoint, { ...params, page: 1, max: 10 });
});

test.each([
  ["?category=business&page=2&limit=5", "top-headlines", { category: "business" }],
  ["/categories/technology?page=2&limit=5", "top-headlines", { category: "technology" }],
  ["/search?q=ai&page=2&limit=5", "search", { q: "ai" }],
])("GET /api/news%s forwards pagination and returns the requested page", async (path, endpoint, params) => {
  const { body } = await getNews(path).expect(200);
  expectProviderRequest(endpoint, { ...params, page: 2, max: 5 });
  expect(body).toMatchObject({
    status: "success",
    results: 1,
    totalResults: 25,
    page: 2,
    data: { articles: [{ title: "Article on page 2" }] },
  });
  if (path.startsWith("/categories/")) expect(body.category).toBe(params.category);
});

test.each([
  ["/categories/not-a-category", "Invalid category"],
  ["/search", "Search query is required"],
])("GET /api/news%s rejects invalid input without calling GNews", async (path, message) => {
  const { body } = await getNews(path).expect(400);
  expect(body).toMatchObject({ status: "error", message });
  expect(axios.get).not.toHaveBeenCalled();
});

test.each(["", "/categories/technology", "/search?q=ai"])("GET /api/news%s stages provider results for summarization", async (path) => {
  const { body } = await getNews(path).expect(200);
  const [article] = body.data.articles;
  expect(Article.bulkWrite).toHaveBeenCalledWith([{
    updateOne: {
      filter: { articleId: article.articleId },
      update: { $set: expect.objectContaining({ title: article.title, description: "Sample description" }) },
      upsert: true,
    },
  }], { ordered: false });
});
