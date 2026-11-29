# Freedom camping and other free layers: research, 29 November 2026

What open, machine-readable data exists for freedom camping and related layers in New Zealand, how good it is, and what the app does with it.

## The rules in short

- **DOC land:** freedom camping is allowed on most public conservation land unless DOC bans or restricts it at a site (signposted). DOC publishes those sites as open data.
- **Council land and roads:** under the Freedom Camping Act 2011 as amended in 2023, freedom camping on council land is limited to **certified self-contained vehicles** unless the council's bylaw allows non-self-contained camping somewhere. Councils can also ban it in places. Since **7 June 2026** every vehicle needs the new **green warrant** to count as self-contained (the transition for privately owned vehicles was extended from 2025 to 2026). Sources: MBIE freedom camping changes, DOC freedom camping page.
- **LINZ land:** freedom camping is prohibited except where a notice permits it (older MBIE fact sheet).
- **Private land:** landowner's permission.

## National, official layers (added to the app now)

| Layer | Owner | Size | Licence | In the app |
|---|---|---|---|---|
| DOC Freedom Camping Sites (`DOC_FreedomCampingSites`) | DOC | 287 areas: 224 prohibited, 63 restricted, with conditions (self-contained only, max nights, hours, seasonal) | CC BY 4.0 | Shaded on the access map (red = no camping, amber dashed = conditions) and in the tap answer |
| DOC Recreational Permit Hunting Areas (`DOC_Recreational_Hunting_Areas`) | DOC | 1,918 blocks: 1,090 permitted, 288 restricted, 540 prohibited; roar and balloted blocks | CC BY 4.0 | In the tap answer, with a link to the block's DOC hunting page |

## Council freedom camping data: what's out there

About 20 of New Zealand's 67 councils publish freedom camping areas as open ArcGIS layers. Each uses its own fields and wording, most don't state a licence, and several are years out of date.

| Council | Layer | Records | Updated | Licence stated | Usable? |
|---|---|---|---|---|---|
| Christchurch City | Freedom Camping Management Zone | 32 zones (no camping / 2 nights self-contained) | 2024 | No | Good data; need licence confirmation |
| Waikato shared services (Thames-Coromandel, Waikato DC, Hauraki) | Freedom_Camping | 185 | 2026 (data mostly 2014–2021) | **CC BY 4.0** | Yes; Thames-Coromandel codes need decoding |
| New Plymouth | Policy bylaws: freedom camping | 18 | 2024 | **CC BY 4.0** | Yes |
| Hurunui | Freedom Camping Areas | 86 (73 prohibited, 12 permitted or restricted) | 2024 | No | Good data; need licence confirmation |
| Kaikōura | Freedom Camping Areas + designated sites | 15 + 6 | 2022 | Disclaimer only | Probably; confirm |
| Marlborough | Responsible Camping Sites | 12 (self-contained, nights, spaces) | 2026 | No | Good data; confirm |
| Manawatū | Freedom camping bylaw (polygons and points) | 57 each, with facilities, flood-prone, boil water | 2025 | No | Good data; confirm |
| Taupō | Freedom Camping Area | 430 (397 prohibited, 3 open) | 2024 | No | Confirm |
| Gisborne (Tairāwhiti) | Freedom Camping Areas and Locations | 27 + 26 (seasonal, permits) | 2022 | Disclaimer only | Confirm; may be stale |
| Central Hawke's Bay | Enabled sites + prohibited areas | 28 + 87 | 2023 | No | Confirm |
| Waitaki | Freedom Camping Bylaw (2021) + campgrounds + dump stations | 177 + 31 + 14 | 2025 | No | Confirm |
| Nelson City | Freedom camping map | 203 (status still "Proposed", 2017 bylaw) | 2025 | No | Unclear status; confirm |
| Matamata-Piako | Prohibited / Restricted | 30 + 10 (no names or details) | 2026 | No | Shapes only |
| Kawerau | Freedom Camping | 74 | 2019 | No | Old |
| Tararua | Prohibited Areas | 4 town areas | 2024 | No | Small |
| Whakatāne | Freedom Camping 2023 | 28 | 2024 | "For use by WDC staff" | **No** |
| Queenstown-Lakes | Zones 2012, facilities 2021 | | 2019–2021 | No | **No**: out of date |
| Dunedin | 3 points | | 2020 | No | **No**: out of date |
| Mackenzie / Waitaki (consultant layers) | | | 2020 | No | **No**: not council-owned |

