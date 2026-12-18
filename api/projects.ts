// Every customer's home project. GET: their homes (204 when nothing changed since ?rev=).
// PUT ?id=: save one. DELETE ?id=: remove one. /api/projects/<id> is sent here as ?id=<id> (vercel.json, server.ts).
// Each browser has a private owner key (x-owner): it sees and changes only its own homes.
// Showroom staff with the admin PIN (x-admin-pin) see and change every home.
import { createHash } from 'node:crypto'
import { HttpError, errorResponse, json, readJson } from './_lib/http.ts'
import { deleteProject, getProject, listProjects, projectsRev, putProject, storeConfigured } from './_lib/store.ts'
import { limit } from './_lib/limit.ts'
import { requireAdmin } from './_lib/admin.ts'

const MAX_BYTES = 4_000_000 // Vercel refuses requests over 4.5 MB
type Stored = { id: string; _owner?: string }

async function who(req: Request) {
  if (!storeConfigured()) throw new HttpError(503, 'Storage is not set up yet')
  const key = req.headers.get('x-owner') ?? ''
  if (!/^[a-f0-9]{32}$/.test(key)) throw new HttpError(400, 'Please reload the page')
  const admin = req.headers.has('x-admin-pin') ? (await requireAdmin(req), true) : false
  return { owner: createHash('sha256').update(key).digest('hex').slice(0, 32), admin } // only a fingerprint of the key is kept
}
// Homes saved before owners existed (own-machine data) belong to everyone on that machine
const mayUse = (p: Stored | null, w: { owner: string; admin: boolean }) => !p || !p._owner || p._owner === w.owner || w.admin
const withoutOwner = ({ _owner, ...p }: Stored) => p

function idOf(req: Request) {
  const id = new URL(req.url).searchParams.get('id') ?? ''
  if (!/^[a-z0-9]{4,40}$/.test(id)) throw new HttpError(400, 'This home has no valid name, please reload the page')
  return id
}
async function mine(req: Request) {
  const w = await who(req), id = idOf(req)
  await limit(req, 'project-save', 600, 600, 'Too many saves, please wait a minute.')
  const before = (await getProject(id)) as Stored | null
  if (!mayUse(before, w)) throw new HttpError(403, 'This home belongs to someone else')
  return { w, id, before }
}

export async function GET(req: Request) {
  try {
    const w = await who(req)
    const r = await projectsRev(), since = Number(new URL(req.url).searchParams.get('rev') ?? -1)
    if (since === r) return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
    const list = ((await listProjects()) as Stored[]).filter(p => mayUse(p, w)).map(withoutOwner)
    return json({ rev: r, list })
  } catch (e) { return errorResponse(e) }
}

export async function PUT(req: Request) {
  try {
    const { w, id, before } = await mine(req)
    const p = (await readJson(req, MAX_BYTES)) as Stored | null
    if (!p || typeof p !== 'object' || p.id !== id) throw new HttpError(400, 'This save is for a different home, please reload the page')
    // staff edits keep the customer as owner
    return json({ rev: await putProject({ ...p, _owner: before ? before._owner : w.owner } as Stored) })
  } catch (e) { return errorResponse(e) }
}

export async function DELETE(req: Request) {
  try {
    const { id } = await mine(req)
    return json({ rev: await deleteProject(id) })
  } catch (e) { return errorResponse(e) }
}
