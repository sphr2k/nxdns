import * as DnsPacket from "@portable/dns-packet";
import { expect, test } from "vitest";
import { blockedAnswer, cnameTargets, parseQuery } from "../src/dns-message";
import { createQuery } from "./helpers";

/** Id 1, RD, one question, and then these bytes. */
const raw = (...bytes: number[]) => new Uint8Array([0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, ...bytes]);
const label = (text: string) => [text.length, ...new TextEncoder().encode(text)];

test("the name of a query is in lower case", () => {
  expect(parseQuery(createQuery("WwW.Example.com"))?.name).toBe("www.example.com");
});

test("special names do not crash and keep their labels apart", () => {
  expect(parseQuery(raw(0, 0, 2, 0, 1))?.name).toBe(".");
  expect(parseQuery(raw(...label("x.ads"), ...label("com"), 0, 0, 1, 0, 1))?.name).toBe("x\\.ads.com");
  expect(parseQuery(raw(...label("x\\"), ...label("com"), 0, 0, 1, 0, 1))?.name).toBe("x\\\\.com");
  expect(parseQuery(raw(1, 0xff, 0, 0, 1, 0, 1))?.name).toBe("\\255");
});

test.each([
  ["nothing", new Uint8Array()],
  ["a cut header", raw().subarray(0, 11)],
  ["no question", createQuery("a.com", "A", { questions: [] })],
  ["two questions", createQuery("a.com", "A", { questions: [1, 2].map(() => ({ name: "a.com", type: "A" })) })],
  ["a cut name", raw(3, 97)],
  ["a cut type", raw(...label("com"), 0, 0)],
  ["a pointer to itself", raw(0xc0, 12, 0, 1, 0, 1)],
  ["a response", createQuery("a.com", "A", { type: "response" })],
  ["another opcode", createQuery("a.com", "A", { opcode: "UPDATE" })],
])("%s is no query", (_, message) => expect(parseQuery(message)).toBeNull());

const block = (message: Uint8Array, mode: "null-ip" | "nxdomain") => blockedAnswer(parseQuery(message)!, mode);

test.each(["HTTPS", "TYPE65", "SVCB", "TYPE64", "TYPE65280"])("type %s survives in the question", (type) => {
  // The library writes types without a name as numbers.
  const number = { HTTPS: 65, SVCB: 64 }[type] ?? Number(type.slice(4));
  const query = raw(...label("aDs"), ...label("cOm"), 0, number >> 8, number & 255, 0, 1);
  const answer = block(query, "null-ip");
  expect(answer.subarray(12)).toEqual(query.subarray(12));
  expect([...answer.subarray(0, 12)]).toEqual([0, 1, 0x81, 0x80, 0, 1, 0, 0, 0, 0, 0, 0]);
});

test("a blocked answer echoes the question byte by byte and drops EDNS", () => {
  const plain = createQuery("aDs.ExAmple.com", "AAAA");
  const query = createQuery("aDs.ExAmple.com", "AAAA", { additionals: [{ type: "OPT", dnssecOk: true }] });
  const answer = block(query, "null-ip");
  expect(answer.subarray(12, plain.length)).toEqual(plain.subarray(12));
  expect(DnsPacket.decode(answer)).toMatchObject({
    id: 4711,
    type: "response",
    rcode: "NOERROR",
    flags: { rd: true, ra: true, aa: false, tc: false, ad: false, cd: false },
    answers: [{ name: "aDs.ExAmple.com", type: "AAAA", class: "IN", ttl: 300, data: "::" }],
    authorities: [],
    additionals: [],
  });
});

test("recursion desired is copied and not invented", () => {
  const query = createQuery("ads.com", "A", { flags: {} });
  expect(DnsPacket.decode(block(query, "nxdomain"))).toMatchObject({
    rcode: "NXDOMAIN",
    flags: { rd: false, ra: true },
    answers: [],
  });
});

test("CNAME targets before records of an unknown type, in order", () => {
  const svcb = new Uint8Array([0, 1, 0]);
  const answer = DnsPacket.encode(
    {
      type: "response",
      questions: [{ name: "www.shop.de", type: "HTTPS" }],
      answers: [
        { name: "www.shop.de", type: "CNAME", data: "Shop.Tracker.net" },
        { name: "shop.tracker.net", type: "CNAME", data: "edge.cdn.com" },
        { name: "edge.cdn.com", type: "HTTPS", data: svcb },
        { name: "edge.cdn.com", type: "SVCB", data: svcb },
      ],
    },
    { compress: true },
  );
  expect(cnameTargets(answer)).toEqual(["shop.tracker.net", "edge.cdn.com"]);
  expect(cnameTargets(answer.subarray(0, answer.length - 1))).toEqual([]);
  expect(cnameTargets(new Uint8Array(3))).toEqual([]);
});
