import { expect, test } from "vitest";
import { findSum, mergeLists, parseList } from "../src/blocklist-text";
import catalog from "../src/catalog.json";

test("every list has its own bit", () => {
  expect(catalog.map(({ bit }) => bit)).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256]);
});

test("a list of domains is cleaned, sorted and without covered subdomains", () => {
  const text = "\uFEFF# comment\r\n*.b.com\r\nA.com # why\n\nx.a.com\ny.x.a.com\nnot a domain\n1.2.3.4\nba.com\nb.com";
  expect(parseList(text)).toEqual(["a.com", "b.com", "ba.com"]);
});

test("a hosts file", () => {
  const text = `127.0.0.1 localhost
127.0.0.1 localhost.localdomain
255.255.255.255 broadcasthost
::1 ip6.example.com
0.0.0.0 0.0.0.0
0.0.0.0 ads.com # comment
127.0.0.1\ttracker.net
plain.com`;
  expect(parseList(text)).toEqual(["ads.com", "plain.com", "tracker.net"]);
});

test("an adblock list", () => {
  const text = "! Title: ads\n[Adblock Plus]\n||ads.com^\n||*.b.com^\n@@||good.com^\n||c.com^$third-party\n##.banner";
  expect(parseList(text)).toEqual(["ads.com", "b.com"]);
});

test("merging adds the bits of equal domains", () => {
  const lists = [
    { bit: 1, text: "a.com\nc.com" },
    { bit: 2, text: "a.com\nb.com\nx.c.com\n" },
    { bit: 8, text: "" },
    { bit: 256, text: "a.com" },
  ];
  expect(mergeLists(lists)).toBe("a.com\t259\nb.com\t2\nc.com\t1\nx.c.com\t2");
  expect(mergeLists([])).toBe("");
});

test("the lookup finds every line and nothing else", () => {
  // Characters below and above the dot, the tab and the digits, with names that start alike.
  const domains = ["a.com", "a.com-x.net", "a.com.de", "a.co", "a-b.com", "a0.com", "a_b.com", "b.com", "z.com"];
  for (let size = 0; size <= domains.length; size++) {
    const listed = domains.slice(0, size).sort();
    const text = mergeLists([{ bit: 16, text: listed.join("\n") }]);
    for (const end of ["", "\n"]) {
      for (const domain of domains) expect(findSum(text + end, domain)).toBe(listed.includes(domain) ? 16 : 0);
      for (const other of ["a", "com", ".", "a.com\t16", "zz.com", ""]) expect(findSum(text + end, other)).toBe(0);
    }
  }
});

test("more lines than fit in one chunk", () => {
  const domains = Array.from({ length: 10_000 }, (_, i) => `d${i}.com`).sort();
  const text = mergeLists([
    { bit: 1, text: domains.join("\n") },
    { bit: 2, text: domains.filter((_, i) => i % 3 === 0).join("\n") },
  ]);
  expect(text.split("\n")).toHaveLength(10_000);
  expect(domains.every((domain, i) => findSum(text, domain) === (i % 3 === 0 ? 3 : 1))).toBe(true);
});
