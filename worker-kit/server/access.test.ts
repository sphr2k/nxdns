import { generateKeyPair } from "jose";
import { beforeEach, expect, test, vi } from "vitest";
import { type AccessEnv, isSignedIn } from "./access";
import { createTestAccess } from "../testing";

const access = await createTestAccess();
beforeEach(() => {
  vi.stubGlobal("fetch", async (input: RequestInfo) => {
    expect(new Request(input).url).toBe(access.certs.url);
    return Response.json(access.certs.body);
  });
});

const check = (token?: string, env: AccessEnv = access.env, ctx: Parameters<typeof isSignedIn>[2] = {}) =>
  isSignedIn(
    new Request("https://app.example.com", { headers: token ? { "cf-access-jwt-assertion": token } : {} }),
    env,
    ctx,
  );

test("only tokens of our Access application get in", async () => {
  expect(await check(await access.createToken())).toBe(true);
  expect(await check()).toBe(false);
  expect(await check("nonsense")).toBe(false);
  expect(await check(await access.createToken({ aud: "other" }))).toBe(false);
  expect(await check(await access.createToken({ iss: "https://other.cloudflareaccess.com" }))).toBe(false);
  expect(await check(await access.createToken({ exp: "-1h" }))).toBe(false);
  expect(await check(await access.createToken({}, (await generateKeyPair("RS256")).privateKey))).toBe(false);
});

test("without configuration, no token gets in", async () => {
  const token = await access.createToken();
  for (const env of [
    {},
    { ACCESS_ISSUER: "", ACCESS_AUD: "" },
    { ...access.env, ACCESS_AUD: "" },
    { ...access.env, ACCESS_ISSUER: "https://cloudflareaccess.com.evil.com" },
  ]) {
    expect(await check(token, env)).toBe(false);
  }
});

test("where Cloudflare passes on the login, it counts", async () => {
  const ctx = { access: { aud: "audience", getIdentity: async () => undefined } };
  expect(await check(undefined, {}, ctx)).toBe(true);
});
