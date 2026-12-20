import assert from "node:assert/strict";
import { test } from "node:test";
import { sanitizeEmailHtml } from "../src/lib/sanitize";

test("retire les scripts et les URL javascript", () => {
  const clean = sanitizeEmailHtml(
    `<p>Bonjour</p><script>alert(1)</script><a href="javascript:alert(1)">x</a>`,
  );
  assert.equal(clean.includes("script"), false);
  assert.equal(clean.includes("javascript:"), false);
  assert.equal(clean.includes("Bonjour"), true);
});
