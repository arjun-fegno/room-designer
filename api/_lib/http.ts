// Small helpers shared by the API functions (files under api/_lib are not routes on Vercel).
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

// Reads a JSON body with a hard size cap (trust boundary: never parse unbounded input).
export async function readJson(req: Request, maxBytes: number): Promise<unknown> {
  const text = await req.text()
  if (text.length > maxBytes) throw new HttpError(413, 'Request too large')
  try { return JSON.parse(text) } catch { throw new HttpError(400, 'Invalid JSON') }
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export const errorResponse = (e: unknown) =>
  e instanceof HttpError ? json({ error: e.message }, e.status) : (console.error(e), json({ error: 'Server error' }, 500))
