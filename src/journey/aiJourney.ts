// The steps after the design (money, papers, builder, construction, handover), run by Aria's `journey` tool.
// Pure: takes the journey, returns the new journey and what to tell the customer.
import { stagePay, askQuotes, makeOffer, acceptQuote, tickQuotes, contractorReply, isTeam, DOCS, HANDOVER, MILESTONES, STAGES, TRACKS, autoClear, canComplete, costOfJourney, counter, docStatus, freshJourney, houseOf, loanPlan, nextStage, progress, rankContractors } from './journey.ts'
import type { Contractor, Journey } from './journey.ts'

export const AI_STAGES = TRACKS.ai.stages
const lakh = (n: number) => `₹${(n / 100000).toFixed(1)} lakh`

export function startAi(j: Journey | undefined): Journey {
  const base = { ...freshJourney(), ...(j ?? {}) }
  return base.track === 'ai' ? base : { ...base, track: 'ai', stage: 'approvals', done: [] }
}

// What Aria needs to know about the current step
export function journeyBrief(j: Journey, contractors: Contractor[]): Record<string, unknown> {
  const cost = costOfJourney(j)?.total ?? 0, sqft = houseOf(j).plan?.builtUpSqft ?? 1000
  const out: Record<string, unknown> = { step: STAGES[j.stage].name, steps_done: j.done.map(s => STAGES[s].short), house_cost: lakh(cost) }
  if (j.stage === 'finance') { const b = loanPlan(j.finance, cost)[0]; Object.assign(out, { savings: j.finance.savings, monthly_income: j.finance.income, current_emis: j.finance.expenses, years: j.finance.years, best_loan: `${b.bank} ${b.rate}% loan ${lakh(b.loan)} EMI ₹${b.emi}/month`, verdict: b.note }) }
  if (j.stage === 'approvals') Object.assign(out, { documents: DOCS.map(d => `${d.id}: ${d.name} (${docStatus(j.docs, d)})`), architect_fee: j.approvalDeal.agreed ? `agreed ₹${j.approvalDeal.agreed}` : `quote ₹${j.approvalDeal.quote || Math.round(sqft * 40)}, our offer ₹${counter(j.approvalDeal.quote || Math.round(sqft * 40), j.approvalDeal.target || Math.round(sqft * 36), j.approvalDeal.round)}` })
  if (j.stage === 'contractor') {
    const L = (x: number) => lakh(x)
    out.quotes = Object.entries(j.quotes ?? {}).map(([id, q]) => { const c = contractors.find(x => x.id === id); return `${id} ${c?.name ?? ''}: ${q.status === 'asked' ? 'asked, waiting for their quote' : q.status === 'quoted' ? `quoted ${L(q.amount)}${q.months ? `, ${q.months} months` : ''}` : q.status === 'offer' ? `you offered ${L(q.log.filter(x => x.by === 'you').at(-1)!.amount)}, waiting for their reply` : q.status === 'counter' ? `they countered ${L(q.amount)} (your offer was ${L(q.log.filter(x => x.by === 'you' && x.amount).at(-1)?.amount ?? 0)})` : q.status === 'agreed' ? `AGREED at ${L(q.amount)}: hired` : 'declined'}` })
    if (!out.quotes || !(out.quotes as string[]).length) out.quotes = 'NONE YET. When the customer asks prices or quotes, call journey request_quotes first; the real quotes come back in this list.'
    out.hired = j.contractor && j.contractorDeal.agreed ? `${contractors.find(c => c.id === j.contractor)?.name} at ${L(j.contractorDeal.agreed)}. Next: go to "build" (construction)` : 'nobody yet'
  }
  if (j.stage === 'contractor') Object.assign(out, { contractors: rankContractors(contractors, sqft).slice(0, 8).map(c => `${c.id}: ${c.name}, ${isTeam(c) ? `team of ${c.team ?? "10+"}` : "individual"}, ${c.place}, ★${c.rating} (${c.reviews?.length ?? 0} reviews${c.reviews?.[0] ? `, e.g. "${c.reviews[0].text}"` : ''}), ${c.licensed ? 'licensed' : 'not licensed'}, listed rate about ${lakh(c.quote)} (not a quote), ${c.months} months`), messages: Object.fromEntries(Object.entries(j.messages ?? {}).map(([k, v]) => [k, v.slice(-4).map(m => `${m.from}: ${m.text}`)])), chosen: j.contractor, deal: j.contractorDeal.agreed ? `agreed ₹${j.contractorDeal.agreed}` : j.contractor ? `quote ₹${j.contractorDeal.quote}, our offer ₹${counter(j.contractorDeal.quote, j.contractorDeal.target, j.contractorDeal.round)}` : 'none yet' })
  if (j.stage === 'build') {
    const p = progress(j.build), agreed = j.contractorDeal.agreed ?? cost
    const updates = MILESTONES.flatMap(m => (j.build[m.id]?.notes ?? []).map(n => ({ m: m.name, n }))).sort((a, b) => b.n.at - a.n.at).slice(0, 5)
    Object.assign(out, { progress: `${p.pct}%`, next_stage: p.next ? `${p.next.name}: checks ${p.next.checks.join('; ')}` : 'structure complete',
      IMPORTANT_waiting_for_your_check: MILESTONES.filter(m => j.build[m.id]?.ready && !j.build[m.id]?.approved).map(m => `${m.name}: contractor says it is finished; ask the customer to check (${m.checks.join('; ')}), then approve with their feedback and rating`),
      approved_waiting_payment: MILESTONES.filter(m => j.build[m.id]?.approved && !j.build[m.id]?.done).map(m => `${m.name}: pay ${lakh(stagePay(agreed, m.id))} (₹${stagePay(agreed, m.id).toLocaleString('en-IN')})`),
      paid: MILESTONES.filter(m => j.build[m.id]?.done).map(m => `${m.name}: ₹${stagePay(agreed, m.id).toLocaleString('en-IN')}`),
      paid_total: `${lakh(MILESTONES.filter(m => j.build[m.id]?.done).reduce((t, m) => t + stagePay(agreed, m.id), 0))} of ${lakh(agreed)}`,
      latest_updates: updates.map(u => `${new Date(u.n.at).toLocaleDateString('en-IN')} ${u.m} (${u.n.by === 'you' ? 'you' : 'contractor'}): ${u.n.text}${u.n.photos?.length ? ` [${u.n.photos.length} photos]` : ''}`) })
  }
  if (j.stage === 'inspect') Object.assign(out, { handover: HANDOVER.map(h => `${h.name}${j.handover.includes(h.id) ? ' (done)' : ''}`) })
  return out
}

