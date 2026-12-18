// Aria's tools. Defined once here: the server sends the schemas to Claude, the browser executes them
// (they change the live design on screen), so prices and totals always come from the budget engine.
import type Anthropic from '@anthropic-ai/sdk'

const CATS = ['floorTile', 'wallTile', 'toilet', 'basin', 'faucet', 'shower', 'bathtub', 'vanity', 'accessories']

export const ARIA_TOOLS: Anthropic.Tool[] = [
  {
    name: 'redesign_room',
    description:
      'One step for a complete design: sets room, budget and style (null = keep), runs the budget planner and applies the best plan of the preferred kind that fits. ' +
      'Use this whenever the customer describes their bathroom or wants a fresh or overall different design. Returns the applied design with engine totals.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['room', 'budget', 'style', 'prefer'],
      properties: {
        room: { type: ['string', 'null'], enum: ['compact', 'family', 'ensuite', null] },
        budget: { type: ['integer', 'null'], description: 'Total product budget in rupees' },
        style: { type: ['string', 'null'], enum: ['modern', 'warm', 'luxe', null] },
        prefer: { type: 'string', enum: ['budget', 'value', 'premium'], description: 'budget = cheapest, value = balanced (default), premium = best look within budget' },
      },
    },
  },
  {
    name: 'update_design',
    description:
      'Change the customer\'s design. Use it whenever the customer states or changes room size, budget, style, or wants specific products added, swapped or removed. ' +
      'Pass null for anything that should stay as it is. Returns the new design with engine-computed totals and whether it fits the budget.',
    strict: true,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['room', 'budget', 'style', 'select', 'remove'],
      properties: {
        room: { type: ['string', 'null'], enum: ['compact', 'family', 'ensuite', null], description: 'compact = small 40 sq.ft, family = 71 sq.ft with tub, ensuite = large 99 sq.ft' },
        budget: { type: ['integer', 'null'], description: 'Total product budget in rupees, e.g. 200000 for 2 lakh' },
        style: { type: ['string', 'null'], enum: ['modern', 'warm', 'luxe', null] },
        select: {
          type: 'array',
          description: 'Products to put in the design (replaces whatever is in that category)',
          items: {
            type: 'object', additionalProperties: false, required: ['category', 'product_id'],
            properties: { category: { type: 'string', enum: CATS }, product_id: { type: 'string' } },
          },
        },
        remove: { type: 'array', items: { type: 'string', enum: CATS }, description: 'Categories to clear (existing fixture is kept)' },
      },
    },
  },
  {
    name: 'make_plans',
    description: 'Run the budget planner for the current room, budget, style and the customer\'s picks. Returns three complete plans (budget, value, premium) with totals. Use before recommending a full design.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
  {
    name: 'apply_plan',
    description: 'Apply one of the plans from make_plans to the room so the customer sees it in 3D.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['plan'],
      properties: { plan: { type: 'string', enum: ['budget', 'value', 'premium'] } },
    },
  },
  {
    name: 'request_contact',
    description:
      'Show the customer a short form to send this design to their WhatsApp and optionally book a showroom visit. Use it when the customer is happy with a design or asks for a quote, call, visit or WhatsApp. ' +
      'Never ask for a phone number in chat; the form collects it with consent.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['summary', 'wants_showroom_visit'],
      properties: {
        summary: { type: 'string', description: 'One or two sentences for the showroom team: what the customer wants, constraints, who it is for' },
        wants_showroom_visit: { type: 'boolean' },
      },
    },
  },
  {
    name: 'open_ar',
    description: 'Show the QR code that lets the customer see the chosen products in their own bathroom through their phone camera (augmented reality).',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, properties: {}, required: [] },
  },
]

export type AriaToolName = 'redesign_room' | 'update_design' | 'make_plans' | 'apply_plan' | 'request_contact' | 'open_ar'
