import assert from "node:assert/strict";
import { test } from "node:test";
import { clientIp } from "../src/lib/session";

test("utilise le dernier saut X-Forwarded-For, pas la valeur fournie par le visiteur", () => {
  const request = new Request("http://localhost/api/state", {
    headers: {
      "x-forwarded-for": "198.51.100.10, 203.0.113.20",
    },
  });
  assert.equal(clientIp(request), "203.0.113.20");
});

test("retombe sur x-real-ip en absence de X-Forwarded-For", () => {
  const request = new Request("http://localhost/api/state", {
    headers: { "x-real-ip": "203.0.113.44" },
  });
  assert.equal(clientIp(request), "203.0.113.44");
});