type Act = { j: Journey; result: unknown; error?: boolean }
export function journeyAct(j0: Journey, action: string, value: string, contractors: Contractor[]): Act {
  let j = j0
  const n = Number(String(value).replace(/[^\d.]/g, '')) || 0
  const sqft = houseOf(j).plan?.builtUpSqft ?? 1000
  const err = (r: string): Act => ({ j: j0, result: r, error: true })
  switch (action) {
    case 'status': return { j, result: journeyBrief(j, contractors) }
    case 'go': {
      const s = AI_STAGES.find(x => x === value || STAGES[x].short.toLowerCase() === value.toLowerCase())
      if (!s) return err(`Steps: ${AI_STAGES.join(', ')}`)
      j = { ...j, stage: s }; break
    }
    case 'savings': j = { ...j, finance: { ...j.finance, savings: n } }; break
    case 'income': j = { ...j, finance: { ...j.finance, income: n } }; break
    case 'emis': j = { ...j, finance: { ...j.finance, expenses: n } }; break
    case 'loan_years': if (![10, 15, 20, 25, 30].includes(n)) return err('Loan years: 10, 15, 20, 25 or 30'); j = { ...j, finance: { ...j.finance, years: n } }; break
    case 'auto_fill_documents': j = { ...j, docs: autoClear(j.docs) }; break
    case 'document_done': {
      const d = DOCS.find(x => x.id === value) ?? DOCS.find(x => x.name.toLowerCase().includes(value.toLowerCase())); if (!d) return err(`Documents: ${DOCS.map(x => x.id).join(', ')}`)
      if (docStatus(j.docs, d) === 'blocked') return err(`${d.name} needs ${d.needs.join(', ')} first`)
      j = { ...j, docs: autoClear({ ...j.docs, [d.id]: 'done' }) }; break
    }
    case 'request_quotes': {
      // value: "" = all listed contractors, or ids/names separated by commas
      const all = rankContractors(contractors, sqft), want = value.trim() ? value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean) : []
      const ids = (want.length ? all.filter(c => want.some(w => c.id === w || c.name.toLowerCase().includes(w))) : all).map(c => c.id)
      if (!ids.length) return err('No such contractor. Call status for the list.')
      j = askQuotes(j, ids); break
    }
    case 'make_offer': {
      // value: "<contractor id or name>: <rupees>"
      const [who, amt] = value.split(':'), c = rankContractors(contractors, sqft).find(x => x.id === who.trim() || x.name.toLowerCase().includes(who.trim().toLowerCase()))
      const rupees = Number(String(amt ?? '').replace(/[^\d.]/g, '')) * (/l(akh)?/i.test(amt ?? '') ? 100000 : 1)
      if (!c) return err('value must be "contractor id: amount"')
      const r = makeOffer(j, c.id, rupees); if (typeof r === 'string') return err(r); j = r; break
    }
    case 'accept_quote': {
      const c = rankContractors(contractors, sqft).find(x => x.id === value.trim() || x.name.toLowerCase().includes(value.trim().toLowerCase()))
      if (!c) return err('Which contractor?')
      const r = acceptQuote(j, c.id); if (typeof r === 'string') return err(r); j = r; break
    }
    case 'choose_contractor': {
      const all = rankContractors(contractors, sqft), c = all.find(x => x.id === value) ?? all.find(x => x.name.toLowerCase().includes(value.toLowerCase())); if (!c) return err('Unknown contractor. Call status for the list.')
      j = { ...j, contractor: c.id, contractorDeal: { quote: c.quote, target: Math.round(c.quote * 0.92), round: 0, agreed: null } }; break
    }
    case 'message_contractor': {
      // value: "<contractor id or name>: <message>"
      const [who, ...rest] = value.split(':'), msg = rest.join(':').trim()
      const all = rankContractors(contractors, sqft), c = all.find(x => x.id === who.trim()) ?? all.find(x => x.name.toLowerCase().includes(who.trim().toLowerCase()))
      if (!c || !msg) return err('value must be "contractor id: message"')
      const now = Date.now(), list = [...(j.messages?.[c.id] ?? []), { from: 'you' as const, text: msg.slice(0, 500), at: now }, { from: 'them' as const, text: contractorReply(c, msg, sqft), at: now + 1 }]
      j = { ...j, messages: { ...j.messages, [c.id]: list } }
      return { j, result: { sent_to: c.name, their_reply: list[list.length - 1].text } }
    }
    case 'offer_accepted': case 'raise_offer': case 'accept_their_quote': {
      const key = j.stage === 'approvals' ? 'approvalDeal' : 'contractorDeal'
      const d = j[key], quote = d.quote || Math.round(sqft * 40), target = d.target || Math.round(quote * 0.9)
      if (key === 'contractorDeal' && !j.contractor) return err('Choose a contractor first')
      const offer = counter(quote, target, d.round)
      const nd = action === 'offer_accepted' ? { ...d, quote, target, agreed: offer } : action === 'accept_their_quote' ? { ...d, quote, target, agreed: quote } : d.round >= 2 ? null : { ...d, quote, target, round: d.round + 1 }
      if (!nd) return err('No more rounds left: accept their quote or try another')
      j = { ...j, [key]: nd }; break
    }
    case 'build_stage_done': {
      // owner approves the stage the contractor marked finished. value = feedback; a leading 1-5 = star rating
      const m = MILESTONES.find(x => j.build[x.id]?.ready && !j.build[x.id]?.approved && !j.build[x.id]?.done)
      if (!m) return err('No stage is waiting for your check. The contractor marks a stage finished in their portal first.')
      const e = j.build[m.id]!, r = /^\s*([1-5])/.exec(value), rating = r ? +r[1] : 5, fb = value.replace(/^\s*[1-5]\s*(stars?|★)?[\s:,-]*/i, '').slice(0, 300)
      const log = { ...j.build, [m.id]: { ...e, checked: [...m.checks], approved: true, rating, feedback: fb, notes: [...e.notes, { at: Date.now(), by: 'you' as const, text: `Approved ${m.name} (${rating}★)${fb ? `: ${fb}` : ''}` }] } }
      const why = canComplete(log, m.id); if (why) return err(why)
      j = { ...j, build: log }; break
    }
    case 'release_payment': {
      const m = MILESTONES.find(x => j.build[x.id]?.approved && !j.build[x.id]?.done)
      if (!m) return err('Nothing approved and waiting for payment. Approve the stage first.')
      j = { ...j, build: { ...j.build, [m.id]: { ...j.build[m.id]!, done: true, paidAt: Date.now() } } }; break
    }
    case 'site_note': {
      const m = progress(j.build).next ?? MILESTONES[MILESTONES.length - 1], e = j.build[m.id] ?? { done: false, checked: [], notes: [] }
      j = { ...j, build: { ...j.build, [m.id]: { ...e, notes: [...e.notes, { at: Date.now(), by: 'you' as const, text: value.slice(0, 200) }] } } }; break
    }
    case 'handover_done': {
      if (progress(j.build).done < MILESTONES.length) return err('Finish construction first')
      const h = HANDOVER.find(x => !j.handover.includes(x.id)); if (!h) return err('Handover is complete')
      j = { ...j, handover: [...j.handover, h.id] }; break
    }
    case 'next_step': {
      const why = gateAi(j); if (why) return err(why)
      const nx = nextStage(j); j = { ...j, done: j.done.includes(j.stage) ? j.done : [...j.done, j.stage], ...(nx ? { stage: nx } : {}) }; break
    }
    default: return err('Unknown action')
  }
  j = tickQuotes(j, rankContractors(contractors, sqft), Infinity)
  return { j, result: journeyBrief(j, contractors) }
}

export function gateAi(j: Journey): string | null {
  switch (j.stage) {
    case 'approvals': return j.docs.permit === 'done' ? null : 'Building permit not received yet'
    case 'contractor': return j.contractor && j.contractorDeal.agreed ? null : 'Get quotes and agree a price with a contractor first'
    case 'build': return progress(j.build).done === MILESTONES.length ? null : 'Construction stages left'
    case 'inspect': return HANDOVER.every(h => j.handover.includes(h.id)) ? null : 'Handover steps left'
    default: return null
  }
}
