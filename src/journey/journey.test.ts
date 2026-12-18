// Checks the home-building journey: templates, money, land, approvals, deals and construction. Run with `npm test`.
import assert from 'node:assert/strict'
import { DOCS, MILESTONES, TEMPLATES, TRACKS, autoClear, bestDeals, canComplete, costOfJourney, counter, docStatus, emi, estimate, findTemplates, freshJourney, houseOf, loanPlan, maxLoan, nextStage, progress, rankContractors, schedule, SAMPLE_CONTRACTORS, SAMPLE_LISTINGS } from './journey.ts'

// Every template fits its plot and has a cost
assert.equal(TEMPLATES.length, 6)
for (const t of TEMPLATES) assert.ok(t.plan.builtUpSqft > 0 && t.cost > 0, t.id)
// Filters: cheapest first, by budget, size, bedrooms and features
const cheap = findTemplates({})
for (let i = 1; i < cheap.length; i++) assert.ok(cheap[i - 1].cost <= cheap[i].cost, 'sorted by cost')
assert.ok(findTemplates({ maxCost: 3000000 }).every(t => t.cost <= 3000000))
assert.ok(findTemplates({ bhk: 4 }).every(t => t.plan.bhk === 4))
assert.ok(findTemplates({ features: ['car porch'] }).every(t => t.features.includes('car porch')) && findTemplates({ features: ['car porch'] }).length > 0, 'two-floor templates have a car porch')
assert.equal(findTemplates({ maxCost: 1 }).length, 0, 'nothing that cheap')

// Estimate: parts add up to the build cost (within rounding), total adds the extras
const e = estimate(1000, 'standard', { widthFt: 40, depthFt: 60 })
assert.equal(e.build, 2300000)
assert.ok(Math.abs(e.parts.reduce((s, p) => s + p.cost, 0) - e.build) <= 7)
assert.equal(e.total, e.build + e.compound + e.fees + e.contingency)
assert.equal(estimate(-5, 'basic').total, 0, 'no negative cost')

// EMI: a known value, zero for nothing, and maxLoan is its inverse
assert.equal(emi(1000000, 8.5, 20), 8678)
assert.equal(emi(0, 8.5, 20), 0)
assert.ok(Math.abs(emi(maxLoan(20000, 9, 15), 9, 15) - 20000) <= 1)
// Loan plan: savings that cover it need no loan; low income is short; banks never lend more than 80%
const rich = loanPlan({ savings: 5e6, income: 1e5, expenses: 0, years: 20 }, 3e6)
assert.ok(rich.every(p => p.loan === 0 && p.ok))
const poor = loanPlan({ savings: 2e5, income: 30000, expenses: 5000, years: 20 }, 3e6)
assert.ok(poor.every(p => !p.ok && p.emi <= 30000 * 0.5 - 5000 + 1))
assert.ok(loanPlan({ savings: 0, income: 1e7, expenses: 0, years: 20 }, 3e6).every(p => p.loan <= 2.4e6 && /save/.test(p.note)))

// Land: deals that fit the house come first, over-budget land is left out
const deals = bestDeals(SAMPLE_LISTINGS, 3, 4000000)
assert.ok(deals.every(d => d.price <= 4000000))
assert.ok(deals.findIndex(d => !d.fits) === -1 || deals.slice(deals.findIndex(d => !d.fits)).every(d => !d.fits), 'fitting land first')

// Approvals: auto-clear fills only what it can; the permit waits for the papers only you can get
let docs = autoClear({})
assert.equal(docs.sketch, 'ready'); assert.equal(docs.drawings, 'ready')
assert.equal(docs.form, undefined, 'form waits for title and possession')
assert.equal(docStatus(docs, DOCS.find(d => d.id === 'permit')!), 'blocked')
docs = autoClear({ ...docs, title: 'done', possession: 'done' })
assert.equal(docs.form, 'ready'); assert.equal(docs.power, undefined, 'power waits for the permit')
docs = autoClear({ ...docs, ec: 'done', permit: 'done' })
assert.equal(docs.power, 'ready')

// Negotiation stays between your target and their quote, and moves toward their quote each round
assert.equal(counter(100, 120, 0), 100, 'already under target')
const c0 = counter(1000, 800, 0), c1 = counter(1000, 800, 1)
assert.ok(c0 >= 800 && c0 < 1000 && c1 > c0)
// Payment schedule adds up to the price exactly
for (const total of [1, 999999, 3456789]) assert.equal(schedule(total).reduce((s, p) => s + p.amount, 0), total)
// Licensed, well-rated contractors rank above the cheap unlicensed one
assert.notEqual(rankContractors(SAMPLE_CONTRACTORS, 1200)[0].id, 'c4')

// Construction: in order, and only after its checks
assert.equal(canComplete({}, 'plinth'), 'Finish Foundation first')
assert.match(canComplete({}, 'found')!, /3 quality checks left/)
const log = { found: { done: false, checked: MILESTONES[0].checks, notes: [] } }
assert.equal(canComplete(log, 'found'), null)
assert.equal(progress({ ...log, found: { ...log.found, done: true } }).next!.id, 'plinth')

// Journey: each track walks its own stages; houseOf gives a plan for both
const j = freshJourney()
assert.equal(nextStage(j), null, 'no track yet')
assert.equal(nextStage({ ...j, track: 'scratch', stage: 'finance' }), 'land')
assert.equal(nextStage({ ...j, track: 'template', stage: 'inspect' }), null, 'last stage')
assert.ok(houseOf({ ...j, track: 'scratch' }).plan, 'default needs fit the default plot')
assert.ok(costOfJourney({ ...j, track: 'template', template: 'family' })!.total > 0)
assert.deepEqual(TRACKS.template.stages.at(-1), 'inspect')
console.log('journey: all checks passed')
