import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Marker, type Map as MLMap } from 'maplibre-gl';
import { compassName, sunDay } from '../../shared/sun';
import { todayNZ } from '../lib/useWeather';
import { DateStepper, nzClock, SunCompass, SunFacts, useSunNow } from './Sun';

interface Props {
  map: MLMap | null;
  /** the selected site, else your location, else the middle of the map */
  point: { lat: number; lon: number; label: string } | null;
}

/** Sun path compass lying flat on the map at a place, with a bar for the day, rise, set and panel advice. */
export function SunLayer({ map, point }: Props) {
  const [date, setDate] = useState(todayNZ);
  const [more, setMore] = useState(false);
  const [centre, setCentre] = useState<{ lat: number; lon: number } | null>(null);
  const holder = useRef<HTMLDivElement | null>(null);
  if (!holder.current) { holder.current = document.createElement('div'); holder.current.className = 'sun-marker'; }
  const marker = useRef<Marker | null>(null);

  // With nothing picked, follow the middle of the map.
  useEffect(() => {
    if (!map || point) return;
    const at = () => { const c = map.getCenter(); setCentre({ lat: +c.lat.toFixed(3), lon: +c.lng.toFixed(3) }); };
    at();
    map.on('moveend', at);
    return () => { map.off('moveend', at); };
  }, [map, point]);

  const place = point ?? (centre ? { ...centre, label: 'the middle of the map' } : null);
  const lat = place?.lat ?? -41, lon = place?.lon ?? 174;
  const day = useMemo(() => (place ? sunDay(date, lat, lon) : null), [place != null, date, lat, lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = useSunNow(date, lat, lon);

  useEffect(() => {
    if (!map || !place) return;
    if (!marker.current) marker.current = new Marker({ element: holder.current!, rotationAlignment: 'map', pitchAlignment: 'map' });
    marker.current.setLngLat([place.lon, place.lat]).addTo(map);
  }, [map, place?.lat, place?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { marker.current?.remove(); marker.current = null; }, []);

  return (
    <section className="map-bar sun-bar" aria-label="Sun path">
      <div className="wb-row">
        <DateStepper date={date} onChange={setDate} />
        <button type="button" className="wb-btn text" aria-expanded={more} onClick={() => setMore((v) => !v)}>{more ? 'Less' : 'More'}</button>
      </div>
      {day && place ? (
        <>
          <p className="sb-line">
            <span>↑ <b>{nzClock(day.sunrise)}</b> {compassName(day.sunriseAzimuth)}</span>
            <span>↓ <b>{nzClock(day.sunset)}</b> {compassName(day.sunsetAzimuth)}</span>
          </p>
          <p className="sb-line muted">
            {now ? <>Sun now {Math.round(now.elevation)}° up, {compassName(now.azimuth)}. </> : null}
            {point ? <>At {place.label}.</> : <>Map centre. Pick a site to put it there.</>}
          </p>
          {more && <SunFacts lat={lat} lon={lon} date={date} day={day} now={now} compact />}
          {createPortal(<SunCompass day={day} lat={lat} lon={lon} now={now} onMap />, holder.current)}
        </>
      ) : <p className="sb-line muted">No sunrise or sunset that day.</p>}
    </section>
  );
}
