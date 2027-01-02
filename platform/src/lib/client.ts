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

/** Sends one picture from a client's private page. */
export async function sendPhoto(token: string, file: File): Promise<Result<{ id: string }>> {
  const small = await shrink(file);
  const res = await fetch(`/api/clients/${token}/photos?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": small.type || "image/unknown" }, body: small });
  const data = await res.json().catch(() => null);
  return data?.ok ? data : { ok: false, error: data?.error ?? "This photo couldn't be sent. Try again.", status: res.status };
}

/** Phone photos are far bigger than a website needs. Logos and graphics are sent as they are. */
async function shrink(file: File): Promise<Blob> {
  if (/png|svg|gif|webp/.test(file.type) && file.size < 4_500_000) return file;
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [Math.round(img.width * scale), Math.round(img.height * scale)];
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return (await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85))) ?? file;
  } catch {
    return file;
  }
}
