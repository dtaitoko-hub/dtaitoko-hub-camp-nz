import { Link } from 'wouter';
import { useApp } from '../lib/store';
import { APP_NAME, LINKS } from '../config';
import { ACCESS_CAVEATS } from '../../shared/access';

function Back() {
  return <Link href="/" className="back">‹ All campsites and huts</Link>;
}

export function AccessPage() {
  return (
    <div className="wrap prose">
      <Back />
      <h1>Can I go here?</h1>
      <p>
        Turn on <b>Can I go here?</b> on the map to shade land where the public has a legal right of access. Tap anywhere on the map and
        we’ll tell you what kind of public access land it is, or that it isn’t shown as public access.
      </p>
      <h2>What’s shaded</h2>
      <ul>
        <li><b>Conservation land</b>: national parks, conservation parks, stewardship land and marginal strips along rivers, lakes and the coast.</li>
        <li><b>Reserves</b>: recreation, scenic, historic and esplanade reserves, and council parks where the council allows access.</li>
        <li><b>Unformed legal roads</b> (“paper roads”), shown dashed. They’re legal roads that may never have been built. You can walk them, but they can be hard to find on the ground.</li>
        <li><b>Easements and strips</b>: walkway easements, public access easements and esplanade strips over private land.</li>
      </ul>
      <p>Large areas show once you zoom in a little. Narrow roads, strips and easements show when you zoom in further.</p>
      <h2>Before you go</h2>
      <ul>
        {ACCESS_CAVEATS.map((c) => <li key={c}>{c}</li>)}
        <li>Formed roads are public, but the land either side usually isn’t.</li>
        <li>Public access doesn’t always mean you can camp, light a fire, hunt or take a dog. Hunting on conservation land needs a DOC permit. Check local rules and signs.</li>
        <li>Leave gates as you find them and keep away from stock, especially at lambing and calving.</li>
      </ul>
      <h2>Can I camp or hunt here?</h2>
      <ul>
        <li><b>Conservation land:</b> you can freedom camp on most of it unless signs say otherwise. DOC bans or restricts camping at some sites, shown red (no camping) or with an amber dashed outline (conditions apply).</li>
        <li><b>Council land and roads:</b> freedom camping is for certified self-contained vehicles with a green warrant, unless the council’s bylaw says otherwise. Many councils ban it in towns. Check the council’s rules and signs.</li>
        <li><b>Hunting:</b> tapping conservation land shows whether it’s a DOC recreational hunting area. You need a free DOC hunting permit, and some blocks have dates, ballots or dog conditions.</li>
        <li><b>Fires:</b> only in fire pits where provided, never during a fire ban. Check <a href="https://www.checkitsalright.nz/" target="_blank" rel="noreferrer">checkitsalright.nz</a> first.</li>
      </ul>
      <h2>Where this comes from</h2>
      <p>
        Public Access Areas data from <a href={LINKS.herengaANuku} target="_blank" rel="noreferrer">Herenga ā Nuku Aotearoa, the Outdoor Access Commission</a>,
        built from Toitū Te Whenua LINZ land records, DOC and council information. It’s updated monthly. Camping and hunting areas come from DOC’s
        freedom camping and recreational hunting open data. Herenga ā Nuku’s own detailed map is at{' '}
        <a href={LINKS.accessMap} target="_blank" rel="noreferrer">herengaanuku.govt.nz/maps</a>.
      </p>
    </div>
  );
}

