import { waitUntil } from "cloudflare:workers";
import type { WorkerEnv } from "./env";

/**
 * A value from KV that an isolate reads once. When it gets old, it stays in use until the new one has arrived, so
 * only the first query waits for KV, and an outage of KV does not stop a running isolate.
 */
export class Cached<T> {
  private value: Promise<T> | undefined;
  private readAt = 0;

  constructor(
    private readonly read: (env: WorkerEnv) => Promise<T>,
    private readonly maxAge: number,
  ) {}

  get(env: WorkerEnv): Promise<T> {
    if (!this.value) {
      const first = this.read(env);
      this.set(first);
      first.catch(() => {
        if (this.value === first) this.clear();
      });
      // Other queries wait for the same read, even if the client of this one goes away.
      waitUntil(first);
      return first;
    }
    if (Date.now() - this.readAt > this.maxAge) {
      const startedAt = (this.readAt = Date.now());
      waitUntil(
        this.read(env).then(
          // Not if somebody has set a newer value meanwhile.
          (value) => this.readAt === startedAt && this.set(value),
          (error: unknown) => console.error("KV", error),
        ),
      );
    }
    return this.value;
  }

  set(value: T | Promise<T>): void {
    this.value = Promise.resolve(value);
    this.readAt = Date.now();
  }

  clear(): void {
    this.value = undefined;
  }
}
