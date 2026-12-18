// Every customer's home project. GET: the whole list (204 when nothing changed since ?rev=).
// PUT ?id=: save one. DELETE ?id=: remove one. /api/projects/<id> is sent here as ?id=<id> (vercel.json, server.ts).
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'
import { deleteProject, listProjects, projectsRev, putProject, storeConfigured } from './_lib/store.ts'
import { limit } from './_lib/limit.ts'

const MAX_BYTES = 4_000_000 // Vercel refuses requests over 4.5 MB

function idOf(req: Request) {
  if (!storeConfigured()) throw new HttpError(503, 'Storage is not set up yet')
  const id = new URL(req.url).searchParams.get('id') ?? ''
  if (!/^[a-z0-9]{4,40}$/.test(id)) throw new HttpError(400, 'This home has no valid name, please reload the page')
  return id
}

export async function GET(req: Request) {
  try {
    if (!storeConfigured()) throw new HttpError(503, 'Storage is not set up yet')
    const r = await projectsRev(), since = Number(new URL(req.url).searchParams.get('rev') ?? -1)
    if (since === r) return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
    return json({ rev: r, list: await listProjects() })
  } catch (e) { return errorResponse(e) }
}

export async function PUT(req: Request) {
  try {
    const id = idOf(req)
    await limit(req, 'project-save', 600, 600, 'Too many saves, please wait a minute.')
    const p = (await readJson(req, MAX_BYTES)) as { id?: unknown; updatedAt?: number } | null
    if (!p || typeof p !== 'object' || p.id !== id) throw new HttpError(400, 'This save is for a different home, please reload the page')
    return json({ rev: await putProject(p as { id: string }) })
  } catch (e) { return errorResponse(e) }
}

export async function DELETE(req: Request) {
  try {
    const id = idOf(req)
    await limit(req, 'project-save', 600, 600, 'Too many saves, please wait a minute.')
    return json({ rev: await deleteProject(id) })
  } catch (e) { return errorResponse(e) }
}
