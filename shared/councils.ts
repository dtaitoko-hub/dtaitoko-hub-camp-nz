import type { Facilities, Site } from './types.js';
import { hydrateSite } from './normalise.js';

// Council camping: spots councils list themselves, plus per-council notes for the tap answer.
// There's no national feed, so each council's list is compiled by hand from its own website and bylaw,
// and each spot links back to the council's page for the rules. Re-check every few months: bylaws change.
//
// Checked 21 December 2026:
// - Taupō: council public map data (29 November 2026).
// - Manawatū: mdc.govt.nz/our-district/freedom-camping (Freedom Camping Bylaw 2025). Pins from the council's
//   own Google Maps links where we could open them, otherwise Rankers.
// - Horowhenua: Freedom Camping Bylaw 2023, schedules 2 and 3. Pins from each reserve's council page.
// - Palmerston North: pncc.govt.nz Camping in Palmerston North. Pins from the council's reserve pages.
// - Rangitīkei: no bylaw and no listed spots (council note only).
// - Whanganui: Freedom Camping Bylaw 2025 (in force 1 November 2025), table 1. Pins from Rankers.
// - Tararua: Freedom Camping Bylaw 2025 (in force 15 September 2025), schedule 2. Only the spots we could pin
//   (from Rankers) are in so far; Ākitio, Norsewood, Four Mile Bush, Mangatainoka and the town carparks aren't yet.
// - Wellington City: wellington.govt.nz camping page and responsible camping brochure.
// - Kāpiti Coast: kapiticoast.govt.nz freedom camping page (Freedom Camping Bylaw). Only spots we could pin.
// - Porirua: poriruacity.govt.nz camping page (the 2025 bylaw wasn't adopted, June 2025, so existing sites stand).
// - Masterton: mstn.govt.nz freedom camping page. Carterton: Freedom Camping Bylaw 2023. South Wairarapa: Freedom
//   Camping Bylaw 2024 (final draft, March 2024), only the spots we could pin. Wairarapa pins from Rankers.
// - Hastings: hastingsdc.govt.nz overnight parking page. Napier: napier.govt.nz freedom camping page (bylaw 1 July 2025).
//   Central Hawke's Bay: Freedom Camping Bylaw June 2024, schedule 2. Pins from Rankers; spots without one left out.

export interface CouncilInfo {
  /** matched against the land manager's name, e.g. "Taupo District Council" */
  match: RegExp;
  name: string;
  page: string;
  /** what we know about this council's rules, shown in the tap answer */
  note: string;
}

