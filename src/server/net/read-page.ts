import { htmlToText } from "@/server/core/page-text";
import { safeFetch } from "./safe-fetch";

// Opens one source page to check a film's fact. The address was written by a model, so it goes through safeFetch in indirect
// mode (public addresses only). Https and HTML only, at most 3 MB; anything else is "could not be read".

const MAX_BYTES = 3_000_000;
export type ReadPage = (url: string) => Promise<{ title: string; text: string } | null>;

export async function readPage(url: string, fetcher: typeof safeFetch = safeFetch): Promise<{ title: string; text: string } | null> {
  if (!url.startsWith("https://")) return null;
  try {
    const res = await fetcher(url, { headers: { accept: "text/html" } }, { mode: "indirect", timeoutMs: 12_000 });
    const type = res.headers.get("content-type") ?? "";
    if (res.status !== 200 || !/^text\/html\b/i.test(type) || !res.body) {
      await res.body?.cancel();
      return null;
    }
    const reader = res.body.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return htmlToText(new TextDecoder(/charset="?([\w-]+)/i.exec(type)?.[1] ?? "utf-8").decode(Buffer.concat(chunks)));
  } catch {
    return null;
  }
}
