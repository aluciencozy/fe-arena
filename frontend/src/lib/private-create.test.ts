import assert from "node:assert/strict";
import test from "node:test";
import { isPrivateCreateResponseForActiveRequest, privateRequestId } from "./private-create";

test("a guest on a LAN HTTP origin can create a room without secure-context randomUUID", () => {
  const source = { getRandomValues: crypto.getRandomValues.bind(crypto) } as Crypto;
  const id = privateRequestId(source);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(id, privateRequestId(source));
});

test("correlates room creation responses to the active request", () => {
  assert.equal(isPrivateCreateResponseForActiveRequest(null, "timed-out"), false);
  assert.equal(isPrivateCreateResponseForActiveRequest("new-request", "timed-out"), false);
  assert.equal(isPrivateCreateResponseForActiveRequest("new-request", "new-request"), true);
  assert.equal(isPrivateCreateResponseForActiveRequest("new-request", undefined), false);
});
