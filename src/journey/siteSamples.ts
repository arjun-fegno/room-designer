// Sample site updates for the contractor portal demo: two per construction stage, with drawn site pictures
// (public/sample/site). The last one of each stage marks it finished for the homeowner's check.
const ph = (id: string) => [`/sample/site/${id}-1.svg`, `/sample/site/${id}-2.svg`]
export const SITE_SAMPLES: Record<string, { text: string; photos: string[] }[]> = {
  found: [{ text: 'Site cleared and marked out. Footing pits dug to 1.2 m as per drawing.', photos: [ph('found')[0]] }, { text: 'Footing concrete poured and anti-termite treatment done. Curing for 7 days.', photos: ph('found') }],
  plinth: [{ text: 'Plinth beam steel tied. Please check the spacing photo.', photos: [ph('plinth')[0]] }, { text: 'Plinth beam cast at drawing level, damp-proof course laid.', photos: ph('plinth') }],
  walls: [{ text: 'Walls up to 1 m. Window openings left as per drawing.', photos: [ph('walls')[0]] }, { text: 'Walls up to lintel, lintel concrete cast and curing.', photos: ph('walls') }],
  slab: [{ text: 'Roof shuttering done and steel placed. Casting on Thursday.', photos: [ph('slab')[0]] }, { text: 'Roof slab cast. Cube samples sent for testing, curing 14 days.', photos: ph('slab') }],
  services: [{ text: 'Electrical conduits laid in walls and slab.', photos: [ph('services')[0]] }, { text: 'Plumbing lines pressure-tested, earthing done.', photos: ph('services') }],
  plaster: [{ text: 'Inside plastering started from the bedrooms.', photos: [ph('plaster')[0]] }, { text: 'Plastering done inside and out, curing for 7 days.', photos: ph('plaster') }],
  floor: [{ text: 'Floor tiles laid in living and bedrooms.', photos: [ph('floor')[0]] }, { text: 'Bathroom tiles done with slope to drains. Joints filled.', photos: ph('floor') }],
  finish: [{ text: 'Doors and windows fixed, first coat of paint done.', photos: [ph('finish')[0]] }, { text: 'Final paint, taps and switches fitted. Ready for your walkthrough.', photos: ph('finish') }],
}
