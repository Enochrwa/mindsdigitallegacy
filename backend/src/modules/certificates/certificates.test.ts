/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument -- supertest types response bodies as any */
import { describe, expect, it } from "vitest";
import { CSRF, harness } from "../../testing/harness.js";
import { PUBLIC_ID_PATTERN } from "./certificates.types.js";

const COURSE = "introduction-to-computers";
const READINGS = [
  "what-is-a-computer",
  "hardware-and-software",
  "starting-and-shutting-down",
  "files-and-folders",
];

async function setup() {
  const t = harness({ env: { RATE_LIMIT_LEARNING_PER_MINUTE: "1000" } });
  const as = (cookie: string) => ({
    get: (p: string) => t.api.get(`/api/v1${p}`).set("Cookie", cookie),
    post: (p: string, b: object = {}) =>
      t.api.post(`/api/v1${p}`).set(CSRF).set("Cookie", cookie).send(b),
    put: (p: string, b: object = {}) =>
      t.api.put(`/api/v1${p}`).set(CSRF).set("Cookie", cookie).send(b),
  });
  const l = await t.learner("ada@example.rw", { displayName: "Ada Uwase" });
  const api = as(l.cookie);
  await api.post(`/courses/${COURSE}/enrol`);
  return { t, api, learner: l, as };
}

async function complete(api: Awaited<ReturnType<typeof setup>>["api"]) {
  for (const slug of READINGS)
    await api.put(`/courses/${COURSE}/lessons/${slug}/progress`, { completed: true });
  await api.post(`/courses/${COURSE}/lessons/computers-quiz/quiz-attempts`, {
    idempotencyKey: "pass-key-12345",
    answers: { "input-output": ["a"], hardware: ["a", "c"], saving: ["a"], shutdown: ["b"] },
  });
}

describe("certificates", () => {
  it("is refused until the course is complete, and is idempotent afterwards", async () => {
    const s = await setup();
    const early = await s.api.post(`/courses/${COURSE}/certificate`);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("COURSE_NOT_COMPLETE");
    await complete(s.api);
    const first = await s.api.post(`/courses/${COURSE}/certificate`);
    expect(first.status).toBe(201);
    const second = await s.api.post(`/courses/${COURSE}/certificate`);
    expect(second.body.certificate.publicId).toBe(first.body.certificate.publicId);
    expect(s.t.certificates.all).toHaveLength(1);
    expect(PUBLIC_ID_PATTERN.test(first.body.certificate.publicId)).toBe(true);
    // 22 base64url characters carry 132 bits: at least the 128 required.
    expect(first.body.certificate.publicId).toHaveLength(22);
    expect(s.t.audit.events.some((e) => e.action === "certificate.issue")).toBe(true);
  });

  it("verifies publicly with name, course and date only", async () => {
    const s = await setup();
    await complete(s.api);
    const { publicId } = (await s.api.post(`/courses/${COURSE}/certificate`)).body.certificate;
    const res = await s.t.api.get(`/api/v1/certificates/${publicId}`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.certificate).sort()).toEqual(
      ["competencies", "course", "issuedOn", "name", "valid"].sort(),
    );
    expect(res.body.certificate.name).toBe("Ada Uwase");
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain("ada@example.rw");
    expect(raw).not.toContain(s.learner.id);
    expect(res.headers["cache-control"]).toContain("no-store");
  });

  it("answers unknown, malformed, hidden and revoked ids identically", async () => {
    const s = await setup();
    await complete(s.api);
    const cert = (await s.api.post(`/courses/${COURSE}/certificate`)).body.certificate;
    const shape = (r: { status: number; body: { error: { code: string; message: string } } }) => ({
      status: r.status,
      code: r.body.error.code,
      message: r.body.error.message,
    });
    const unknown = shape(await s.t.api.get("/api/v1/certificates/AAAAAAAAAAAAAAAAAAAAAA"));
    const malformed = shape(await s.t.api.get("/api/v1/certificates/not-an-id"));
    expect(unknown.status).toBe(404);
    expect(malformed).toEqual(unknown);

    // Hidden by the learner.
    expect((await s.api.put(`/certificates/${cert.id}/visibility`, { hidden: true })).status).toBe(
      200,
    );
    expect(shape(await s.t.api.get(`/api/v1/certificates/${cert.publicId}`))).toEqual(unknown);
    await s.api.put(`/certificates/${cert.id}/visibility`, { hidden: false });
    expect((await s.t.api.get(`/api/v1/certificates/${cert.publicId}`)).status).toBe(200);

    // Revoked by staff.
    const admin = await s.t.staff("admin@example.rw", ["admin"]);
    expect(
      (await admin.post(`/certificates/${cert.id}/revoke`, { reason: "Issued in error" })).status,
    ).toBe(204);
    expect(shape(await s.t.api.get(`/api/v1/certificates/${cert.publicId}`))).toEqual(unknown);
    expect(s.t.audit.events.some((e) => e.action === "admin.certificate.revoke")).toBe(true);
    // A revoked certificate is not reissued on a new claim.
    const again = await s.api.post(`/courses/${COURSE}/certificate`);
    expect(again.body.certificate.revoked).toBe(true);
    expect(s.t.certificates.all).toHaveLength(1);
  });

  it("lets only the owner change visibility and only certificate managers revoke", async () => {
    const s = await setup();
    await complete(s.api);
    const cert = (await s.api.post(`/courses/${COURSE}/certificate`)).body.certificate;
    const other = await s.t.learner("other@example.rw");
    const otherApi = s.as(other.cookie);
    expect(
      (await otherApi.put(`/certificates/${cert.id}/visibility`, { hidden: true })).status,
    ).toBe(404);
    expect((await otherApi.get("/certificates")).body.items).toEqual([]);
    const support = await s.t.staff("s@example.rw", ["support"]);
    expect((await support.get("/certificates")).status).toBe(200);
    expect(
      (await support.post(`/certificates/${cert.id}/revoke`, { reason: "nope nope" })).status,
    ).toBe(403);
    const learnerAdmin = await otherApi.get("/../api/v1/admin/certificates");
    expect(learnerAdmin.status).toBeGreaterThanOrEqual(400);
  });
});
