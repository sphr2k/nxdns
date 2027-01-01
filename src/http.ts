/** An error whose text the user of the dashboard may see. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const json = (data: unknown, status = 200): Response =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });

export const text = (body: string, status: number): Response =>
  new Response(body, { status, headers: { "cache-control": "no-store" } });
