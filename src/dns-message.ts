import * as DnsPacket from "@portable/dns-packet";

export const DNS_TYPE = "application/dns-message";
export const TTL = 300;

export interface Query {
  /** In lower case. A dot inside a label is written as `\.`, and the root is `.`. */
  name: string;
  packet: DnsPacket.DecodedPacket;
  /** With the upper and lower case of the query. Some resolvers check that it comes back. */
  question: DnsPacket.DecodedQuestion;
}

function decode(message: Uint8Array): DnsPacket.DecodedPacket | null {
  try {
    return DnsPacket.decode(message);
  } catch {
    return null;
  }
}

/** Null if this is not a query with one question. */
export function parseQuery(message: Uint8Array): Query | null {
  const packet = decode(message);
  const question = packet?.questions[0];
  if (!packet || !question || packet.questions.length > 1) return null;
  if (packet.type !== "query" || packet.opcode !== "QUERY") return null;
  return { name: question.name.toLowerCase(), packet, question };
}

/** The CNAME targets in an answer, in lower case. None if it cannot be parsed. */
export const cnameTargets = (message: Uint8Array): string[] =>
  (decode(message)?.answers ?? []).flatMap((record) => (record.type === "CNAME" ? [record.data.toLowerCase()] : []));

const NULL_IPS: Record<string, string> = { A: "0.0.0.0", AAAA: "::" };

export function blockedAnswer({ packet, question }: Query, mode: "null-ip" | "nxdomain"): Uint8Array<ArrayBuffer> {
  const { name, class: recordClass } = question;
  const type = question.type as "A" | "AAAA";
  const data = mode === "null-ip" ? NULL_IPS[type] : undefined;
  return DnsPacket.encode({
    type: "response",
    id: packet.id,
    flags: { rd: packet.flags.rd, ra: true },
    rcode: mode === "nxdomain" ? "NXDOMAIN" : "NOERROR",
    questions: [question],
    answers: data ? [{ name, type, class: recordClass, ttl: TTL, data }] : [],
  });
}
