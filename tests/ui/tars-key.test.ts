// Tars's key survives however the environment stored it (16 Dec 2026: pasted as one line, breaks lost).
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createPublicKey, createVerify } from "node:crypto";
import { appJwt, pemFrom } from "../../scripts/feedback/tars.mjs";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
const verify = (jwt: string, key: string) => {
  const [h, b, s] = jwt.split(".");
  return createVerify("RSA-SHA256").update(`${h}.${b}`).verify(createPublicKey(key), s!, "base64url");
};

test("a PEM with its line breaks stripped, or written as \\n, signs the same", () => {
  for (const raw of [pem, pem.replace(/\n/g, ""), pem.replace(/\n/g, "\\n"), pem.replace(/\n/g, " ")]) {
    const jwt = appJwt("6250139", pemFrom(raw), 1_800_000_000);
    assert.ok(verify(jwt, pem), "signature checks");
    assert.equal(JSON.parse(Buffer.from(jwt.split(".")[1]!, "base64url").toString()).iss, "6250139");
  }
});

test("anything that is not a key is refused plainly", () => {
  assert.throws(() => pemFrom("not a key"), /PEM/);
  assert.throws(() => pemFrom(undefined), /PEM/);
});
