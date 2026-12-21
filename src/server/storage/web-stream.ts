import type { Readable } from "node:stream";

/**
 * A web ReadableStream over a Node stream, for Response bodies.
 *
 * Readable.toWeb pushes chunks from a 'data' listener. When the client goes away, the web side closes while a chunk is
 * still on its way, and enqueue() throws "Controller is already closed" as an uncaught exception. Here each chunk is
 * pulled on demand, so nothing can arrive after the stream is closed; a late one is dropped.
 */
export function webStreamFrom(src: Readable): ReadableStream<Uint8Array> {
  const chunks = src[Symbol.asyncIterator]() as AsyncIterator<Uint8Array>;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await chunks.next();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (err) {
        try {
          controller.error(err);
        } catch {
          /* the reader already left */
        }
      }
    },
    cancel() {
      src.destroy();
    },
  });
}
