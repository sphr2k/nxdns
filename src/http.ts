export const json = (data: unknown, status = 200): Response =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });

export const text = (body: string, status: number): Response =>
  new Response(body, { status, headers: { "cache-control": "no-store" } });
