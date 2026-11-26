import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import app from "../src/app.js";
import User from "../src/models/User.js";

const TEST_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/campusexam_test_task08";

let server;
let baseUrl;

async function api(route, { method = "GET", token, body } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, data: json };
}

test("Task 08: Portal institution settings, rememberMe sessions, and complete password recovery lifecycle", async (t) => {
  process.env.NODE_ENV = "test";
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  t.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  const passwordHash = await bcrypt.hash("Campus@1234", 12);
  const [admin, student] = await User.create([
    {
      name: "Portal Admin",
      email: "admin8@test.edu",
      passwordHash,
      role: "Admin",
      department: "Admin",
      active: true,
    },
    {
      name: "Portal Student",
      email: "student8@test.edu",
      passwordHash,
      role: "Student",
      department: "CSE",
      active: true,
    },
  ]);

  // 1. Public institution info accessible unauthenticated; updates restricted to Admin
  const pubInst = await api("/institution");
  assert.equal(pubInst.status, 200);
  assert.equal(pubInst.data.brandName, "CampusExam");

  const stuLogin = await api("/auth/login", {
    method: "POST",
    body: { email: student.email, password: "Campus@1234", rememberMe: false },
  });
  assert.equal(stuLogin.status, 200);
  assert.equal(stuLogin.data.expiresIn, "8h");
  assert.equal(stuLogin.data.rememberMe, false);

  const nonAdminUpdate = await api("/institution", {
    method: "PUT",
    token: stuLogin.data.token,
    body: { institutionName: "Spoofed University" },
  });
  assert.equal(nonAdminUpdate.status, 403);

  const adminLogin = await api("/auth/login", {
    method: "POST",
    body: { email: admin.email, password: "Campus@1234", rememberMe: true },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.expiresIn, "7d");

  const adminUpdate = await api("/institution", {
    method: "PUT",
    token: adminLogin.data.token,
    body: {
      institutionName: "National Institute of Engineering",
      supportEmail: "exams@nie.edu",
      supportPhone: "+91-80-5550123",
      officeHours: "Mon-Sat 9:00-17:00",
    },
  });
  assert.equal(adminUpdate.status, 200);
  assert.equal(adminUpdate.data.institutionName, "National Institute of Engineering");
  assert.equal(adminUpdate.data.supportEmail, "exams@nie.edu");

  // 2. Password recovery flow: validation -> anti-enumeration -> dev reset link -> verify -> reset -> reuse fails
  const invalidEmailReset = await api("/auth/forgot-password", {
    method: "POST",
    body: { email: "not-an-email" },
  });
  assert.equal(invalidEmailReset.status, 400);

  const unknownEmailReset = await api("/auth/forgot-password", {
    method: "POST",
    body: { email: "nonexistent@nie.edu" },
  });
  assert.equal(unknownEmailReset.status, 200);
  assert.equal(unknownEmailReset.data.developmentResetUrl, undefined);

  const validForgot = await api("/auth/forgot-password", {
    method: "POST",
    body: { email: student.email },
  });
  assert.equal(validForgot.status, 200);
  assert.equal(validForgot.data.deliveryMode, "development");
  assert.ok(validForgot.data.developmentResetUrl);

  const parsedUrl = new URL(validForgot.data.developmentResetUrl);
  const resetToken = parsedUrl.searchParams.get("token");
  assert.ok(resetToken);

  const verifyGood = await api(`/auth/reset-password/verify?token=${encodeURIComponent(resetToken)}`);
  assert.equal(verifyGood.status, 200);
  assert.equal(verifyGood.data.valid, true);

  const verifyBad = await api("/auth/reset-password/verify?token=invalidtoken123");
  assert.equal(verifyBad.status, 400);
  assert.equal(verifyBad.data.valid, false);

  const resetDo = await api("/auth/reset-password", {
    method: "POST",
    body: { token: resetToken, password: "NewPortal@2026!" },
  });
  assert.equal(resetDo.status, 200);

  // Token invalidated after single use
  const verifyReused = await api(`/auth/reset-password/verify?token=${encodeURIComponent(resetToken)}`);
  assert.equal(verifyReused.status, 400);

  // Old password rejected, new password succeeds
  const oldLogin = await api("/auth/login", {
    method: "POST",
    body: { email: student.email, password: "Campus@1234" },
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await api("/auth/login", {
    method: "POST",
    body: { email: student.email, password: "NewPortal@2026!" },
  });
  assert.equal(newLogin.status, 200);
});
