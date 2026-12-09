import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadWaves,
  addWave,
  waveState,
  waveReady,
  checkWaveGates,
  nextReadyWave,
  detectCycle,
} from "../fleet/waves.js";

function tempDir() {
  return mkdtempSync(join(tmpdir(), "pstack-waves-"));
}

test("waves: addWave -> loadWaves round-trip", () => {
  const dir = tempDir();
  const path = join(dir, "waves.yaml");
  addWave({ id: "W1", title: "Build", tasks: ["t1", "t2"], depends_on: [], deps: [], path });
  const loaded = loadWaves(path);
  assert.equal(loaded.waves.length, 1);
  assert.equal(loaded.waves[0].id, "W1");
  assert.equal(loaded.waves[0].title, "Build");
  assert.deepEqual(loaded.waves[0].tasks, ["t1", "t2"]);
});

test("waves: addWave rejects empty id and duplicate id", () => {
  const dir = tempDir();
  const path = join(dir, "waves.yaml");
  assert.throws(() => addWave({ id: "", title: "x", tasks: [], depends_on: [], deps: [], path }));
  addWave({ id: "W1", title: "x", tasks: [], depends_on: [], deps: [], path });
  assert.throws(() => addWave({ id: "W1", title: "y", tasks: [], depends_on: [], deps: [], path }));
});

test("waves: waveState derives from queue task statuses", () => {
  const wave = { id: "W1", tasks: ["t1", "t2"] };
  assert.equal(waveState(wave, [{ id: "t1", status: "done" }, { id: "t2", status: "done" }]), "done");
  assert.equal(waveState(wave, [{ id: "t1", status: "done" }, { id: "t2", status: "running" }]), "running");
  assert.equal(waveState(wave, [{ id: "t1", status: "done" }, { id: "t2", status: "todo" }]), "todo");
});

test("waves: waveReady blocks on unfinished depends_on", () => {
  const waves = [
    { id: "W1", tasks: ["t1"], depends_on: [] },
    { id: "W2", tasks: ["t2"], depends_on: ["W1"] },
  ];
  const blocked = waveReady(waves[1], waves, [{ id: "t1", status: "todo" }]);
  assert.equal(blocked.ready, false);
  assert.match(blocked.reason, /W1/);
  const ok = waveReady(waves[1], waves, [{ id: "t1", status: "done" }]);
  assert.equal(ok.ready, true);
});

test("waves: nextReadyWave returns first ready wave", () => {
  const waves = [
    { id: "W1", tasks: ["t1"], depends_on: [] },
    { id: "W2", tasks: ["t2"], depends_on: ["W1"] },
  ];
  const next = nextReadyWave(waves, [{ id: "t1", status: "done" }]);
  assert.equal(next?.id, "W2");
});

test("waves: detectCycle flags a cycle", () => {
  const waves = [
    { id: "W1", tasks: [], depends_on: ["W2"] },
    { id: "W2", tasks: [], depends_on: ["W1"] },
  ];
  const result = detectCycle(waves);
  assert.equal(result.cycle, true);
  assert.ok(result.path.length >= 2);
});

test("waves: checkWaveGates reports per-wave readiness", () => {
  const waves = [
    { id: "W1", tasks: ["t1"], depends_on: [] },
    { id: "W2", tasks: ["t2"], depends_on: ["W1"] },
  ];
  const rows = checkWaveGates(waves, [{ id: "t1", status: "todo" }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, "W1");
  assert.equal(rows[0].ready, true);
  assert.equal(rows[1].id, "W2");
  assert.equal(rows[1].ready, false);
});
