// Leads and the admin catalogue, kept in the local SQLite database (api/_lib/db.ts).
import { addLeadRow, getDocRow, listLeadRows, setDocRow } from './db.ts'

export const storeConfigured = () => true
export async function addLead(lead: object) { addLeadRow(lead) }
export async function listLeads(limit = 300): Promise<unknown[]> { return listLeadRows(limit) }
export async function getDoc<T>(name: string): Promise<T | null> { return (getDocRow(name) as T) ?? null }
export async function setDoc(name: string, value: unknown) { setDocRow(name, value) }
