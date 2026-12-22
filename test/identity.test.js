import test from "node:test";
import assert from "node:assert/strict";
import { createDocumentId, getUserDocumentId } from "../utils/identity.js";

test("user document IDs are stable for normalized email addresses", () => {
  assert.equal(
    getUserDocumentId(" Alice@example.com "),
    getUserDocumentId("alice@example.com")
  );
});

test("user document IDs are deterministic strings suitable for Cosmos IDs", () => {
  const first = getUserDocumentId("alice@example.com");
  const second = getUserDocumentId("bob@example.com");

  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
  assert.equal(createDocumentId().length, 36);
});
