import assert from "node:assert/strict";
import { test } from "vitest";
import activate from "../fixtures/activate.json" with { type: "json" };
import award from "../fixtures/award.json" with { type: "json" };
import receipt from "../fixtures/receipt.json" with { type: "json" };
import release from "../fixtures/release.json" with { type: "json" };
import {
  memoryGrantForRelease,
  memoryGrantReceipt,
  memoryGrantReceiptMatching,
  memoryGrantRequest,
  memoryTapsRequest,
  releaseManifest,
  sameMemoryGrant,
  tapsRequest,
} from "./index.ts";

test("both grants resolve against the example release and the receipt echoes activation", () => {
  const request = memoryGrantForRelease(releaseManifest.parse(release));
  const first = request.parse(activate);
  const later = request.parse(award);
  assert.notEqual(first.operation_id, later.operation_id);
  assert.notEqual(first.evidence_ref, later.evidence_ref);
  const match = memoryGrantReceiptMatching(first);
  assert.deepEqual(match.parse(receipt), receipt);
  for (const change of [
    { event_id: "other" },
    { release_id: "other" },
    { operation_id: later.operation_id },
  ]) {
    assert(!match.safeParse({ ...receipt, ...change }).success);
  }
  for (const change of [
    { event_id: "other" },
    { release_id: "other" },
    { grant: { ...award.grant, item_ids: ["missing"] } },
  ]) {
    assert(!request.safeParse({ ...award, ...change }).success);
  }
});

test("v1 bodies require every field and reject extra keys, unsupported versions and malformed IDs", () => {
  for (const [schema, body] of [
    [memoryGrantRequest, activate],
    [memoryGrantReceipt, receipt],
    [releaseManifest, release],
  ] as const) {
    for (const key of Object.keys(body)) {
      assert(!schema.safeParse({ ...body, [key]: undefined }).success);
    }
    for (const change of [
      { version: 2 },
      { version: "1" },
      { uid: "abcd" },
      { user_id: "owner" },
      { event_id: "A" },
      { release_id: "x".repeat(65) },
    ]) {
      assert(!schema.safeParse({ ...body, ...change }).success);
    }
  }
  const op = activate.operation_id;
  for (const bad of [
    op.toUpperCase(),
    op.replace("-43a8", "-13a8"),
    op.replace("-bb60", "-7b60"),
    "bad",
  ]) {
    assert(!memoryGrantRequest.safeParse({ ...activate, operation_id: bad }).success);
    assert(!memoryGrantReceipt.safeParse({ ...receipt, receipt_id: bad }).success);
  }
  for (const grant of [
    { type: "reset", item_ids: [] },
    { ...award.grant, owner: "x" },
    { type: "activate" },
  ]) {
    assert(!memoryGrantRequest.safeParse({ ...activate, grant }).success);
  }
});

test("only activation allows zero items, both allow up to 100 distinct IDs", () => {
  const hundred = Array.from({ length: 100 }, (_, i) => String(i));
  for (const type of ["activate", "award"]) {
    const accepts = (item_ids: string[]) =>
      memoryGrantRequest.safeParse({ ...activate, grant: { type, item_ids } }).success;
    assert.equal(accepts([]), type === "activate");
    assert(accepts(hundred));
    assert(accepts(["a".repeat(64)]));
    for (const ids of [
      ["arm", "arm"],
      [""],
      ["_arm"],
      ["Arm"],
      ["x".repeat(65)],
      [...hundred, "arm"],
    ]) {
      assert(!accepts(ids));
    }
  }
});

test("a release can share assets or have no items, but all IDs must resolve uniquely", () => {
  const [asset] = release.assets;
  const [item] = release.items;
  const accepts = (change: object) => releaseManifest.safeParse({ ...release, ...change }).success;
  assert(accepts({ items: [] }));
  assert(accepts({ items: [item, { ...item, item_id: "hand" }] }));
  assert(!accepts({ viewer_version: 2 }));
  assert(!accepts({ assets: [] }));
  assert(!accepts({ assets: [asset, { ...asset, bytes: 1 }] }));
  assert(!accepts({ items: [item, item] }));
  for (const change of [{ asset_id: "missing" }, { item_id: "/arm" }, { url: "private" }]) {
    assert(!accepts({ items: [{ ...item, ...change }] }));
  }
  for (const change of [
    { asset_id: "../arm" },
    { sha256: asset.sha256.toUpperCase() },
    { sha256: "abc" },
    { path: "private" },
    ...[0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1].map((bytes) => ({ bytes })),
  ]) {
    assert(!accepts({ assets: [{ ...asset, ...change }], items: [] }));
  }
});

test("retry equality ignores JSON formatting and key order but preserves all values and array order", () => {
  const grant = { type: "activate", item_ids: ["arm", "hand"] };
  const original = memoryGrantRequest.parse({ ...activate, grant });
  const reordered = {
    grant: { item_ids: grant.item_ids, type: grant.type },
    evidence_ref: activate.evidence_ref,
    operation_id: activate.operation_id,
    release_id: activate.release_id,
    event_id: activate.event_id,
    version: 1,
  };
  const retry = memoryGrantRequest.parse(JSON.parse(JSON.stringify(reordered, null, 4)));
  assert(sameMemoryGrant(original, retry));
  for (const change of [
    { release_id: "other" },
    { event_id: "other" },
    { operation_id: award.operation_id },
    { evidence_ref: award.evidence_ref },
    { grant: { ...grant, type: "award" } },
    { grant: { ...grant, item_ids: ["hand", "arm"] } },
    { grant: { ...grant, item_ids: ["arm"] } },
    { grant: { ...grant, item_ids: ["arm", "leg"] } },
  ]) {
    assert(!sameMemoryGrant(original, memoryGrantRequest.parse({ ...original, ...change })));
  }
});

test("the default hand-off drops evidence and opted-in batches can mix verified and ordinary taps", () => {
  const tap = { client_tap_id: "tap-1", user_id: "user", tapped_at: null };
  const ordinary = { ...tap, client_tap_id: "tap-2" };
  const batch = (evidence_ref: unknown) => ({
    station_id: "s",
    taps: [{ ...tap, evidence_ref }, ordinary],
  });
  const verified = batch(activate.evidence_ref);
  const legacy = { station_id: "s", taps: [tap, ordinary] };
  assert.deepEqual(tapsRequest.parse(verified), legacy);
  assert.deepEqual(memoryTapsRequest.parse(legacy), legacy);
  assert.deepEqual(memoryTapsRequest.parse(verified), verified);
  for (const evidence_ref of [null, "a".repeat(31), "a".repeat(129), "/".repeat(32)]) {
    assert(!memoryTapsRequest.safeParse(batch(evidence_ref)).success);
    assert(!memoryGrantRequest.safeParse({ ...activate, evidence_ref }).success);
  }
});

test("legacy and opt-in hand-offs accept the same batch sizes", () => {
  for (const size of [0, 1, 500, 501]) {
    const taps = Array.from({ length: size }, (_, i) => ({
      client_tap_id: String(i),
      user_id: "user",
      tapped_at: null,
    }));
    for (const schema of [tapsRequest, memoryTapsRequest]) {
      assert.equal(schema.safeParse({ station_id: "s", taps }).success, size >= 1 && size <= 500);
    }
  }
});
