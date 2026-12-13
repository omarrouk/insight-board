const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const User = require("../src/models/User.model");
const authRoutes = require("../src/routes/auth.routes");
const userRoutes = require("../src/routes/user.routes");
const errorHandler = require("../src/middleware/error.middleware");

const app = express();
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use(errorHandler);
const id = "507f1f77bcf86cd799439011";
const secret = "local-jest-fixture-only";
const originalSecret = process.env.JWT_SECRET;
let user;

beforeEach(() => {
  process.env.JWT_SECRET = secret;
  user = new User({ _id: id, name: "Sample User", email: "reader@example.info", password: "Sample1" });
  jest.spyOn(user, "save").mockImplementation(async () => user);
  jest.spyOn(user, "comparePassword").mockResolvedValue(true);
  jest.spyOn(User, "findById").mockImplementation(() => ({ select: async () => user, then: (resolve) => resolve(user) }));
  jest.spyOn(User, "findOne").mockImplementation(() => ({ select: async () => user }));
});

afterEach(() => jest.restoreAllMocks());
afterAll(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

const legacyToken = () => jwt.sign({ id }, secret);
const bearer = (token) => ["Authorization", `Bearer ${token}`];
const profile = (token) => request(app).get("/api/user/profile").set(...bearer(token));
const changePassword = (token, newPassword) => request(app).put("/api/auth/password")
  .set(...bearer(token)).send({ currentPassword: "Sample1", newPassword });

test.each(["reader+news@example.com", "reader@example.info"])("schema accepts a valid email: %s", async (email) => {
  await expect(new User({ name: "Sample User", email, password: "Sample1" }).validate()).resolves.toBeUndefined();
});

test("profile updates accept normalized plus aliases and longer TLDs", async () => {
  const { body } = await request(app).put("/api/user/profile").set(...bearer(legacyToken()))
    .send({ email: " Reader+News@Example.INFO " }).expect(200);
  expect(body.data.user.email).toBe("reader+news@example.info");
  expect(body.data.user).not.toHaveProperty("password");
  expect(body.data.user).not.toHaveProperty("sessionVersion");
});

test("profile rejects malformed email without saving", async () => {
  await request(app).put("/api/user/profile").set(...bearer(legacyToken())).send({ email: "not-an-email" }).expect(400);
  expect(user.save).not.toHaveBeenCalled();
});

test("wrong login password returns the normal credential response", async () => {
  user.comparePassword.mockResolvedValueOnce(false);
  const { body } = await request(app).post("/api/auth/login").send({ email: user.email, password: "Wrong1" }).expect(401);
  expect(body.message).toBe("Invalid email or password");
});

test("password change rotates the session, keeps the new login working and hides session metadata", async () => {
  const old = legacyToken();
  await profile(old).expect(200);
  const { body } = await changePassword(old, "NewPassword1").expect(200);
  await profile(body.data.token).expect(200);
  const { body: login } = await request(app).post("/api/auth/login").send({ email: user.email, password: "NewPassword1" }).expect(200);
  await profile(login.data.token).expect(200);
  await profile(old).expect(401);
  const { body: current } = await request(app).get("/api/auth/me").set(...bearer(login.data.token)).expect(200);
  expect(current.data.user).not.toHaveProperty("sessionVersion");
});

test.each(["password", `Strong1${"é".repeat(34)}`])("password rules reject an invalid replacement", async (password) => {
  await changePassword(legacyToken(), password).expect(400);
  expect(user.save).not.toHaveBeenCalled();
});

test("incorrect current password leaves the session intact", async () => {
  const token = legacyToken();
  user.comparePassword.mockResolvedValueOnce(false);
  await changePassword(token, "NewPassword1").expect(400);
  await profile(token).expect(200);
  expect(user.save).not.toHaveBeenCalled();
});

test("Mongoose 9 save hook hashes new passwords before writing", async () => {
  const fresh = new User({ name: "Sample User", email: "reader+news@example.info", password: "Sample1" });
  const insert = jest.spyOn(User.collection, "insertOne").mockResolvedValue({ acknowledged: true, insertedId: fresh._id });
  await fresh.save();
  expect(insert.mock.calls[0][0].password).not.toBe("Sample1");
  await expect(fresh.comparePassword("Sample1")).resolves.toBe(true);
});
