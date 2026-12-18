// Aria's tools for the whole-home planner. Same idea as the bathroom tools: the server sends these schemas
// to the model, the browser runs them on the planner, and every price comes from the budget engine.
import type Anthropic from '@anthropic-ai/sdk'

const HOUSE_CATS = ['floorTile', 'wallTile', 'toilet', 'basin', 'faucet', 'shower', 'kitchenFaucet']

export const HOUSE_TOOLS: Anthropic.Tool[] = [
  {
    name: 'remember_name',
    description: 'Save the customer\'s first name once they tell it, so you can greet them by name next time.',
    input_schema: { type: 'object', properties: { name: { type: 'string', description: 'First name, as they said it' } }, required: ['name'] },
  },
  {
    name: 'set_plot',
    description:
      "Set or change the customer's plot and wishes. Pass null for anything not mentioned. Returns which floor plans (2, 3, 4 BHK) fit the plot and why others don't. " +
      'Call it whenever the customer gives or changes a detail. It only records; it never draws or designs anything.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['has_plot', 'width_ft', 'depth_ft', 'floors', 'bedrooms', 'facing', 'budget', 'style'],
      properties: {
        has_plot: { type: ['boolean', 'null'], description: 'Whether the customer already owns a plot of land' },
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
    name: 'find_plots',
    description: 'Search the plots for sale that the showroom lists, for a customer who has no land yet. Pass null for anything they did not say. Shows the matches as cards in the chat and returns them (id, place, size, price, whether their house fits). Then describe two or three and let the customer pick.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['place', 'max_price', 'min_cents'],
      properties: {
        change: { type: 'boolean', description: 'Only true when a plot is already chosen and the customer clearly asks for a different one.' },
        place: { type: ['string', 'null'], description: 'Town or district the customer wants, e.g. Kakkanad or Thrissur' },
        max_price: { type: ['integer', 'null'], description: 'Most the customer wants to pay for the land, in rupees' },
        min_cents: { type: ['number', 'null'], description: 'Smallest plot in cents' },
      },
    },
  },
  {
    name: 'note_family',
    description: 'Record who will live in the home and what each person needs, as the customer tells you: their own room or sharing, which floor (an elderly parent downstairs, children upstairs), and anything special. Call it whenever they add or change a person. It draws nothing.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['members', 'floors', 'extra_rooms'],
      properties: {
        members: { type: 'array', description: 'Everyone who will live there', items: { type: 'object', additionalProperties: false, required: ['who', 'room', 'floor', 'needs'], properties: {
          who: { type: 'string', description: 'e.g. Me and my wife, Father, Younger sister, Two kids' },
          room: { type: 'string', enum: ['own', 'shared', 'none'], description: 'own bedroom, shares a bedroom with someone listed, or no bedroom needed' },
          floor: { type: 'string', enum: ['ground', 'first', 'any'] },
          needs: { type: ['string', 'null'], description: 'Anything special: attached bathroom, near the pooja room, wheelchair, works from home' },
        } } },
        floors: { type: ['integer', 'null'], enum: [1, 2, null], description: 'Floors they want, if they said' },
        extra_rooms: { type: 'array', items: { type: 'string' }, description: 'Other rooms they want: pooja, study, guest room, store, car parking, work area, balcony' },
      },
    },
  },
  {
    name: 'propose_plans',
    description: 'Design up to three different floor plans for this family and plot and show them as cards in the chat. You are the architect: write each layout yourself, or start from a showroom template (template_id from <home_state>). Every option must fit the family (own rooms, who is on which floor, extra rooms). The app fits each layout to the plot and checks it; an option that fails comes back with the reason, so fix it and call again. Nothing is drawn as their plan until the customer picks one and confirms (choose_option).',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['options'],
      properties: {
        change: { type: 'boolean', description: 'True only when a plan is already chosen and the customer clearly asks for different plans' },
        options: { type: 'array', description: 'One to three options, each clearly different (for example single floor, two floors, or a different arrangement)', items: { type: 'object', additionalProperties: false, required: ['name', 'why', 'template_id', 'layout'], properties: {
          name: { type: 'string', description: 'Short name, e.g. Ground-floor room for Father' },
          why: { type: 'string', description: 'One sentence: why it suits this family' },
          template_id: { type: ['string', 'null'], description: 'Use a showroom template as it is (then layout is null)' },
          layout: { type: ['object', 'null'], additionalProperties: false, required: ['floors'], description: 'Your own layout. Ground floor first. Each floor is columns left to right across the house; each column lists rooms from the road (front) to the back. width and depth are shares (they are scaled to fill the house). Rules: a sit-out or living room first in a ground-floor column; a kitchen and a bathroom; every room next to the living, dining, a passage, the family living or the room it belongs to; on two floors a stairs room on both floors in the same column with the same total depth in front of it; bedrooms upstairs open to a passage or family living (upper).', properties: {
            floors: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['columns'], properties: {
              columns: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['width', 'rooms'], properties: {
                width: { type: 'number' },
                rooms: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['type', 'depth', 'name'], properties: {
                  type: { type: 'string', enum: ['sitout', 'living', 'dining', 'kitchen', 'bedroom', 'bath', 'work', 'pooja', 'parking', 'stairs', 'passage', 'balcony', 'terrace', 'upper', 'study', 'store'] }, depth: { type: 'number' }, name: { type: ['string', 'null'], description: "e.g. Father's room, Master bedroom" },
                } } },
              } } },
            } } },
          } },
        } } },
      },
    },
  },
  {
    name: 'choose_option',
    description: 'Make one of the proposed plans the customer\'s floor plan and draw it. Only after they picked it and said yes when you asked to confirm.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['option'], properties: { option: { type: 'integer', enum: [1, 2, 3] } } },
  },
  {
    name: 'edit_plan',
    description: 'Change the drawn plan. Added rooms get a real size and the house grows into free plot space; car parking and sit-out go at the front on the ground floor automatically (no other_room needed). Change the drawn floor plan the way the customer asks: make a room bigger or smaller or a set size in feet, add a room next to another, remove a room, swap two rooms, turn a room into another kind or rename it, or change the whole house size. One change per call, only after the customer asks for it. Room ids are in <home_state> (rooms:). Returns the new room list; say what changed in a few words.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['op', 'room', 'other_room', 'room_type', 'name', 'width_ft', 'depth_ft', 'bigger'],
      properties: {
        op: { type: 'string', enum: ['resize', 'add', 'remove', 'swap', 'change', 'house'], description: 'resize a room, add a new room next to room, remove room, swap room with other_room, change room into room_type or rename it, or resize the whole house' },
        room: { type: ['string', 'null'], description: 'Room id it applies to (for add: the room to put it next to)' },
        other_room: { type: ['string', 'null'], description: 'For swap: the other room id' },
        room_type: { type: ['string', 'null'], enum: ['sitout', 'living', 'dining', 'kitchen', 'bedroom', 'bath', 'work', 'pooja', 'parking', 'balcony', 'study', 'store', 'upper', 'terrace', null], description: 'For add or change: the kind of room' },
        name: { type: ['string', 'null'], description: 'Optional room name, e.g. Master bedroom, Guest room, Home office' },
        width_ft: { type: ['number', 'null'], description: 'New width (side to side) in feet' },
        depth_ft: { type: ['number', 'null'], description: 'New depth (front to back) in feet' },
        bigger: { type: ['boolean', 'null'], description: 'For resize without numbers: true = bigger, false = smaller' },
      },
    },
  },
  {
    name: 'find_furniture',
    description: 'Search the showroom furniture (sofas, beds, dining sets, wardrobes, TV units and so on) and show the matches beside the chat. Use it when the customer wants furniture for a room. Then describe two or three and let them pick.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['category', 'max_price', 'style'],
      properties: {
        category: { type: ['string', 'null'], description: 'Category or room, e.g. sofa, bed, dining, wardrobe, living, bedroom' },
        max_price: { type: ['integer', 'null'], description: 'Most they want to pay for one piece, in rupees' },
        style: { type: ['string', 'null'], enum: ['modern', 'warm', 'luxe', null] },
      },
    },
  },
  {
    name: 'set_paint',
    description: 'Paint the walls: room "outside" for the outside walls, "all" for every room inside, or one room id. Only after the customer chooses. Colour is a colour id from <home_state>, or any shade as a hex like "#8FB9A8" when they want a colour not in the list. wall: front (road side), back, left or right paints only that one wall of the room (one room only), empty for all its walls. finish: matte (default), satin (+10%) or gloss (+20%). Opens the Paint view.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['room', 'colour', 'wall', 'finish'], properties: { room: { type: 'string', description: 'Room id, "all" (inside) or "outside"' }, colour: { type: 'string', description: 'Colour id from <home_state>, or a hex like "#8FB9A8"; empty to keep the colour and only change the finish' }, wall: { type: 'string', enum: ['', 'front', 'back', 'left', 'right'], description: 'One wall of the room, or empty for all walls' }, finish: { type: 'string', enum: ['', 'matte', 'satin', 'gloss'], description: 'Empty to keep the finish' } } },
  },
  {
    name: 'next_stage',
    description: 'Move to the next step when the customer says so ("next", "go to tiles", "done with paint"): floor plan -> wall paint -> tiles -> fittings -> furniture -> 3D view. One step per call; what was chosen stays chosen. <home_state> says which step is open.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: [], properties: {} },
  },
  {
    name: 'set_furniture',
    description: 'Add a furniture piece the customer chose, in one room (room id) and in its own colour if they ask ("make only father\'s bed grey"); change how many, or remove with qty 0. It shows at once in the 3D top view. Only after they choose.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['furniture_id', 'qty', 'room', 'colour'], properties: { furniture_id: { type: 'string' }, qty: { type: 'integer', description: 'How many; 0 removes it' }, room: { type: 'string', description: 'Room id it goes in (e.g. the father\'s bedroom), or "" to spread it over suitable rooms' }, colour: { type: 'string', description: 'Colour for this piece only, as #RRGGBB (e.g. walnut #5a3d2b, grey #8a8a8a, navy #23395b), or "" for its own colour' } } },
  },
  {
    name: 'choose_plot',
    description: 'Use a listed plot the customer picked from find_plots as their plot (sets its size). Only after they choose it.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['plot_id'], properties: { plot_id: { type: 'string' } } },
  },
  {
    name: 'choose_plan',
    description: 'Fallback only: draw the standard plan for this many bedrooms. Prefer propose_plans and choose_option. Rooms are left empty for the customer to choose products. Call only after the customer picks the plan. Returns the rooms.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['bedrooms'], properties: { bedrooms: { type: 'integer', enum: [2, 3, 4] } } },
  },
  {
    name: 'design_home',
    description: 'Fill every room of the plan at once within the budget. Only when the customer asks for all rooms together (for example "make everything cheaper"). budget = lowest cost, value = balanced, premium = best look within budget. Returns the products per area and the total.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['prefer'], properties: { prefer: { type: 'string', enum: ['budget', 'value', 'premium'] } } },
  },
  {
    name: 'camera',
    description: 'Move the 3D view camera: focus on one room (room id), or the whole house (room ""), zoom in/out, and maximise the 3D view to full screen or back. Use when the customer says zoom, focus, show me the kitchen, full screen.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['room', 'zoom', 'fullscreen'], properties: { room: { type: 'string', description: 'Room id, or "" for the whole house, or "same" to keep' }, zoom: { type: 'string', enum: ['in', 'out', 'same', 'reset'] }, fullscreen: { type: 'string', enum: ['same', 'on', 'off'], description: 'Always "same", unless the customer asks in words for full screen (on) or to leave full screen (off)' } } },
  },
  {
    name: 'journey',
    description: 'Run the steps after the 3D design: money & EMI, estimate & approvals, contractor, construction, handover. Call action "status" first to see the current step and its numbers, then change things as the customer says. Each change shows on screen.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['action', 'value'], properties: {
      action: { type: 'string', enum: ['status', 'go', 'savings', 'income', 'emis', 'loan_years', 'auto_fill_documents', 'document_done', 'request_quotes', 'make_offer', 'accept_quote', 'choose_contractor', 'message_contractor', 'offer_accepted', 'raise_offer', 'accept_their_quote', 'build_stage_done', 'release_payment', 'site_note', 'handover_done', 'next_step'] },
      value: { type: 'string', description: 'Rupees for savings/income/emis, years for loan_years, step for go (finance, approvals, contractor, build, inspect), document id, contractor id, "<contractor id>: <message>" for message_contractor, or a site note/reply to the contractor. request_quotes = ask contractors for their price for this house (value "" = all, or ids/names comma-separated); make_offer = offer a lower price, value "id: amount" (e.g. "c5: 30 lakh"), the contractor accepts or counters; accept_quote = accept that contractor’s latest price and hire them (only when the customer says so), then offer to go to "build"; build_stage_done = the customer checked the stage the contractor finished and approves it (value = feedback for the contractor, may start with a 1-5 star rating); release_payment = then pay the contractor for that approved stage (only when the customer says to pay). "" if not needed.' } } },
  },
  {
    name: 'move_furniture',
    description: 'Move or turn a placed piece of furniture inside its room when the customer asks ("turn the bed to face the window", "move the sofa to the left", "put the bed in the back right corner", "TV to the centre"). It stays inside its room, off doorways and clear of other pieces; if the spot is not allowed the result says so: tell the customer and suggest another side. Works on the pieces the customer chose in the furniture step.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['room', 'piece', 'where', 'turn'], properties: {
      room: { type: 'string', description: 'Room id or name, or empty to search every room' },
      piece: { type: 'string', description: 'The piece, like "sofa", "bed", "tv" or its product name' },
      where: { type: 'string', description: 'left, right, front, back, centre, a corner like "back left", or "here" to only turn it' },
      turn: { type: 'string', enum: ['', 'left', 'right', 'around'], description: 'Turn it a quarter left or right, or around; empty keeps its turn' } } },
  },
  {
    name: 'room_photo',
    description: 'Take an HD photo of one room from a chosen spot, when the customer asks ("take a photo of the kitchen from the door", "a picture of the master bedroom from the corner"). Opens Walk inside, stands at that spot looking across the room and takes the photo; the photo joins the album on screen. Call it again for more angles. from: door (by its doorway), corner (far corner, widest view), front, back, left or right (that side of the room, looking across).',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['room', 'from'], properties: {
      room: { type: 'string', description: 'The room id, or its name' },
      from: { type: 'string', enum: ['door', 'corner', 'front', 'back', 'left', 'right'] } } },
  },
  {
    name: 'look_up',
    description: 'Find out about tiles and fittings and show them on screen. Call it whenever the customer asks what something is ("which tile is this?", "what tap is in the bathroom?"), asks to see options ("show me grey floor tiles"), or before change_product so you know real product ids. It scrolls the choices card to that item, highlights it and zooms the 3D view into the room. Returns what is chosen there now and matching catalogue products with ids and prices.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['area', 'category', 'room', 'query'], properties: {
      area: { type: 'string', enum: ['living', 'kitchen', 'bath'] }, category: { type: 'string', enum: HOUSE_CATS },
      room: { type: 'string', description: 'A room id, or empty for the whole area' },
      query: { type: 'string', description: 'Words to match, like "grey matt 600" or "wood"; empty lists the first options' } } },
  },
  {
    name: 'tile_style',
    description: 'How tiles and fittings are laid and finished, after the customer chooses. area: living, kitchen or bath; room: one room id or empty for the whole area. pattern: straight, diagonal (+10% tiles) or herringbone (+15%). grout: white, grey or black. wall_tiles: full (to the ceiling) or dado (up to 2.1 m), kitchen and bath only. tap: chrome, black or gold, kitchen and bath only. wall + wall_tile_id: tile one wall of one room with a wall tile (any room, e.g. a feature wall in the living room or a bedroom). Empty strings keep a setting as it is.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['area', 'room', 'pattern', 'grout', 'wall_tiles', 'tap', 'wall', 'wall_tile_id'], properties: {
      area: { type: 'string', enum: ['living', 'kitchen', 'bath'] }, room: { type: 'string' },
      pattern: { type: 'string', enum: ['', 'straight', 'diagonal', 'herringbone'] }, grout: { type: 'string', enum: ['', 'white', 'grey', 'black'] },
      wall_tiles: { type: 'string', enum: ['', 'full', 'dado'] }, tap: { type: 'string', enum: ['', 'chrome', 'black', 'gold'] },
      wall: { type: 'string', enum: ['', 'front', 'back', 'left', 'right'] }, wall_tile_id: { type: 'string', description: 'A wall tile product id, with wall' } } },
  },
  {
    name: 'change_product',
    description:
      "Put a catalogue product into part of the home. area: living = living areas and bedrooms (floor tiles only), kitchen (floorTile, wallTile, kitchenFaucet), bath = all bathrooms (floorTile, wallTile, toilet, basin, faucet, shower). Returns the new total.",
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['area', 'category', 'product_id', 'room'],
      properties: { area: { type: 'string', enum: ['living', 'kitchen', 'bath'] }, category: { type: 'string', enum: HOUSE_CATS }, product_id: { type: 'string' }, room: { type: 'string', description: 'Optional room id: only this room gets the product (e.g. a different toilet in one bathroom). Empty = every room in the area.' } },
    },
  },
  {
    name: 'show',
    description: 'Show the home: outside = the finished house from the street, walkthrough = walk through every room at eye level, inside = 3D view from above, plan = the floor plan drawing.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['view'], properties: { view: { type: 'string', enum: ['outside', 'top', 'walkthrough', 'inside', 'plan', 'furniture', 'paint'] } } },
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