export const COUNCILS: CouncilInfo[] = [
  {
    match: /taup/i,
    name: 'Taupō District Council',
    page: 'https://www.taupodc.govt.nz/recreation/freedom-camping',
    note: 'Taupō District Council lists three council freedom camping spots (Mangakino, Whakamaru and Hipapatua/Reids Farm) and bans it in most other places. They’re on the map.',
  },
  {
    match: /rangit[iī]kei/i,
    name: 'Rangitīkei District Council',
    page: 'https://www.rangitikei.govt.nz/services/environmental-services/freedom-camping',
    note: 'Rangitīkei District Council has no freedom camping bylaw, so tents and certified self-contained vehicles can generally stay on council land. Follow any local signs.',
  },
  {
    match: /ruapehu/i,
    name: 'Ruapehu District Council',
    page: 'https://www.ruapehudc.govt.nz',
    note: 'We haven’t been able to confirm Ruapehu District Council’s freedom camping spots yet. Check the council’s website or i-SITE before you stay.',
  },
  {
    match: /manawat[uū] district/i,
    name: 'Manawatū District Council',
    page: 'https://www.mdc.govt.nz/our-district/freedom-camping',
    note: 'Manawatū District Council lists 22 freedom camping spots, including Londons Ford, Bartletts Ford and Mt Lees. Some take any vehicle or tent, others self-contained vehicles only. They’re on the map.',
  },
  {
    match: /horowhenua/i,
    name: 'Horowhenua District Council',
    page: 'https://www.horowhenua.govt.nz/Council/Documents/Local-Bylaws-Policies/Freedom-Camping-Bylaw-2023',
    note: 'Horowhenua District Council allows self-contained vehicles at ten listed spots (one to three nights, a few vehicles each) and bans freedom camping at Hokio, Kuku and Waikawa beaches. Kimberley Reserve takes tents in summer with a permit. They’re on the map.',
  },
  {
    match: /palmerston north/i,
    name: 'Palmerston North City Council',
    page: 'https://www.pncc.govt.nz/Parks-recreation/Camping-in-Palmerston-North',
    note: 'Palmerston North City Council lets self-contained campervans stay up to three nights at Ahimate Reserve and park at 82 Campbell Street. Ashhurst Domain is a paid council campground. They’re on the map.',
  },
  {
    match: /wh?anganui district/i,
    name: 'Whanganui District Council',
    page: 'https://www.whanganui.govt.nz/Services/Freedom-Camping',
    note: 'Whanganui District Council allows self-contained vehicles at six spots (Castlecliff Beach, Westmere Lake, Mowhanau lookout and three in town) and bans freedom camping along the Whanganui River Road and in the town centre. They’re on the map.',
  },
  {
    match: /tararua/i,
    name: 'Tararua District Council',
    page: 'https://www.tararuadc.govt.nz/publications/bylaws-and-policies',
    note: 'Tararua District Council’s 2025 bylaw lets any vehicle stay up to 5 nights in 30 days at listed reserves (e.g. Ferry Reserve Woodville, Makuri Domain) and bans it at cemeteries and playgrounds. Some are on the map; check the bylaw for the rest.',
  },
  {
    match: /wellington city/i,
    name: 'Wellington City Council',
    page: 'https://wellington.govt.nz/recreation/outdoors/camping-in-wellington',
    note: 'Wellington City Council allows self-contained vehicles at Evans Bay Marina and Te Kopahou (Ōwhiro Bay) carparks, up to 4 nights a calendar month, plus a paid site at Barnett Street. Camping is banned in reserves, coastal areas and sports field carparks. They’re on the map.',
  },
  {
    match: /k[aā]piti/i,
    name: 'Kāpiti Coast District Council',
    page: 'https://www.kapiticoast.govt.nz/explore-kapiti/recreation/freedom-camping/',
    note: 'Kāpiti Coast District Council allows self-contained vehicles (most up to 8 m) at about 13 listed carparks and reserves, usually 2 nights (1 night in summer). Some are on the map; check the council’s list for the rest.',
  },
  {
    match: /porirua/i,
    name: 'Porirua City Council',
    page: 'https://poriruacity.govt.nz/discover-porirua/stay-here/camping-and-campervans',
    note: 'Porirua City Council allows self-contained vehicles (under 7.5 m, except Ngāti Toa Domain) at a few listed spots, up to 3 nights a calendar month. Some are on the map.',
  },
  {
    match: /masterton/i,
    name: 'Masterton District Council',
    page: 'https://www.mstn.govt.nz/recreation/camping/freedom-camping',
    note: 'Masterton District Council lists Henley Lake (off Colombo Road) for self-contained vehicles, up to 2 nights. It’s on the map.',
  },
  {
    match: /carterton/i,
    name: 'Carterton District Council',
    page: 'https://cdc.govt.nz/document-category/bylaws/district-bylaws',
    note: 'Carterton District Council’s 2023 bylaw allows camping at Kokotau, Gladstone and The Cliffs reserves, and self-contained vehicles elsewhere outside the town centre (up to 3 nights in one place). Gladstone Reserve is on the map.',
  },
  {
    match: /south wairarapa/i,
    name: 'South Wairarapa District Council',
    page: 'https://swdc.govt.nz/freedom-camping/',
    note: 'South Wairarapa District Council’s 2024 bylaw allows camping at seven coastal and lake reserves (up to 28 nights in 12 months) and self-contained vehicles in Featherston, Greytown and Martinborough (3 nights in 4 weeks). Most of the coast is banned. Some are on the map.',
  },
  {
    match: /hastings/i,
    name: 'Hastings District Council',
    page: 'https://www.hastingsdc.govt.nz/services/parking/overnight-parking-for-self-contained-vehicles/',
    note: 'Hastings District Council allows self-contained vehicles at seven listed sites (e.g. Clifton Road, Haumoana Domain, Puketapu Domain), up to 2 nights a month each. They’re on the map, except Eastbourne Street carpark in town.',
  },
  {
    match: /napier/i,
    name: 'Napier City Council',
    page: 'https://www.napier.govt.nz/napier/freedom-camping/information/',
    note: 'Napier City Council allows self-contained vehicles at four carparks (Pump Track, Perfume Point, northern Marine Parade and the National Aquarium) and bans it at Westshore and in the shopping areas. Some are on the map.',
  },
  {
    match: /central hawke/i,
    name: 'Central Hawke’s Bay District Council',
    page: 'https://chbdc.govt.nz/freedom-camping',
    note: 'Central Hawke’s Bay District Council’s 2024 bylaw allows self-contained vehicles at Kairakau, Aramoana, Ongaonga and a few other spots, and tents at Pourerere (permit in summer) and Te Paerahi. Some are on the map.',
  },
];

export function councilFor(managedBy: string | null | undefined): CouncilInfo | null {
  if (!managedBy) return null;
  return COUNCILS.find((c) => c.match.test(managedBy)) ?? null;
}

const council = (name: string): CouncilInfo => COUNCILS.find((c) => c.name === name)!;
const TAUPO = council('Taupō District Council');
const MANAWATU = council('Manawatū District Council');
const HOROWHENUA = council('Horowhenua District Council');
const PNCC = council('Palmerston North City Council');
const WHANGANUI = council('Whanganui District Council');
const TARARUA = council('Tararua District Council');
const WCC = council('Wellington City Council');
const KAPITI = council('Kāpiti Coast District Council');
const PORIRUA = council('Porirua City Council');
const MASTERTON = council('Masterton District Council');
const CARTERTON = council('Carterton District Council');
const SWDC = council('South Wairarapa District Council');
const HASTINGS = council('Hastings District Council');
const NAPIER = council('Napier City Council');
const CHBDC = council('Central Hawke’s Bay District Council');

/** Who can stay. `any`: any vehicle or a tent. `sc`: certified self-contained vehicles only. */
type Who = 'any' | 'sc';

interface SpotDetails {
  council: CouncilInfo;
  region: string;
  place: string;
  who: Who;
  /** the council's own page for this spot, when it has one */
  page?: string;
  /** what the council lists, in its words, e.g. "Toilets (24/7)" */
  facilityList?: string[];
  facilities?: Partial<Facilities>;
  dogs?: Site['dogs'];
  /** the council's rules for this spot, one per line */
  rules?: string[];
  free?: boolean;
  feeNote?: string;
  campground?: boolean;
  intro?: string;
}

