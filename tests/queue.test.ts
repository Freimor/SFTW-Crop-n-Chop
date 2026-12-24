import assert from "node:assert/strict";
import test from "node:test";
import { createQueue } from "../src/lib/queue.ts";

test("only the configured number of visitors are active", () => {
  const queue = createQueue({ slots: 2, maxWaiting: 5, ttlMs: 30_000, perIp: 1 });
  const first = queue.join(null, "10.0.0.1", 1_000);
  const second = queue.join(null, "10.0.0.2", 1_100);
  const third = queue.join(null, "10.0.0.3", 1_200);
  assert.equal(first.view.state, "active");
  assert.equal(second.view.state, "active");
  assert.equal(third.view.state, "waiting");
  assert.equal(third.view.position, 1);

  queue.leave(first.id, 1_300);
  const promoted = queue.ping(third.id, 1_400);
  assert.equal(promoted?.state, "active");
});

test("a silent visitor loses the slot", () => {
  const queue = createQueue({ slots: 1, maxWaiting: 5, ttlMs: 1_000, perIp: 1 });
  const first = queue.join(null, "10.0.0.1", 1_000);
  const second = queue.join(null, "10.0.0.2", 1_100);
  assert.equal(second.view.state, "waiting");
  const later = queue.ping(second.id, 2_050);
  assert.equal(later?.state, "active");
  assert.equal(queue.ping(first.id, 2_050), null);
});

test("one address cannot hold every slot", () => {
  const queue = createQueue({ slots: 2, maxWaiting: 5, ttlMs: 30_000, perIp: 1 });
  const first = queue.join(null, "10.0.0.8", 1_000);
  const again = queue.join(null, "10.0.0.8", 1_100);
  const other = queue.join(null, "10.0.0.9", 1_200);
  assert.equal(first.view.state, "active");
  assert.equal(again.view.state, "waiting");
  assert.equal(other.view.state, "active");
});

test("a full waiting line refuses a new visitor", () => {
  const queue = createQueue({ slots: 1, maxWaiting: 1, ttlMs: 30_000, perIp: 1 });
  queue.join(null, "10.0.0.1", 1_000);
  const waiting = queue.join(null, "10.0.0.2", 1_100);
  const refused = queue.join(null, "10.0.0.3", 1_200);
  assert.equal(waiting.view.state, "waiting");
  assert.equal(refused.view.state, "full");
  assert.equal(refused.id, "");
});