**Missing (no open layer found):** Auckland, Wellington, Hutt, Porirua (campervan points only), Kāpiti, Horowhenua, Palmerston North, Whanganui, Rangitīkei, Ruapehu, Hastings, Napier, Wairoa, Tauranga, Western Bay, Rotorua, Ōpōtiki, Far North, Whangārei, Kaipara, Tasman, Buller, Grey, Westland, Selwyn, Waimakariri, Ashburton, Timaru, Waimate, Central Otago, Clutha, Gore, Southland, Invercargill and others. These publish their rules as bylaw PDFs and web maps.

### Recommendation

1. Show council areas only where the data is current and the licence is clear or confirmed, and label each with the council and data date.
2. Everywhere else on council land or roads, the app already gives the default rule (self-contained with green warrant unless the bylaw says otherwise) and names the council. Next step: a table of all 67 councils' freedom camping web pages, so the tap answer links straight to the right one.
3. Email the councils with good data but no stated licence and ask to reuse it under CC BY 4.0 (most follow the government's NZGOAL open-licensing default, but it should be confirmed). Christchurch, Hurunui, Marlborough and Manawatū are the most worthwhile.

## Other free layers worth adding later

| Layer | Source | Notes |
|---|---|---|
| DOC tracks | DOC Tracks open data, 3,264 tracks, CC BY 4.0 | Lines with walking and biking times and dog rules. Load by map area. Listed as a "later idea" in the brief. |
| Te Araroa trail | Te Araroa Trust public ArcGIS service | Licence needs checking. |
| Dump stations and public toilets | Scattered council layers (Taupō, Tararua, Gisborne, New Plymouth, Manawatū, Waitaki, Far North, Kaikōura) | Patchy. National lists (NZMCA, CamperMate) aren't open data. |
| Fire seasons | Fire and Emergency NZ | No open map layer found; link to checkitsalright.nz. Conservation land has a restricted fire season all year. |
| Herenga ā Nuku regional tracks and access points | NZWAC_GIS regional services | Worth checking alongside the access layer. |

## Sources

- MBIE: freedom camping changes, https://www.mbie.govt.nz/freedomcamping
- DOC: freedom camping, https://www.doc.govt.nz/freedomcamping
- Freedom Camping Act 2011, https://www.legislation.govt.nz/act/public/2011/61/en/latest/
- Fire and Emergency NZ: fire seasons, https://www.fireandemergency.nz/outdoor-and-rural-fire-safety/what-are-the-fire-seasons/
- ArcGIS Online search of public New Zealand feature services, and each layer's own service and item metadata (checked 29 November 2026).

## Fishing (checked 29 November 2026)

- **In the app:** DOC Marine Protections (51 marine reserves incl. the 2025 Hauraki Gulf extensions, and 12 Hauraki Gulf high protection areas) and the DOC Taupō Fishery boundary. DOC open data, CC BY 4.0.
- **Not used:** MPI's customary fishing areas (mātaitai, taiāpure, rāhui, rohe moana) are "Crown Copyright Reserved" on MPI's portal. DOC hosts copies of the mātaitai and taiāpure maps, but they're MPI's data as at December 2021, "reference only", and out of date (51 mātaitai versus 70 in MPI's current data). The app links to MPI's rules instead.
- **Not found:** no national open data for Fish & Game angler access points. Canterbury (ECan) and Hawke's Bay councils publish river and lake access sites for their regions.