export function CreditsPage() {
  const { fetched } = useApp();
  return (
    <div className="wrap prose">
      <Back />
      <h1>Data and credits</h1>
      <p>{APP_NAME} is free, with no ads, accounts or tracking. It brings together open government data. We don’t change what the data says, but we do simplify it, so always check the original source before you rely on it.</p>

      <h2>Campsites, huts and alerts</h2>
      <p>
        Crown Copyright: Department of Conservation Te Papa Atawhai {new Date().getFullYear()}. From DOC’s <i>DOC Campsites</i> and <i>DOC Huts</i> open data
        and the DOC API, licensed under{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">Creative Commons Attribution 4.0</a>.
        {fetched && <> Data fetched {new Date(fetched).toLocaleString('en-NZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Pacific/Auckland' })} and may now be out of date.</>}
      </p>
      <p>
        DOC refreshes its open data weekly. Some facility details come from an older DOC layer last updated in April 2026. “Free” is worked out
        from DOC’s categories (Basic campsites and Basic/Bivvy huts are free). Check the DOC page for current fees, facilities and alerts.
      </p>

      <h2>Freedom camping, hunting, tracks and fishing</h2>
      <p>DOC Freedom Camping Sites, DOC Recreational Permit Hunting Areas, DOC Tracks, DOC Marine Protections (marine reserves and Hauraki Gulf high protection areas) and the DOC Taupō Fishery area, Department of Conservation open data, Creative Commons Attribution 4.0. Track lines are approximate.</p>

      <h2>Public access land</h2>
      <p>
        Public Access Areas from Herenga ā Nuku | Outdoor Access Commission, Department of Conservation, from Toitū Te Whenua | Land Information NZ (LINZ).
        Creative Commons Attribution 4.0. It’s a guide, not a legal survey.
      </p>

      <h2>Weather</h2>
      <p>
        Forecasts from <a href="https://api.met.no/" target="_blank" rel="noreferrer">MET Norway</a> (the Norwegian Meteorological Institute), licensed under
        Creative Commons Attribution 4.0. Sunrise and sunset are calculated.
      </p>
      <p>
        The wind map and the wind every 3 hours on site pages are from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>,
        licensed under Creative Commons Attribution 4.0. The animated wind layer comes from Canvasland’s fishing app, Tight Lines.
        The sun’s path, solar panel angle and expected charge are calculated here (NOAA’s solar position method and a simple clear-sky model, adjusted for MET Norway’s cloud forecast).
      </p>

      <h2>Maps</h2>
      <p>
        Base maps from <a href="https://basemaps.linz.govt.nz/" target="_blank" rel="noreferrer">LINZ Basemaps</a>, Toitū Te Whenua LINZ, Creative Commons
        Attribution 4.0: NZ Topo maps, aerial photos, hillshade and 3D terrain (from the NZ elevation model).
      </p>
      <p>
        Town names for “Choose a town” from <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>, Creative Commons Attribution 4.0.
      </p>

      <h2>Council freedom camping</h2>
      <p>
        The brown tent pins are freedom camping spots (and a few council campgrounds) that councils list themselves. There’s no
        national list, so we gather them council by council from each council’s own website and bylaw. So far: Taupō (public map
        data, November 2026), and Manawatū, Horowhenua, Palmerston North, Whanganui, Tararua, the Wellington region and Hawke’s Bay (council websites and bylaws, December 2026). Some
        pins were placed from Rankers where the council gives no map. The rules for each spot are the council’s: follow its page and the signs.
      </p>

      <h2>What’s not here (yet)</h2>
      <p>
        Other councils’ freedom camping spots aren’t included yet; we’re adding them region by region. Try{' '}
        <a href={LINKS.rankers} target="_blank" rel="noreferrer">Rankers</a> for those. Tracks, reviews and alerts on your phone may come later.
      </p>
      <p className="muted">DOC’s name and logo belong to DOC. {APP_NAME} isn’t made by or endorsed by DOC or Herenga ā Nuku.</p>
    </div>
  );
}

export function AwningCarePage() {
  return (
    <div className="wrap prose">
      <Back />
      <h1>Awning care and repairs</h1>
      <p>A few habits keep a canvas or acrylic awning going for years. These come from Canvasland’s workshop in Levin, where we’ve made and repaired awnings since 1987.</p>
      <h2>Packing up</h2>
      <ul>
        <li>Never store an awning wet for more than a day or two. If you have to pack it wet, open it out to dry as soon as you’re home.</li>
        <li>Brush off dirt, leaves and sand before rolling it up. Grit wears through stitching and coatings.</li>
        <li>Roll it rather than folding it hard along the same lines each time.</li>
      </ul>
      <h2>Cleaning</h2>
      <ul>
        <li>Use cold or lukewarm water, a soft brush and a mild soap. Rinse well.</li>
        <li>Don’t use bleach, solvents or a water blaster: they strip the waterproofing and weaken the thread.</li>
        <li>Treat mould spots early, before they stain.</li>
      </ul>
      <h2>Wind and rain</h2>
      <ul>
        <li>Wind up or tie down your awning before strong wind arrives, and when you leave the site.</li>
        <li>Drop one corner slightly so rain runs off instead of pooling.</li>
      </ul>
      <h2>Repairs</h2>
      <p>
        Small tears, failed stitching, broken zips and worn corners are much cheaper to fix early. Canvasland repairs and makes awnings,
        annexes and covers. <a href={LINKS.canvasland} target="_blank" rel="noreferrer">Get in touch through canvasland.co.nz</a>.
      </p>
    </div>
  );
}
