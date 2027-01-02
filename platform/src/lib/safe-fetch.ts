import "server-only";
import dns from "node:dns";
import net from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

/**
 * Fetches pages from addresses we don't control. Business websites come from a
 * public directory, so a listing could point at an internal address; every
 * connection is checked against private ranges after DNS resolution, and
 * redirects are followed by hand so each hop is checked too.
 */
export const USER_AGENT = "Mozilla/5.0 (compatible; SiteCheckBot/1.0)";

const blocked = new net.BlockList();
for (const [addr, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) blocked.addSubnet(addr, bits, "ipv4");
// Only global unicast IPv6 (2000::/3) is reachable; this blocks the rest plus tunnelled IPv4.
const publicV6 = new net.BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
for (const [addr, bits] of [["2001::", 32], ["2002::", 16], ["2001:db8::", 32]] as const) blocked.addSubnet(addr, bits, "ipv6");

export function isPublicAddress(ip: string) {
  const family = net.isIP(ip);
  if (family === 4) return !blocked.check(ip, "ipv4");
  if (family === 6) return publicV6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
  return false;
}

const allowPrivate = () => process.env.ALLOW_PRIVATE_FETCH === "1" && process.env.NODE_ENV !== "production";

const agent = new Agent({
  connect: {
    timeout: 8000,
    lookup(hostname, options, cb) {
      dns.lookup(hostname, { ...options, all: true }, (err, list) => {
        if (err) return cb(err, "", 4);
        const addrs = list as dns.LookupAddress[];
        if (!allowPrivate() && addrs.some((a) => !isPublicAddress(a.address))) {
          return cb(Object.assign(new Error("Address is not public"), { code: "EPRIVATE" }), "", 4);
        }
        if (options.all) (cb as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, addrs);
        else cb(null, addrs[0].address, addrs[0].family);
      });
    },
  },
});

export class FetchProblem extends Error {
  constructor(readonly kind: "private" | "dns" | "refused" | "certificate" | "timeout" | "too_large" | "other", message: string) {
    super(message);
  }
}

export type Fetched = { status: number; url: string; type: string; server: string; body: Buffer; ms: number };

export async function safeFetch(start: string, opts: { maxBytes: number; accept: string; timeoutMs?: number }): Promise<Fetched> {
  const began = Date.now();
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 15_000);
  let url = new URL(start);
  try {
    for (let hop = 0; hop < 6; hop++) {
      if (!/^https?:$/.test(url.protocol)) throw new FetchProblem("private", "Unsupported address");
      const literal = url.hostname.replace(/^\[|\]$/g, "");
      if (net.isIP(literal) && !isPublicAddress(literal) && !allowPrivate()) throw new FetchProblem("private", "Address is not public");
      const res = await undiciFetch(url, {
        dispatcher: agent,
        redirect: "manual",
        signal,
        headers: { "user-agent": USER_AGENT, accept: opts.accept, "accept-language": "en-US,en;q=0.8" },
      });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        await res.body?.cancel();
        url = new URL(location, url);
        continue;
      }
      const ms = Date.now() - began;
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of res.body ?? []) {
        size += chunk.byteLength;
        if (size > opts.maxBytes) throw new FetchProblem("too_large", "Response is too large");
        chunks.push(chunk);
      }
      return { status: res.status, url: url.toString(), type: res.headers.get("content-type") ?? "", server: res.headers.get("server") ?? "", body: Buffer.concat(chunks), ms };
    }
    throw new FetchProblem("other", "Too many redirects");
  } catch (e) {
    if (e instanceof FetchProblem) throw e;
    const err = e as Error & { cause?: { code?: string; message?: string } };
    const code = err.cause?.code ?? "";
    if (code === "EPRIVATE") throw new FetchProblem("private", "Address is not public");
    if (code === "ENOTFOUND") throw new FetchProblem("dns", "The web address does not exist");
    if (code === "ECONNREFUSED") throw new FetchProblem("refused", "The server refused the connection");
    if (/CERT|SSL|TLS/i.test(code)) throw new FetchProblem("certificate", "The security certificate is invalid");
    if (err.name === "TimeoutError" || code.includes("TIMEOUT")) throw new FetchProblem("timeout", "The site did not respond in time");
    throw new FetchProblem("other", err.cause?.message ?? err.message);
  }
}