const spot = (id: string, name: string, lat: number, lon: number, d: SpotDetails): Site =>
  hydrateSite({
    id: `council-${id}`,
    kind: 'freedom',
    name,
    place: d.place,
    region: d.region,
    lat,
    lon,
    category: d.council.name,
    intro: d.intro ?? null,
    docUrl: d.page ?? d.council.page,
    bookable: false,
    free: d.free ?? true,
    dogs: d.dogs ?? null,
    access: d.who === 'any' ? ['Car', 'Campervan', 'Caravan'] : ['Campervan', 'Caravan'],
    facilityList: d.facilityList ?? [],
    facilities: d.facilities as Facilities | undefined,
    rules: [
      d.who === 'any'
        ? 'Any vehicle or a tent (self-contained or not).'
        : 'Certified self-contained vehicles only (green warrant).',
      ...(d.rules ?? []),
    ],
    feeNote: d.feeNote,
    campground: d.campground,
  });

const toilets = (label = 'Toilets (24/7)') => ({ facilityList: [label], facilities: { toilets: true } });

const TAUPO_SPOT = { council: TAUPO, region: 'Waikato', who: 'sc' as Who };
const MDC = { council: MANAWATU, region: 'Manawatū-Whanganui' };
const HDC = { council: HOROWHENUA, region: 'Manawatū-Whanganui', who: 'sc' as Who };
const PN = { council: PNCC, region: 'Manawatū-Whanganui' };
const WDC = { council: WHANGANUI, region: 'Manawatū-Whanganui', who: 'sc' as Who };
const TDC = { council: TARARUA, region: 'Manawatū-Whanganui' };
const WDC_NIGHTS = 'nights in any four weeks';
const WLG = { region: 'Wellington', who: 'sc' as Who };
const KCDC = { ...WLG, council: KAPITI };
const KCDC_RULE = 'Up to 2 nights (1 night from 1 December to the end of February), then not back for 28 days. Vehicles up to 8 m.';
const PCC = { ...WLG, council: PORIRUA };
const PCC_RULE = 'Up to 3 nights a calendar month. Vehicles under 7.5 m. Move on if asked during events.';
const SWDC_COAST = { region: 'Wellington', council: SWDC, who: 'any' as Who, dogs: 'no' as Site['dogs'] };
const SWDC_RULE = 'Up to 28 nights in any 12 months.';
const HDC_HB = { region: 'Hawke’s Bay', council: HASTINGS, who: 'sc' as Who, dogs: 'yes' as Site['dogs'] };
const HDC_HB_RULE = 'Up to 2 nights a month. Dogs on a lead, no fires, generators only 8am to 8pm for up to 2 hours, 3 m between vehicles.';
const NCC = { region: 'Hawke’s Bay', council: NAPIER, who: 'sc' as Who };
const CHB = { region: 'Hawke’s Bay', council: CHBDC, who: 'sc' as Who };
const CHB_RULE = 'Leave by noon, then a week before you come back. Up to 3 vehicles.';
const MDC_SIGNS = 'Parts of some reserves are off limits: camp only where the signs allow.';

