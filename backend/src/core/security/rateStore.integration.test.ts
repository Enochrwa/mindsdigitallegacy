import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMongoRateStore, RateCounterModel } from "./rateStore.mongo.js";

/** Runs against a real MongoDB when MONGODB_TEST_URI is set (CI service container). Skipped otherwise. */
const uri = process.env["MONGODB_TEST_URI"];

describe.skipIf(uri === undefined)("rate counters (integration)", () => {
  beforeAll(async () => {
    mongoose.set("sanitizeFilter", true);
    await mongoose.connect(uri as string, { dbName: `mdl_rate_${Date.now()}` });
    await RateCounterModel.syncIndexes();
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it("counts every concurrent hit once across two instances", async () => {
    const a = createMongoRateStore();
    const b = createMongoRateStore();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? a : b).hit("burst", 60_000)),
    );
    expect(results.map((r) => r.hits).sort((x, y) => x - y)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
  });

  it("starts a new window, undoes and clears", async () => {
    let time = Date.now();
    const store = createMongoRateStore(() => new Date(time));
    await store.hit("k", 1000);
    expect((await store.hit("k", 1000)).hits).toBe(2);
    await store.undo("k");
    expect((await store.hit("k", 1000)).hits).toBe(2);
    time += 1001;
    expect((await store.hit("k", 1000)).hits).toBe(1);
    await store.clear("k");
    expect((await store.hit("k", 1000)).hits).toBe(1);
  });
});
