type Result<T> = ({ ok: true } & T) | { ok: false; error: string; status: number };

/** Calls one of our JSON endpoints and always resolves to a result with a readable error. */
export async function post<T = object>(url: string, body: unknown): Promise<Result<T>> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) return data;
    return { ok: false, error: data?.error ?? "The server didn't answer properly. Try again.", status: res.status };
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check your connection and try again.", status: 0 };
  }
}
