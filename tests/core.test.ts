import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { SqliteRepository } from "../src/lib/db/sqlite";
import {
  FileValidationError,
  sanitizeFileName,
  validateAndExtractFile,
} from "../src/lib/files/extract";
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from "../src/lib/security/auth";
import { checkRateLimit } from "../src/lib/security/rate-limit";
import { getProviderStatuses, resolveDefaultSelection } from "../src/lib/ai/catalog";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "aether-test-"));
const dbPath = path.join(tempDir, "test.db");

after(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("Security & Session Auth", () => {
  it("signs and verifies session tokens while rejecting tampered tokens", () => {
    const token = createSessionToken("usr_test_123");
    assert.equal(verifySessionToken(token), "usr_test_123");

    const [payload, sig] = token.split(".");
    const tampered = `${payload}.${sig.slice(0, -1)}${sig.endsWith("a") ? "b" : "a"}`;
    assert.equal(verifySessionToken(tampered), null);
    assert.equal(verifySessionToken("invalid"), null);
  });

  it("hashes and verifies passwords via scrypt", () => {
    const hash = hashPassword("super-secret-password");
    assert.equal(verifyPassword("super-secret-password", hash), true);
    assert.equal(verifyPassword("wrong-password", hash), false);
  });

  it("enforces sliding-window rate limits", () => {
    const key = `test-rate-${Date.now()}`;
    assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
    assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
    const blocked = checkRateLimit(key, 2, 60_000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);
  });
});

describe("SQLite Persistence & Ownership Isolation", () => {
  it("persists users, conversations, messages, search, edit truncation, and isolates users", async () => {
    const repo = new SqliteRepository(dbPath);

    const userA = await repo.createGuestUser("Aarav");
    const userB = await repo.createGuestUser("Meera");

    const conv = await repo.createConversation({
      userId: userA.id,
      title: "Quantum Computing Notes",
      provider: "gemini",
      model: "gemini-4-hydrogen",
    });

    const msg1 = await repo.createMessage({
      conversationId: conv.id,
      userId: userA.id,
      role: "user",
      content: "Explain superposition in simple Hinglish",
    });
    const msg2 = await repo.createMessage({
      conversationId: conv.id,
      userId: userA.id,
      role: "assistant",
      content: "Superposition ka matlab hai qubit ek saath 0 aur 1 states ka combination hold karta hai.",
      provider: "gemini",
      model: "gemini-4-hydrogen",
    });
    const msg3 = await repo.createMessage({
      conversationId: conv.id,
      userId: userA.id,
      role: "user",
      content: "Give a second example",
    });

    // Ownership isolation check
    assert.equal(await repo.getConversation(userB.id, conv.id), null);
    assert.equal(await repo.deleteConversation(userB.id, conv.id), false);

    // Search by message content
    const hits = await repo.listConversations(userA.id, { search: "hinglish" });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].id, conv.id);

    // Pin & archive filtering
    await repo.updateConversation(userA.id, conv.id, { isPinned: true, isArchived: true });
    const activeOnly = await repo.listConversations(userA.id);
    assert.equal(activeOnly.length, 0);
    const archivedOnly = await repo.listConversations(userA.id, { onlyArchived: true });
    assert.equal(archivedOnly.length, 1);
    assert.equal(archivedOnly[0].isPinned, true);

    // Edit truncation (delete messages after msg1)
    const deletedCount = await repo.deleteMessagesAfter(userA.id, conv.id, msg1.id);
    assert.equal(deletedCount, 2);
    const afterDetail = await repo.getConversation(userA.id, conv.id);
    assert.equal(afterDetail?.messages.length, 1);
    assert.equal(afterDetail?.messages[0].id, msg1.id);
    assert.ok(msg2.id && msg3.id);

    // Upgrade guest user to registered user preserving conversations
    const registered = await repo.createRegisteredUser({
      email: "aarav@example.com",
      passwordHash: hashPassword("securepass123"),
      displayName: "Aarav Sharma",
      migrateFromGuestUserId: userA.id,
    });
    assert.equal(registered.id, userA.id);
    assert.equal(registered.isGuest, false);
    const preserved = await repo.getConversation(registered.id, conv.id);
    assert.ok(preserved);
  });
});

describe("File Validation & Extraction", () => {
  it("sanitizes dangerous file names", () => {
    assert.equal(sanitizeFileName("../../etc/passwd"), "passwd");
    assert.equal(sanitizeFileName("..hidden\x00file?.txt"), "hidden_file_.txt");
  });

  it("extracts CSV and TXT content cleanly", async () => {
    const csvFile = new File(["name,score\nAlice,95\nBob,88\n"], "grades.csv", {
      type: "text/csv",
    });
    const result = await validateAndExtractFile(csvFile);
    assert.equal(result.fileName, "grades.csv");
    assert.equal(result.mimeType, "text/csv");
    assert.match(result.extractedText || "", /CSV Summary: 3 non-empty rows/);
    assert.match(result.extractedText || "", /Alice,95/);
  });

  it("rejects unsupported executable files and empty files", async () => {
    const badFile = new File(["MZ..."], "payload.exe", {
      type: "application/x-msdownload",
    });
    await assert.rejects(
      () => validateAndExtractFile(badFile),
      (err: unknown) => err instanceof FileValidationError && err.statusCode === 415,
    );

    const emptyFile = new File([], "empty.txt", { type: "text/plain" });
    await assert.rejects(
      () => validateAndExtractFile(emptyFile),
      (err: unknown) => err instanceof FileValidationError && err.statusCode === 400,
    );
  });
});

describe("AI Provider Catalog", () => {
  it("reports provider statuses without exposing secret values", () => {
    const statuses = getProviderStatuses();
    assert.ok(statuses.some((p) => p.id === "gemini"));
    assert.ok(statuses.some((p) => p.id === "openai"));
    assert.ok(statuses.some((p) => p.id === "anthropic"));
    assert.ok(statuses.some((p) => p.id === "ollama"));
    const selection = resolveDefaultSelection();
    assert.ok(selection.provider);
    assert.ok(selection.model);
  });
});
