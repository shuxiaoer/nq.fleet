import test from "node:test";
import assert from "node:assert/strict";
import {
  assistantTotals,
  spendDeltas,
  fleetRecords,
  budgetKey,
  isVerificationAgent,
} from "../src/spend.js";

test("assistantTotals sums cost and output tokens per agent, ignoring user messages and missing fields", () => {
  const messages = [
    { info: { role: "assistant", agent: "fleet-luban", cost: 0.4, tokens: { output: 1200 } } },
    { info: { role: "user" } },
    { info: { role: "assistant", agent: "fleet-luban", cost: 0.1, tokens: { output: 300 } } },
    { info: { role: "assistant", agent: "fleet-panguan", cost: 0.25, tokens: { output: 500 } } },
    { info: { role: "assistant", agent: "fleet-ningque" } },
    { info: { role: "assistant" } },
    { parts: [] },
  ];
  const totals = assistantTotals(messages);
  assert.equal(totals["fleet-luban"].usd, 0.5);
  assert.equal(totals["fleet-luban"].tokens, 1500);
  assert.equal(totals["fleet-panguan"].usd, 0.25);
  assert.equal(totals["fleet-panguan"].tokens, 500);
  assert.equal(totals["fleet-ningque"].usd, 0);
  assert.equal(totals["fleet-ningque"].tokens, 0);
  assert.equal(totals["build"], undefined, "user messages and messages with no agent are ignored");
});

test("spendDeltas charges only growth since the watermark: full, then delta, then nothing", () => {
  const totals = { "fleet-luban": { usd: 0.5, tokens: 1500 } };
  const first = spendDeltas(totals, null);
  assert.deepEqual(first.records, [{ agent: "fleet-luban", usd: 0.5, tokens: 1500 }]);
  assert.deepEqual(first.watermark, totals);

  const grown = { "fleet-luban": { usd: 0.7, tokens: 1900 } };
  const second = spendDeltas(grown, first.watermark);
  assert.deepEqual(second.records, [{ agent: "fleet-luban", usd: 0.2, tokens: 400 }]);

  const third = spendDeltas(grown, second.watermark);
  assert.deepEqual(third.records, [], "no growth means no records");
});

test("spendDeltas clamps when history shrinks and adopts the lower totals (never negative)", () => {
  const totals = { "fleet-luban": { usd: 0.3, tokens: 800 } };
  const watermark = { "fleet-luban": { usd: 0.9, tokens: 2000 } };
  const delta = spendDeltas(totals, watermark);
  assert.deepEqual(delta.records, [], "shrunk history must not produce a negative delta");
  assert.deepEqual(delta.watermark, totals, "the watermark adopts the lower totals");
});

test("fleetRecords drops non-fleet agents; budgetKey maps fleet-panguan → panguan", () => {
  const records = [
    { agent: "fleet-luban", usd: 0.4, tokens: 1200 },
    { agent: "build", usd: 0.9, tokens: 900 },
    { agent: "fleet-panguan", usd: 0.25, tokens: 500 },
  ];
  const fleet = fleetRecords(records);
  assert.deepEqual(fleet, [
    { agent: "fleet-luban", usd: 0.4, tokens: 1200 },
    { agent: "fleet-panguan", usd: 0.25, tokens: 500 },
  ]);
  assert.equal(budgetKey("fleet-panguan"), "panguan");
  assert.equal(budgetKey("fleet-luban"), "luban");
  assert.equal(budgetKey("build"), "build");
});

test("isVerificationAgent marks the judge role from the registry, with the panguan fallback", () => {
  const fleet = {
    roles: [
      { id: "panguan", activation: "judge" },
      { id: "luban", activation: "standing" },
    ],
  };
  assert.equal(isVerificationAgent("fleet-panguan", fleet), true);
  assert.equal(isVerificationAgent("fleet-luban", fleet), false);
  assert.equal(isVerificationAgent("fleet-panguan", null), true, "null fleet falls back to panguan");
  assert.equal(isVerificationAgent("fleet-panguan", { roles: [] }), true, "empty fleet falls back to panguan");
  assert.equal(isVerificationAgent("fleet-luban", null), false);
});
