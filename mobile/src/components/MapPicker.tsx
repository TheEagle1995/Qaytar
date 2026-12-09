import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { currentPosition } from '../lib/geo';

const pin = L.divIcon({ className: 'map-pin', html: '<div></div>', iconSize: [28, 28], iconAnchor: [14, 28] });

/** OSM xarita: pinni sudrash yoki xaritani bosish; "Joylashuvim" — GPS. radiusM berilsa doira chiziladi. */
export function MapPicker({
  value, onChange, radiusM, height = 220, readOnly,
}: {
  value: { lat: number; lng: number }; onChange?: (v: { lat: number; lng: number }) => void; radiusM?: number; height?: number; readOnly?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const circle = useRef<L.Circle | null>(null);
  const cb = useRef(onChange);
  cb.current = onChange;
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, dragging: !readOnly, scrollWheelZoom: false }).setView(
      [value.lat, value.lng],
      radiusM && radiusM > 3000 ? 12 : 15,
    );
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    const mk = L.marker([value.lat, value.lng], { icon: pin, draggable: !readOnly }).addTo(m);
    mk.on('dragend', () => {
      const p = mk.getLatLng();
      cb.current?.({ lat: p.lat, lng: p.lng });
    });
    if (!readOnly) m.on('click', (e: L.LeafletMouseEvent) => cb.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    map.current = m;
    marker.current = mk;
    setTimeout(() => m.invalidateSize(), 150);
    return () => {
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    marker.current?.setLatLng([value.lat, value.lng]);
    if (map.current && !map.current.getBounds().contains([value.lat, value.lng])) map.current.panTo([value.lat, value.lng]);
    if (!map.current) return;
    if (radiusM) {
      if (!circle.current) circle.current = L.circle([value.lat, value.lng], { radius: radiusM, color: '#2f9e44', weight: 1, fillOpacity: 0.08 }).addTo(map.current);
      circle.current.setLatLng([value.lat, value.lng]).setRadius(radiusM);
    }
  }, [value.lat, value.lng, radiusM]);

  async function locate() {
    setLocating(true);
    setGpsError(null);
    try {
      const p = await currentPosition();
      onChange?.(p);
      map.current?.setView([p.lat, p.lng], 16);
    } catch (e) {
      setGpsError((e as Error).message);
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="map-wrap">
      <div ref={el} className="map" style={{ height }} />
      {!readOnly && (
        <button type="button" className="map-locate" onClick={() => void locate()}>
          {locating ? '…' : '◎ Joylashuvim'}
        </button>
      )}
      {gpsError && <small className="field-hint err">{gpsError}. Pinni xaritada qo'lda qo'ying.</small>}
    </div>
  );
}
