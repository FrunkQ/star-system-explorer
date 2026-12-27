#!/usr/bin/env node
// Tars's own GitHub hand (feedback loop FB2). Every public write a first-pass run makes (comment, label, milestone,
// close) goes through here, signed as the Tars GitHub App, never through `gh api`, which would post as Alex.
//
//   node scripts/feedback/tars.mjs check                    sign in, list the installed repositories (read only)
//   node scripts/feedback/tars.mjs api GET /repos/FrunkQ/star-system-explorer/issues/12
//   node scripts/feedback/tars.mjs api POST /repos/FrunkQ/star-system-explorer/issues/12/comments --input body.json
//
// Needs TARS_APP_ID and TARS_APP_PRIVATE_KEY in the environment (project settings, never a file). The token is never
// printed. A key pasted with its line breaks lost is put back together (see pemFrom).
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The key as a PEM, whatever happened to its line breaks on the way into the environment. */
export function pemFrom(raw) {
  const s = String(raw ?? "").replace(/\\n/g, "\n").trim();
  const m = s.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  if (!m) throw new Error("TARS_APP_PRIVATE_KEY does not look like a PEM private key");
  const body = m[2].replace(/\s+/g, "");
  return `-----BEGIN ${m[1]}-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END ${m[1]}-----\n`;
}

const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");

export function appJwt(id, pem, now = Math.floor(Date.now() / 1000)) {
  const head = b64({ alg: "RS256", typ: "JWT" });
  const body = b64({ iat: now - 60, exp: now + 540, iss: String(id) });
  return `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(pem, "base64url")}`;
}

async function gh(path, auth, method = "GET", body) {
  const r = await fetch(`https://api.github.com${path}`, {
    method,
    headers: { authorization: auth, accept: "application/vnd.github+json", "user-agent": "tars-starsystemx", ...(body ? { "content-type": "application/json" } : {}) },
    body,
  });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}

let cached = null;
export async function token(repo = "FrunkQ/star-system-explorer") {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const id = process.env.TARS_APP_ID;
  if (!id) throw new Error("TARS_APP_ID is not set");
  const jwt = appJwt(id, pemFrom(process.env.TARS_APP_PRIVATE_KEY));
  const inst = await gh(`/repos/${repo}/installation`, `Bearer ${jwt}`);
  if (inst.status !== 200) throw new Error(`Tars is not installed on ${repo} (${inst.status})`);
  const t = await gh(`/app/installations/${inst.body.id}/access_tokens`, `Bearer ${jwt}`, "POST");
  if (!t.body?.token) throw new Error(`no token (${t.status}): ${t.body?.message ?? "GitHub gave no reason"}`);
  cached = { token: t.body.token, until: Date.parse(t.body.expires_at) };
  return cached.token;
}

export async function api(method, path, body) {
  return gh(path, `token ${await token()}`, method, body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, method, path, ...rest] = process.argv.slice(2);
  try {
    if (cmd === "check") {
      const r = await api("GET", "/installation/repositories");
      console.log(`Tars signed in: ${r.status}; installed on ${(r.body?.repositories ?? []).map((x) => x.full_name).join(", ")}`);
    } else if (cmd === "api" && method && path) {
      const i = rest.indexOf("--input");
      const body = i >= 0 ? readFileSync(rest[i + 1], "utf8") : undefined;
      const r = await api(method.toUpperCase(), path, body);
      console.log(JSON.stringify({ status: r.status, body: r.body }, null, 2));
      if (r.status >= 400) process.exitCode = 1;
    } else {
      console.log("usage: tars.mjs check | tars.mjs api METHOD /path [--input body.json]");
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(`tars: ${e.message}`);
    process.exitCode = 1;
  }
}
