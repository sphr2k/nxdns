import { expect, test } from "vitest";
import { toDomain, withParents } from "../src/domain";

test.each([
  ["ads.example.com", "ads.example.com"],
  ["https://*.Ads.example.com/path", "ads.example.com"],
  ["ads.example.com:443", "ads.example.com"],
  [" ads.example.com. ", "ads.example.com"],
  ["*.ads.example.com", "ads.example.com"],
  ["müller.de", "xn--mller-kva.de"],
  ["_dmarc.example.com", "_dmarc.example.com"],
])("%s means %s", (input, domain) => expect(toDomain(input)).toBe(domain));

test.each([
  "",
  "localhost",
  "192.168.1.1",
  "a b.com",
  "a..com",
  "https://",
  `${"a".repeat(64)}.com`,
  "a\\.b.com?",
  7,
  null,
])("%s is no domain", (input) => expect(toDomain(input)).toBeNull());

test("parents", () => {
  expect([...withParents("a.b.com")]).toEqual(["a.b.com", "b.com", "com"]);
  expect([...withParents(".")]).toEqual(["."]);
});

test("a dot or backslash inside a label separates nothing", () => {
  expect([...withParents("x\\.ads.com")]).toEqual(["x\\.ads.com", "com"]);
  expect([...withParents("x\\\\.ads.com")]).toEqual(["x\\\\.ads.com", "ads.com", "com"]);
});