/** Spots the councils list themselves. */
export const COUNCIL_SITES: Site[] = [
  // Taupō District Council public map data
  spot('taupo-mangakino', 'Mangakino Recreation Reserve', -38.36577, 175.78002, { ...TAUPO_SPOT, place: 'Lake Road, Mangakino' }),
  spot('taupo-whakamaru', 'Whakamaru Recreation Reserve', -38.43967, 175.82511, { ...TAUPO_SPOT, place: 'Pokuru Road North, Whakamaru' }),
  spot('taupo-hipapatua', 'Hipapatua Recreation Reserve (Reids Farm)', -38.6624, 176.08034, { ...TAUPO_SPOT, place: 'Huka Falls Road, Taupō' }),

  // Manawatū District Council: any vehicle or tent
  spot('mdc-almadale', 'Almadale Reserve', -40.1729496, 175.6580468, {
    ...MDC, who: 'any', place: 'Oroua River, near Kiwitea', dogs: 'yes',
    facilityList: ['Toilets (24/7)', 'Rubbish bins', 'Small shelter', 'River access'], facilities: { toilets: true },
    rules: ['Dogs on a leash.', MDC_SIGNS],
  }),
  spot('mdc-apiti', 'Āpiti Reserve', -39.9810051, 175.8609911, {
    ...MDC, who: 'any', place: 'Oroua Valley Road, Āpiti', dogs: 'yes',
    facilityList: ['Toilets (24/7)', 'Water supply'], facilities: { toilets: true, water: true },
    rules: ['Dogs on a leash.', MDC_SIGNS],
  }),
  spot('mdc-bartletts-ford', 'Bartletts Ford', -40.0660333, 175.80135, {
    ...MDC, who: 'any', place: 'Rangitīkei River, near Kimbolton', dogs: 'yes',
    intro: 'Riverside reserve with swimming and a grassy area under trees.',
    facilityList: ['Toilets (24/7, Labour Weekend to Easter)', 'River access'], facilities: { toilets: true },
    rules: ['Vehicles that aren’t self-contained and tents: Labour Weekend to Easter only (that’s when the toilets are open). Self-contained vehicles any time.', 'Dogs can be off the leash if under control.'],
  }),
  spot('mdc-ellison', 'Ellison Reserve Carpark', -40.295024, 175.246979, {
    ...MDC, who: 'any', place: 'Tangimoana',
    ...toilets(),
    rules: ['Vehicles only (no tents). Up to two vehicles a night.', 'No dogs at the children’s playground.'],
  }),
  spot('mdc-kina-street', 'Kina Street Reserve Carpark', -40.2991346, 175.243156, {
    ...MDC, who: 'any', place: 'Tangimoana Estuarine Reserves', dogs: 'yes',
    facilityList: ['Toilets (24/7)', 'Picnic area'], facilities: { toilets: true },
    rules: ['Vehicles only (no tents).', 'Dogs on a leash.'],
  }),
  spot('mdc-himatangi', 'Himatangi Beach Recreation Reserve Carpark', -40.3699496, 175.2316087, {
    ...MDC, who: 'any', place: 'Himatangi Beach',
    ...toilets(),
    rules: ['Vehicles only (no tents). Up to three vehicles a night.', 'No dogs at the playground.'],
  }),
  spot('mdc-londons-ford', 'Londons Ford', -40.0434684, 175.8128464, {
    ...MDC, who: 'any', place: 'Londons Ford Road, north-east of Kimbolton', dogs: 'yes',
    intro: 'Rangitīkei River reserve with swimming, a flat grassy area and a stony beach under cliffs. No running water.',
    facilityList: ['Toilets (24/7, Labour Weekend to Easter)', 'River access'], facilities: { toilets: true },
    rules: ['Vehicles that aren’t self-contained and tents: Labour Weekend to Easter only (that’s when the toilets are open). Self-contained vehicles any time.', 'Dogs can be off the leash if under control.'],
  }),
  spot('mdc-mt-lees', 'Mt Lees Reserve', -40.1872098, 175.451977, {
    ...MDC, who: 'any', place: 'Ngaio Road, near Sanson (on Te Araroa)', dogs: 'no',
    facilityList: ['Toilets (24/7)', 'Water supply'], facilities: { toilets: true, water: true },
    rules: ['Up to three vehicles, inside the carpark.', 'Tents only on the grass by the toilet block.', 'No dogs.'],
  }),
  spot('mdc-pohangina-old-school', 'Pohangina Old School Reserve', -40.1713632, 175.7919049, {
    ...MDC, who: 'any', place: 'Pohangina Valley', dogs: 'yes',
    ...toilets(),
    rules: ['Dogs can be off the leash if under control, but not in the playground or pool area.'],
  }),
  spot('mdc-putai-ngahere', 'Putai Ngahere Reserve (Vinegar Hill)', -39.9344577, 175.6407824, {
    ...MDC, who: 'any', place: 'Cheltenham–Hunterville Road, by the Rangitīkei River bridge', dogs: 'yes',
    page: 'https://www.mdc.govt.nz/our-district/parks-and-public-spaces/putai-ngahere-domain-vinegar-hill',
    free: false,
    feeNote: 'Free most of the year. From 15 December to 9 February it’s a paid campground: adults $13 a night ($65 a week), children under 12 $5 a night ($25 a week).',
    intro: 'Big riverside reserve under high cliffs, popular for swimming and summer camping.',
    facilityList: ['Toilets (northern block open all year)', 'Water (untreated: boil it)', 'Rubbish bins', 'Cold showers'], facilities: { toilets: true, water: true, showers: true },
    rules: ['Freedom camping 10 February to 14 December. 15 December to 9 February it’s a paid campground.', 'Dogs on a leash from Labour Weekend to Easter.', 'No fires. South end locked in winter.'],
  }),
  spot('mdc-raumai', 'Raumai Reserve', -40.2086108, 175.7881047, {
    ...MDC, who: 'any', place: 'Pohangina River, Pohangina Valley', dogs: 'yes',
    facilityList: ['Toilets (24/7)', 'Rubbish bin', 'River access'], facilities: { toilets: true },
    rules: ['Dogs can be off the leash if under control.'],
  }),
  spot('mdc-sanson-domain', 'Sanson Domain', -40.2248726, 175.4212002, {
    ...MDC, who: 'any', place: 'Sanson', dogs: 'yes',
    ...toilets(),
    rules: ['Vehicles only (no tents).', 'No dogs during events.'],
  }),
  spot('mdc-timona-park', 'Timona Park', -40.2240858, 175.5842443, {
    ...MDC, who: 'any', place: 'Feilding', dogs: 'yes',
    facilityList: ['Toilets (Campbell Street 24/7, Simon Street 6am to 10pm)', 'Dump station near Campbell Street', 'Free barbecues'], facilities: { toilets: true, dumpStation: true },
    rules: ['Vehicles only (no tents).', 'Dogs off the leash along the riverbank, not at the playground or playing fields.', MDC_SIGNS],
  }),
  spot('mdc-victoria-park', 'Victoria Park', -40.2154398, 175.558505, {
    ...MDC, who: 'any', place: 'Feilding', dogs: 'yes',
    facilityList: ['Toilets (24/7)', 'Water'], facilities: { toilets: true, water: true },
    rules: ['Vehicles only (no tents).', 'During school terms 2 and 3, leave by 7:30am on Saturdays.', 'Dogs on a leash around the edges, not on the playing fields.', MDC_SIGNS],
  }),

  // Manawatū District Council: self-contained vehicles only
  spot('mdc-eyre-street', 'Eyre Street Carpark', -40.2274326, 175.5671885, {
    ...MDC, who: 'sc', place: 'Feilding town centre', dogs: 'yes',
    rules: ['Dogs on a leash; none during organised events.'],
  }),
  spot('mdc-fergusson-street', 'Fergusson Street Carpark', -40.2283569, 175.5625795, {
    ...MDC, who: 'sc', place: 'Feilding town centre', dogs: 'yes',
    rules: ['Dogs on a leash; none during organised events.'],
  }),
  spot('mdc-manchester-street', 'Manchester Street Carpark', -40.2242951, 175.5626045, {
    ...MDC, who: 'sc', place: 'Feilding town centre', dogs: 'yes',
    rules: ['Dogs on a leash; none during organised events.'],
  }),
  spot('mdc-kimbolton-domain', 'Kimbolton Domain', -40.0605674, 175.7795952, {
    ...MDC, who: 'sc', place: '2861 Kimbolton Road, Kimbolton', dogs: 'no',
    facilityList: ['Toilets about 200 m away'],
    rules: ['No dogs.', MDC_SIGNS],
  }),
  spot('mdc-menzies-ford', 'Menzies Ford', -40.2093585, 175.6203916, {
    ...MDC, who: 'sc', place: 'Oroua River, near Feilding', dogs: 'yes',
    intro: 'River flat with a swimming hole.',
    rules: ['Dogs can be off the leash if under control.'],
  }),
  spot('mdc-pohangina-domain', 'Pohangina Domain', -40.1688525, 175.8018108, {
    ...MDC, who: 'sc', place: 'Pohangina Valley', dogs: 'yes',
    facilityList: ['Picnic tables'],
    rules: ['Small car park.', 'Dogs off the leash, but on a leash when stock are grazing.', MDC_SIGNS],
  }),
  spot('mdc-pohangina-lookout', 'Pohangina Valley Lookout', -40.2033462, 175.7648849, {
    ...MDC, who: 'sc', place: 'Off Valley Road, Pohangina Valley', dogs: 'yes',
    facilityList: ['Picnic tables', 'Short track to the lookout'],
    rules: ['Dogs can be off the leash if under control.'],
  }),
  spot('mdc-wear-street', 'Wear Street Carpark', -40.2945287, 175.4304285, {
    ...MDC, who: 'sc', place: 'Te Kawau Memorial Recreation Centre, Rongotea', dogs: 'yes',
    facilityList: ['Dump station', 'Recycling centre'], facilities: { dumpStation: true },
    rules: ['Dogs on a leash.'],
  }),

  // Horowhenua District Council: Freedom Camping Bylaw 2023, schedule 2 (self-contained only, marked spaces)
  spot('hdc-tokomaru-domain', 'Tokomaru Domain', -40.476668, 175.509692, {
    ...HDC, place: '726 Makerua Road, Tokomaru', dogs: 'yes',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Tokomaru-Domain-Tokomaru',
    facilityList: ['Public toilets'], facilities: { toilets: true },
    rules: ['Up to 2 nights in any four weeks, up to 5 vehicles.'],
  }),
  spot('hdc-te-awahou', 'Te Awahou Riverside Cultural Park', -40.47433, 175.28119, {
    ...HDC, place: 'Main Street, Foxton (River Loop)',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Te-Awahou-Riverside-Cultural-Park',
    facilityList: ['Toilets (beside Café De Molen)', 'Drinking fountain', 'Picnic tables'], facilities: { toilets: true, drinkingWater: true },
    rules: ['1 night in any four weeks, up to 3 vehicles.'],
  }),
  spot('hdc-victoria-park-foxton', 'Victoria Park, Foxton', -40.465527, 175.287638, {
    ...HDC, place: 'Victoria Street, Foxton',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Victoria-Park-Foxton',
    facilityList: ['Picnic tables'],
    rules: ['Up to 2 nights in any four weeks, up to 3 vehicles.'],
  }),
  spot('hdc-donnelly-park', 'Donnelly Park', -40.617503, 175.336347, {
    ...HDC, place: 'Adkin Avenue, Levin',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Donnelly-Park-Levin',
    facilityList: ['Toilets'], facilities: { toilets: true },
    rules: ['1 night in any four weeks, up to 4 vehicles. Leave by 8am.'],
  }),
  spot('hdc-parikawau', 'Parikawau Reserve', -40.670548, 175.241654, {
    ...HDC, place: '34 Parakawau Road, Ōhau',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Parikawau-Reserve-Ohau',
    intro: 'Beside the Ōhau River. Camp in the large parking area with the picnic tables; much of the rest is leased.',
    facilityList: ['Picnic tables', 'River access'],
    rules: ['1 night in any four weeks, up to 8 vehicles.', 'The council’s page asks for a camping permit (online form).'],
  }),
  spot('hdc-waitarere-slsc', 'Waitārere Beach Surf Club Carpark', -40.548456, 175.195509, {
    ...HDC, place: 'Beach end of Waitārere Beach Road', dogs: 'yes',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Waitārere-Esplanade-Reserve-Foreshore-and-Surf-Club-Waitārere-Beach',
    facilityList: ['Toilets at the surf club'], facilities: { toilets: true },
    rules: ['Up to 2 nights in any four weeks, up to 4 vehicles.', 'The carpark is part of a surf club building project, so it may change.'],
  }),
  spot('hdc-foxton-beach', 'Foxton Beach Foreshore Carpark', -40.458932, 175.216055, {
    ...HDC, place: 'Off the Ocean Beach Road and Marine Parade roundabout, Foxton Beach',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Foxton-Beach-Foreshore-and-Surf-Club-Foxton-Beach',
    facilityList: ['Toilets', 'Showers'], facilities: { toilets: true, showers: true },
    rules: ['Up to 2 nights in any four weeks, up to 5 vehicles. Large vehicles in the marked spaces only.'],
  }),
  spot('hdc-te-maire-park', 'Te Maire Park', -40.546312, 175.411663, {
    ...HDC, place: 'Plimmer Terrace, Shannon',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Te-Maire-Park-Shannon',
    facilityList: ['Toilets (24/7) nearby on Ballance Street', 'Picnic tables', 'Playground'], facilities: { toilets: true },
    rules: ['1 night in any four weeks, up to 2 vehicles.'],
  }),
  spot('hdc-mangahao', 'Mangahao Reserve and White Water Park', -40.575304, 175.45033, {
    ...HDC, place: 'End of Mangahao Road, Shannon',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Mangahao-Reserve-and-White-Water-Park-Mangaore',
    facilityList: ['Toilets nearby', 'Picnic tables', 'River access'], facilities: { toilets: true },
    rules: ['Up to 3 nights in any four weeks, up to 3 vehicles.'],
  }),
  // schedule 3: seasonal, tents too, with a permit
  spot('hdc-kimberley', 'Kimberley Reserve', -40.667, 175.302658, {
    ...HDC, who: 'any', place: '446 Kimberley Road, Levin', dogs: 'yes',
    page: 'https://www.horowhenua.govt.nz/CommunityPlaces/Halls-Recreation-Sport/Parks-Reserves-Recreation/Kimberley-Reserve-Levin',
    intro: 'Bush and river reserve. Vehicles can get in over summer when the ground is dry. It can flood at short notice: leave straight away if a council officer asks.',
    facilityList: ['Toilet and changing block (camping season)', 'Bush walks', 'Dog area'], facilities: { toilets: true },
    rules: ['Summer only (the council’s page says 1 December to 28 April) and free, but you need a permit from the council first.', 'Up to 4 nights; ask the council for longer.', 'Total fire ban all year.'],
  }),

  // Palmerston North City Council
  spot('pncc-ahimate', 'Ahimate Reserve', -40.382003, 175.5950237, {
    ...PN, who: 'sc', place: 'Maxwells Line, Awapuni, Palmerston North', dogs: 'yes',
    page: 'https://www.pncc.govt.nz/Parks-recreation/Parks-and-reserves/Ahimate-Reserve',
    facilityList: ['Toilets', 'River access', 'Fenced dog park', 'Picnic tables'], facilities: { toilets: true },
    rules: ['Up to 3 nights in a row; longer only with the parks team’s OK (06 356 8199).', 'Bring your own drinking water and take your rubbish.', 'Dogs under strict control.'],
  }),
  spot('pncc-campbell-street', '82 Campbell Street Carpark', -40.355331, 175.6051935, {
    ...PN, who: 'sc', place: 'Palmerston North city centre',
    rules: ['Campervans in the marked spaces, for a quick stopover.'],
  }),
  spot('pncc-ashhurst-domain', 'Ashhurst Domain', -40.2988268, 175.7580691, {
    ...PN, who: 'any', place: 'State Highway 3, Ashhurst', dogs: 'yes', campground: true,
    page: 'https://www.pncc.govt.nz/Parks-recreation/Parks-and-reserves/Ashhurst-Domain',
    free: false,
    feeNote: 'Powered site $12 per person a night, non-powered $8, children $6. Showers $3. Pay at the office (cash or internet banking).',
    facilityList: ['Toilets', 'Showers (paid)', 'Small kitchen', 'Powered sites', 'Drinking fountain', 'Barbecues', 'Playground', 'River access'],
    facilities: { toilets: true, showers: true, power: true, drinkingWater: true, cookingShelter: true },
    rules: ['Council campground: no booking, find a spot and check in at the office.', 'Up to 28 days in any three months.', 'Dogs on a leash. No open fires.'],
  }),

  // Whanganui District Council: Freedom Camping Bylaw 2025, table 1 (self-contained only)
  spot('wdc-castlecliff', 'Castlecliff Beach Carparks', -39.9394916, 174.9771574, {
    ...WDC, place: 'Upper carparks by Duncan Pavilion, Castlecliff',
    rules: [`Up to 4 ${WDC_NIGHTS}, in the marked freedom camping spaces.`],
  }),
  spot('wdc-westmere-lake', 'Westmere Lake Carpark', -39.8972573, 175.0013849, {
    ...WDC, place: 'Rapanui Road, Westmere',
    rules: [`Up to 4 ${WDC_NIGHTS}, up to 5 vehicles.`],
  }),
  spot('wdc-mowhanau', 'Mowhanau Lookout Carpark', -39.8852442, 174.8990959, {
    ...WDC, place: 'Mowhanau (Kai Iwi Beach)',
    rules: [`Up to 2 ${WDC_NIGHTS}, up to 3 vehicles.`],
  }),
  spot('wdc-babbage-place', 'Babbage Place', -39.9149747, 175.0297852, {
    ...WDC, place: 'Lower carpark by Great North Road, Whanganui',
    rules: [`Up to 4 ${WDC_NIGHTS}, up to 4 vehicles.`, 'Only from 5pm to 10am.'],
  }),
  spot('wdc-jubilee-stadium', 'Jubilee Stadium Carpark', -39.9305936, 175.029922, {
    ...WDC, place: 'Springvale Park, London Street, Whanganui',
    rules: [`Up to 4 ${WDC_NIGHTS}, in the marked freedom camping spaces only.`, 'Camping anywhere else around the stadium is banned.'],
  }),
  spot('wdc-moutoa-quay', 'Moutoa Quay', -39.9342124, 175.0566301, {
    ...WDC, place: 'Behind 13 Taupō Quay, Whanganui',
    rules: [`Up to 4 ${WDC_NIGHTS}, up to 10 vehicles.`, 'Only from 5pm to 8am, and not on Friday nights (Saturday market).'],
  }),

  // Tararua District Council: Freedom Camping Bylaw 2025, schedule 2
  spot('tdc-ferry-reserve', 'Ferry Reserve', -40.3345431, 175.8168768, {
    ...TDC, who: 'any', place: 'Gorge Road, Woodville',
    facilityList: ['Toilet (long drop)'], facilities: { toilets: true },
    rules: ['Up to 5 nights in any 30 days.'],
  }),
  spot('tdc-makuri-domain', 'Makuri Domain', -40.5312276, 176.0161426, {
    ...TDC, who: 'any', place: 'Titoki Road, Makuri',
    rules: ['Up to 5 nights in any 30 days.'],
  }),
  spot('tdc-mangatoro', 'Mangatoro Scenic Reserve', -40.2675503, 176.2180818, {
    ...TDC, who: 'sc', place: '60 Ngapaeruru Road, Waitahora (east of Dannevirke)',
    intro: 'Bush reserve with a walk to a river gorge. No toilets or water.',
    rules: ['The bylaw sets no night limit here.'],
  }),

  // Tararua: Alfredton (pin from Rankers)
  spot('tdc-alfredton', 'Alfredton Community Centre and Domain', -40.6851743, 175.856139, {
    ...TDC, who: 'any', place: '15320 Route 52, Alfredton',
    rules: ['Up to 5 nights in any 30 days.'],
  }),

  // Wellington City Council
  spot('wcc-evans-bay', 'Evans Bay Marina Carpark', -41.3119727, 174.796358, {
    ...WLG, council: WCC, place: 'Evans Bay Parade, Hataitai',
    rules: ['Up to 4 nights a calendar month, in the 51 marked freedom camping spaces. If they’re full, park on the street instead.', 'Leave by 4pm on the day you go.'],
  }),
  spot('wcc-te-kopahou', 'Te Kopahou Visitor Centre Carpark', -41.3481785, 174.7491162, {
    ...WLG, council: WCC, place: 'End of Ōwhiro Bay Parade, Ōwhiro Bay',
    rules: ['Up to 4 nights a calendar month, in the 16 marked spaces. Not for vehicles over 7 m.', 'Leave by 4pm on the day you go.'],
  }),
  spot('wcc-barnett-street', 'Barnett Street Carpark', -41.2911356, 174.7830113, {
    ...WLG, council: WCC, place: 'Wellington waterfront, Te Aro', free: false,
    feeNote: '$30 per 24 hours (council page).',
    rules: ['No overnight parking on Saturdays (Sunday market).'],
  }),

  // Kāpiti Coast District Council
  spot('kcdc-field-way', 'Field Way Reserve and North Carpark', -40.8594608, 175.0297665, {
    ...KCDC, place: 'Field Way, Waikanae Beach', rules: [KCDC_RULE, 'Two vehicles in the carpark and two at the reserve.'],
  }),
  spot('kcdc-waimea-road', 'Waimea Road Beach Carpark', -40.8645078, 175.0186728, {
    ...KCDC, place: 'Waimea Road, Waikanae Beach',
    rules: ['Up to 2 nights, then not back for 28 days. Up to 3 vehicles, up to 10 m.'],
  }),
  spot('kcdc-waikanae-park', 'Waikanae Park', -40.8743483, 175.0496577, {
    ...KCDC, place: 'Park Avenue, Waikanae',
    rules: ['Up to 2 nights, then not back for 14 days. Up to 2 vehicles, up to 8 m.'],
  }),
  spot('kcdc-marine-parade-62', 'Marine Parade Carpark (opposite 62)', -40.8966792, 174.9780106, {
    ...KCDC, place: 'Marine Parade, Paraparaumu Beach', rules: [KCDC_RULE, 'Up to 3 vehicles.'],
  }),
  spot('kcdc-marine-parade-68', 'Marine Parade Carpark (opposite 68)', -40.8974253, 174.9778818, {
    ...KCDC, place: 'Marine Parade, Paraparaumu Beach', rules: [KCDC_RULE, 'Up to 3 vehicles.'],
  }),

  // Porirua City Council
  spot('pcc-ngati-toa-domain', 'Ngāti Toa Domain', -41.0977333, 174.8652833, {
    ...PCC, place: 'Mana Esplanade, Mana',
    rules: ['Up to 3 nights a calendar month. Large vehicles are fine here.'],
  }),
  spot('pcc-onepoto', 'Onepoto Esplanade Reserve', -41.1137303, 174.8445438, {
    ...PCC, place: 'Porirua Harbour, Titahi Bay', rules: [PCC_RULE, 'Up to 3 motorhomes a night.'],
  }),
  spot('pcc-motukaraka', 'Motukaraka Point Reserve', -41.091999, 174.8989176, {
    ...PCC, place: 'Grays Road, Pāuatahanui Inlet', rules: [PCC_RULE, 'Up to 3 motorhomes a night.'],
  }),

  // Wairarapa
  spot('mdc-mstn-henley-lake', 'Henley Lake', -40.9493235, 175.6799983, {
    region: 'Wellington', council: MASTERTON, who: 'sc', place: 'Off Colombo Road, Masterton',
    facilityList: ['Public toilets', 'Picnic tables'], facilities: { toilets: true },
    rules: ['Up to 2 nights.'],
  }),
  spot('cdc-gladstone-reserve', 'Gladstone Reserve', -41.0716696, 175.628755, {
    region: 'Wellington', council: CARTERTON, who: 'any', place: 'Gladstone Road, near Carterton',
    rules: ['Up to 21 nights in any 12 months, in the marked camping area only.', 'Check with the council whether you need a permit before you stay.'],
  }),
  spot('swdc-te-awaiti', 'Te Awaiti Reserve', -41.4830255, 175.5747296, {
    ...SWDC_COAST, place: '639 Te Awaiti Road, Oterei River mouth',
    facilityList: ['Toilet (long drop)'], facilities: { toilets: true },
    intro: 'Low-lying coastal reserve that can flood in storms.',
    rules: [SWDC_RULE],
  }),
  spot('swdc-ngawi', 'Ngawi Reserve', -41.5884111, 175.2338335, {
    ...SWDC_COAST, place: '3111 Cape Palliser Road, opposite Ngawi',
    facilityList: ['Toilet (long drop)'], facilities: { toilets: true },
    rules: [SWDC_RULE],
  }),

  // Hastings District Council (self-contained only)
  spot('hdc-hb-evers-swindell', 'Evers-Swindell Reserve', -39.5811254, 176.9173479, {
    ...HDC_HB, place: 'Clive River, Clive', ...toilets('Toilets'),
    rules: [HDC_HB_RULE, 'Only on the council part at the playground end of the sealed carpark, not past the boat ramp.', 'Floods in heavy rain or very high tides.'],
  }),
  spot('hdc-hb-clifton-road', 'Clifton Road Reserve', -39.619177, 176.9606495, {
    ...HDC_HB, place: 'Between Haumoana and Te Awanga', ...toilets('Toilets'), rules: [HDC_HB_RULE],
  }),
  spot('hdc-hb-haumoana', 'Haumoana Domain', -39.6002654, 176.9463587, {
    ...HDC_HB, place: 'Tukituki River mouth, Haumoana', ...toilets('Toilets'), rules: [HDC_HB_RULE],
  }),
  spot('hdc-hb-pakowhai', 'Pakowhai Country Park Carpark', -39.5992404, 176.871686, {
    ...HDC_HB, place: 'About 3 km north of Hastings',
    rules: [HDC_HB_RULE, 'Only in the council carpark: the park itself is regional council land where camping is banned. No toilets.'],
  }),
  spot('hdc-hb-puketapu', 'Puketapu Domain', -39.5084777, 176.7831516, {
    ...HDC_HB, place: 'Tutaekuri River, Puketapu',
    facilityList: ['Toilets', 'Playground', 'Barbecues', 'Bore water (not for drinking)'], facilities: { toilets: true, water: true },
    rules: [HDC_HB_RULE, 'Closed (gate shut) when the ground is sodden, usually mid-winter.'],
  }),
  spot('hdc-hb-dartmoor-bridge', 'Dartmoor Bridge Reserve', -39.4805268, 176.6977501, {
    ...HDC_HB, place: 'Dartmoor Road, Mangaone River', rules: [HDC_HB_RULE, 'No toilets.'],
  }),

  // Napier City Council (self-contained only)
  spot('ncc-pump-track', 'Pump Track Carpark', -39.5093142, 176.9184386, {
    ...NCC, place: 'Ellison Street, Marine Parade, Napier', rules: ['Up to 3 nights.'],
  }),
  spot('ncc-perfume-point', 'Te Karaka (Perfume Point) Carpark', -39.4779353, 176.8960904, {
    ...NCC, place: 'Ahuriri, Napier', rules: ['Up to 2 nights, 4 vehicles, in the signed spaces only.'],
  }),

  // Central Hawke's Bay District Council: bylaw schedule 2 (self-contained only)
  spot('chb-kairakau', 'Kairakau Beach Reserve', -39.9385009, 176.93151, {
    ...CHB, place: 'Roadside, beach side, Kairakau', ...toilets('Public toilets'),
    rules: ['Up to 3 nights.', CHB_RULE, 'Other Kairakau reserves are off limits.'],
  }),
  spot('chb-aramoana', 'Aramoana Shoal Beach Reserve Carpark', -40.1459208, 176.8441021, {
    ...CHB, place: 'Aramoana', ...toilets('Public toilets'),
    rules: ['1 night, in the 3 marked carparks.', CHB_RULE],
  }),
  spot('chb-ongaonga', 'Ongaonga Museum Reserve Carpark', -39.9119482, 176.4161468, {
    ...CHB, place: 'Ongaonga', ...toilets('Public toilets'),
    rules: ['1 night.', CHB_RULE],
  }),
];
