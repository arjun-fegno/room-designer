// Aria's tools for the whole-home planner. Same idea as the bathroom tools: the server sends these schemas
// to the model, the browser runs them on the planner, and every price comes from the budget engine.
import type Anthropic from '@anthropic-ai/sdk'

const HOUSE_CATS = ['floorTile', 'wallTile', 'toilet', 'basin', 'faucet', 'shower', 'kitchenFaucet']

export const HOUSE_TOOLS: Anthropic.Tool[] = [
  {
    name: 'set_plot',
    description:
      "Set or change the customer's plot and wishes. Pass null for anything not mentioned. Returns which floor plans (2, 3, 4 BHK) fit the plot and why others don't. " +
      'Call it as soon as you know any of these; you need width, depth and bedrooms before choose_plan.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['width_ft', 'depth_ft', 'floors', 'bedrooms', 'facing', 'budget', 'style'],
      properties: {
        width_ft: { type: ['number', 'null'], description: 'Plot width along the road, in feet' },
        depth_ft: { type: ['number', 'null'], description: 'Plot depth, in feet' },
        floors: { type: ['integer', 'null'], enum: [1, 2, null], description: '1 = single floor, 2 = ground + first floor (G+1)' },
        bedrooms: { type: ['integer', 'null'], enum: [2, 3, 4, null] },
        facing: { type: ['string', 'null'], enum: ['North', 'East', 'South', 'West', null] },
        budget: { type: ['integer', 'null'], description: 'Budget for tiles, sanitaryware and taps for the whole home, in rupees' },
        style: { type: ['string', 'null'], enum: ['modern', 'warm', 'luxe', null] },
      },
    },
  },
  {
    name: 'choose_plan',
    description: 'Draw the floor plan for this many bedrooms on the current plot, design every room within budget (best value) and show the 3D home. Returns the rooms and the total.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['bedrooms'], properties: { bedrooms: { type: 'integer', enum: [2, 3, 4] } } },
  },
  {
    name: 'design_home',
    description: 'Re-design every room of the chosen plan within the budget. budget = lowest cost, value = balanced, premium = best look within budget. Returns the products per area and the total.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['prefer'], properties: { prefer: { type: 'string', enum: ['budget', 'value', 'premium'] } } },
  },
  {
    name: 'change_product',
    description:
      "Put a catalogue product into part of the home. area: living = living areas and bedrooms (floor tiles only), kitchen (floorTile, wallTile, kitchenFaucet), bath = all bathrooms (floorTile, wallTile, toilet, basin, faucet, shower). Returns the new total.",
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['area', 'category', 'product_id'],
      properties: { area: { type: 'string', enum: ['living', 'kitchen', 'bath'] }, category: { type: 'string', enum: HOUSE_CATS }, product_id: { type: 'string' } },
    },
  },
  {
    name: 'show',
    description: 'Show the home: outside = the finished house from the street, walkthrough = walk through every room at eye level, inside = 3D view from above, plan = the floor plan drawing.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['view'], properties: { view: { type: 'string', enum: ['outside', 'walkthrough', 'inside', 'plan'] } } },
  },
  {
    name: 'request_contact',
    description: 'Open the whole-home quote and the form to send it to the customer\'s WhatsApp (and book a showroom visit). Use it when they are happy or ask for a quote, price list, call, visit or WhatsApp. Never ask for a phone number in chat.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['summary', 'wants_showroom_visit'],
      properties: { summary: { type: 'string', description: 'One or two sentences for the showroom team' }, wants_showroom_visit: { type: 'boolean' } },
    },
  },
]
