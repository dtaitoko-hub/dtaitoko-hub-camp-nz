// The bare-essentials pack list. Kept short on purpose: what you'd regret leaving behind.
// Each item can later carry a `product` to suggest something to buy (e.g. from Canvasland);
// the page shows it as a small link under the item when it's set.

export interface PackProduct {
  /** What we're suggesting, e.g. "Canvasland canvas tarp" */
  name: string;
  url: string;
  /** Who sells it, shown so it's clear it's a suggestion, e.g. "Canvasland" */
  seller: string;
}

export interface PackItem {
  id: string;
  label: string;
  /** One short line on why or what to look for */
  note?: string;
  product?: PackProduct;
}

export interface PackSection {
  id: string;
  title: string;
  items: PackItem[];
}

export const PACK_LIST: PackSection[] = [
  {
    id: 'shelter',
    title: 'Shelter and sleep',
    items: [
      { id: 'tent', label: 'Tent, poles and pegs', note: 'Pitch it at home first to check nothing’s missing.' },
      {
        id: 'tarp',
        label: 'Tarp or awning',
        note: 'Shade and a dry spot to cook when it rains.',
        product: { name: 'Awnings, annexes and tarps made in Levin', url: 'https://www.canvasland.co.nz', seller: 'Canvasland' },
      },
      { id: 'sleeping-bag', label: 'Sleeping bag', note: 'Rated for nights colder than you expect.' },
      { id: 'mat', label: 'Sleeping mat or stretcher' },
      { id: 'pillow', label: 'Pillow' },
      { id: 'torch', label: 'Head torch and spare batteries' },
    ],
  },
  {
    id: 'kitchen',
    title: 'Kitchen and water',
    items: [
      { id: 'stove', label: 'Stove, gas and lighter', note: 'Bring matches too, in a sealed bag.' },
      { id: 'pot', label: 'Pot or billy, pan and utensils' },
      { id: 'plates', label: 'Plates, mugs and cutlery' },
      { id: 'water', label: 'Water and a way to treat it', note: 'Many sites only have untreated water: boil, filter or treat it.' },
      { id: 'chilly-bin', label: 'Chilly bin and ice' },
      { id: 'food', label: 'Food for every meal, plus a spare' },
      { id: 'rubbish', label: 'Rubbish bags', note: 'Most DOC sites have no bins. Take it all home.' },
      { id: 'dishes', label: 'Biodegradable soap and a scrubber' },
    ],
  },
  {
    id: 'clothing',
    title: 'Clothing',
    items: [
      { id: 'raincoat', label: 'Raincoat', note: 'Even when the forecast is fine.' },
      { id: 'warm-layer', label: 'Warm layer (wool or fleece)' },
      { id: 'hat', label: 'Sun hat and warm hat' },
      { id: 'footwear', label: 'Sturdy shoes and jandals' },
      { id: 'spare-clothes', label: 'Spare dry clothes and socks' },
    ],
  },
  {
    id: 'safety',
    title: 'Safety and health',
    items: [
      { id: 'first-aid', label: 'First aid kit' },
      { id: 'sunscreen', label: 'Sunscreen and sunglasses' },
      { id: 'insect', label: 'Insect repellent', note: 'Sandflies love the West Coast and Fiordland.' },
      { id: 'meds', label: 'Personal medicines' },
      { id: 'plb', label: 'Personal locator beacon (PLB)', note: 'For anywhere without phone coverage. Hire one if you don’t own one.' },
      { id: 'intentions', label: 'Tell someone your plans', note: 'Where you’re going and when you’ll be back.' },
    ],
  },
  {
    id: 'camp',
    title: 'Around camp',
    items: [
      { id: 'phone', label: 'Phone, charger and power bank' },
      { id: 'toilet-paper', label: 'Toilet paper and a trowel', note: 'For sites without toilets: bury waste 15 cm deep, well away from water.' },
      { id: 'towel', label: 'Towel and toiletries' },
      { id: 'chairs', label: 'Camp chairs' },
      { id: 'tools', label: 'Mallet, knife and duct tape' },
      { id: 'cash', label: 'Cash or card for site fees', note: 'Some DOC sites take fees at an honesty box.' },
    ],
  },
];

export const PACK_ITEM_IDS: string[] = PACK_LIST.flatMap((s) => s.items.map((i) => i.id));
