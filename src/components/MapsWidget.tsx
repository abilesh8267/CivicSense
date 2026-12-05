/// <reference types="google.maps" />
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS } from '../i18n/translations';
import type { Complaint, Language } from '../types';
import { DEFAULT_CENTER } from '../types';

function usePlacesAutocomplete(inputValue: string, enabled: boolean) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!enabled || !placesLib) return;
    const trimmed = inputValue.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      return;
    }

    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new AutocompleteSessionToken();
    }

    let cancelled = false;
    setIsLoading(true);
    const timer = window.setTimeout(() => {
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current ?? undefined,
      })
        .then((res: { suggestions?: google.maps.places.AutocompleteSuggestion[] }) => {
          if (!cancelled) {
            setSuggestions(res.suggestions ?? []);
            setIsLoading(false);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setSuggestions([]);
            setIsLoading(false);
            const msg = String(err ?? '');
            if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, placesLib, inputValue]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    setSuggestions([]);
  }, []);

  return { placesLib, suggestions, isLoading, resetSession };
}

function MapCameraSync({ center, zoom }: { center: { lat: number; lng: number }; zoom?: number }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo(center);
    if (zoom) {
      map.setZoom(zoom);
    }
  }, [map, center.lat, center.lng, zoom]);
  return null;
}

function MapsStatusGuard({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback: React.ReactNode;
}) {
  const status = useApiLoadingStatus();
  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}

export function LocationPickerMap({
  apiKey,
  lang,
  latitude,
  longitude,
  searchPlaceholder,
  searchLabel,
  onSelectCoordinates,
  onReverseGeocode,
}: {
  apiKey: string;
  lang: Language;
  latitude: number | null;
  longitude: number | null;
  searchPlaceholder: string;
  searchLabel: string;
  onSelectCoordinates: (lat: number, lng: number) => void;
  onReverseGeocode: (lat: number, lng: number, formattedAddress?: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [cameraCenter, setCameraCenter] = useState<{ lat: number; lng: number }>({
    lat: latitude ?? DEFAULT_CENTER.lat,
    lng: longitude ?? DEFAULT_CENTER.lng,
  });

  useEffect(() => {
    if (latitude !== null && longitude !== null) {
      setCameraCenter({ lat: latitude, lng: longitude });
    }
  }, [latitude, longitude]);

  if (!apiKey) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600">
        <p className="font-medium text-zinc-800 mb-1">
          {lang === 'ta' ? 'கைமுறை முகவரி & ஆயத்தொலைவு உள்ளீடு' : 'Manual Address & Coordinate Mode'}
        </p>
        <p className="text-xs text-zinc-500">
          {lang === 'ta'
            ? 'GPS பொத்தான் அல்லது கீழே உள்ள முகவரி புலத்தைப் பயன்படுத்தி இடத்தைக் குறிப்பிடவும்.'
            : 'Use the GPS location button above or enter the street address and ward below.'}
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey} language={lang} region="IN" libraries={['marker', 'places']}>
      <LocationPickerInner
        lang={lang}
        latitude={latitude}
        longitude={longitude}
        cameraCenter={cameraCenter}
        query={query}
        setQuery={setQuery}
        searchPlaceholder={searchPlaceholder}
        searchLabel={searchLabel}
        onSelectCoordinates={(lat, lng) => {
          setCameraCenter({ lat, lng });
          onSelectCoordinates(lat, lng);
        }}
        onReverseGeocode={onReverseGeocode}
      />
    </APIProvider>
  );
}

function LocationPickerInner({
  lang,
  latitude,
  longitude,
  cameraCenter,
  query,
  setQuery,
  searchPlaceholder,
  searchLabel,
  onSelectCoordinates,
  onReverseGeocode,
}: {
  lang: Language;
  latitude: number | null;
  longitude: number | null;
  cameraCenter: { lat: number; lng: number };
  query: string;
  setQuery: (val: string) => void;
  searchPlaceholder: string;
  searchLabel: string;
  onSelectCoordinates: (lat: number, lng: number) => void;
  onReverseGeocode: (lat: number, lng: number, formattedAddress?: string) => void;
}) {
  const { placesLib, suggestions, isLoading, resetSession } = usePlacesAutocomplete(query, true);

  const handleSelectPrediction = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });
      resetSession();
      if (place.location) {
        const lat = place.location.lat();
        const lng = place.location.lng();
        onSelectCoordinates(lat, lng);
        onReverseGeocode(lat, lng, place.formattedAddress || place.displayName || undefined);
        setQuery(place.formattedAddress || place.displayName || '');
      }
    } catch (err) {
      const msg = String(err ?? '');
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
  };

  const fallbackBox = (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700">
      <div className="flex items-center gap-2 font-medium mb-1">
        <MapPin className="w-4 h-4 text-violet-700" aria-hidden="true" />
        <span>
          {lang === 'ta'
            ? 'வரைபடம் தற்போது கிடைக்கவில்லை — கைமுறை முகவரி செயல்படுகிறது'
            : 'Interactive map unavailable — manual address & GPS coordinates active'}
        </span>
      </div>
      {latitude !== null && longitude !== null && (
        <p className="text-xs font-mono tabular-nums text-zinc-500">
          {latitude.toFixed(5)}, {longitude.toFixed(5)}
        </p>
      )}
    </div>
  );

  return (
    <MapsStatusGuard fallback={fallbackBox}>
      <div className="space-y-3">
        <div className="relative">
          <label htmlFor="place-search-input" className="block text-sm font-medium text-zinc-800 mb-1.5">
            {searchLabel}
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              id="place-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-zinc-300 rounded-lg focus:border-violet-700"
              autoComplete="off"
            />
            {isLoading && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400">...</span>
            )}
          </div>
          {suggestions.length > 0 && (
            <ul
              className="absolute z-30 mt-1 w-full bg-white border border-zinc-200 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-zinc-100"
              role="listbox"
            >
              {suggestions.map((s, idx) => (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => handleSelectPrediction(s)}
                    className="w-full text-left px-3.5 py-2.5 text-sm text-zinc-800 hover:bg-violet-50 flex items-start gap-2.5"
                  >
                    <MapPin className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{s.placePrediction?.text.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl overflow-hidden border border-zinc-200 bg-zinc-100 h-[280px] sm:h-[320px] relative">
          <Map
            mapId="DEMO_MAP_ID"
            defaultCenter={cameraCenter}
            defaultZoom={14}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={(ev) => {
              const latLng = ev.detail?.latLng;
              if (latLng) {
                onSelectCoordinates(latLng.lat, latLng.lng);
                onReverseGeocode(latLng.lat, latLng.lng);
              }
            }}
            style={{ width: '100%', height: '100%' }}
          >
            <MapCameraSync center={cameraCenter} />
            {latitude !== null && longitude !== null && (
              <AdvancedMarker position={{ lat: latitude, lng: longitude }}>
                <Pin background="#5b21b6" borderColor="#3b0764" glyphColor="#ffffff" />
              </AdvancedMarker>
            )}
          </Map>
          <div className="absolute bottom-2.5 left-2.5 bg-white/95 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-700 shadow-xs flex items-center gap-1.5 pointer-events-none">
            <LocateFixed className="w-3.5 h-3.5 text-violet-700" aria-hidden="true" />
            <span>
              {lang === 'ta'
                ? 'இடத்தைத் துல்லியமாகக் குறிக்க வரைபடத்தில் தட்டவும்'
                : 'Tap anywhere on the map to move the pin'}
            </span>
          </div>
        </div>
      </div>
    </MapsStatusGuard>
  );
}

function HotspotCircles({
  wards,
}: {
  wards: Array<{ ward: string; openCount: number; avgLat: number | null; avgLng: number | null }>;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) return;
    const circles: google.maps.Circle[] = [];

    for (const w of wards) {
      if (w.avgLat === null || w.avgLng === null || w.openCount === 0) continue;
      const isHot = w.openCount >= 2;
      const circle = new google.maps.Circle({
        map,
        center: { lat: w.avgLat, lng: w.avgLng },
        radius: 380 + w.openCount * 140,
        strokeColor: isHot ? '#ea580c' : '#6d28d9',
        strokeOpacity: 0.7,
        strokeWeight: 1.5,
        fillColor: isHot ? '#f97316' : '#7c3aed',
        fillOpacity: isHot ? 0.16 : 0.09,
        clickable: false,
      });
      circles.push(circle);
    }

    return () => {
      for (const c of circles) c.setMap(null);
    };
  }, [map, wards]);

  return null;
}

function ComplaintPinMarker({
  complaint,
  selected,
  onSelect,
}: {
  complaint: Complaint;
  selected: boolean;
  onSelect: (c: Complaint, marker: google.maps.marker.AdvancedMarkerElement) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  if (complaint.latitude === null || complaint.longitude === null) return null;

  const pinBg =
    complaint.priority === 'critical'
      ? '#dc2626'
      : complaint.priority === 'high'
        ? '#ea580c'
        : complaint.status === 'resolved'
          ? '#16a34a'
          : '#5b21b6';

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: complaint.latitude, lng: complaint.longitude }}
      zIndex={selected ? 50 : complaint.priority === 'critical' ? 30 : 10}
      onClick={() => {
        if (marker) onSelect(complaint, marker);
      }}
    >
      <Pin
        background={pinBg}
        borderColor={selected ? '#18181b' : '#ffffff'}
        glyphColor="#ffffff"
        scale={selected ? 1.2 : 1.0}
      />
    </AdvancedMarker>
  );
}

export function AdminHotspotMap({
  apiKey,
  lang,
  complaints,
  wards,
  focusCenter,
  onInspectComplaint,
}: {
  apiKey: string;
  lang: Language;
  complaints: Complaint[];
  wards: Array<{ ward: string; openCount: number; avgLat: number | null; avgLng: number | null }>;
  focusCenter?: { lat: number; lng: number } | null;
  onInspectComplaint: (complaint: Complaint) => void;
}) {
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);
  const [selectedMarker, setSelectedMarker] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  const geoComplaints = complaints.filter((c) => c.latitude !== null && c.longitude !== null);

  if (!apiKey) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-6 text-center">
        <MapPin className="w-8 h-8 text-violet-700 mx-auto mb-2" aria-hidden="true" />
        <p className="text-sm font-semibold text-zinc-900 mb-1">
          {lang === 'ta' ? 'வரைபட API விசை கட்டமைக்கப்படவில்லை' : 'Interactive Map Key Not Configured'}
        </p>
        <p className="text-xs text-zinc-600 max-w-md mx-auto">
          {lang === 'ta'
            ? 'வலது பக்கப் பட்டியலில் வார்டு வாரியான புகார் விவரங்களைப் பார்க்கலாம்.'
            : 'Use the ward hotspot table beside this panel to inspect locations and coordinates.'}
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey} language={lang} region="IN" libraries={['marker']}>
      <MapsStatusGuard
        fallback={
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-6 text-center text-sm text-zinc-700">
            Map tiles could not be loaded right now. Use the ward hotspot list to inspect and filter complaints.
          </div>
        }
      >
        <div className="rounded-xl overflow-hidden border border-zinc-200 bg-zinc-100 h-[380px] sm:h-[460px] lg:h-[520px] relative">
          <Map
            mapId="DEMO_MAP_ID"
            defaultCenter={DEFAULT_CENTER}
            defaultZoom={12}
            gestureHandling="greedy"
            streetViewControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={() => {
              setSelectedComplaint(null);
              setSelectedMarker(null);
            }}
            style={{ width: '100%', height: '100%' }}
          >
            {focusCenter && <MapCameraSync center={focusCenter} zoom={14} />}
            <HotspotCircles wards={wards} />
            {geoComplaints.map((c) => (
              <ComplaintPinMarker
                key={c.id}
                complaint={c}
                selected={selectedComplaint?.id === c.id}
                onSelect={(item, markerEl) => {
                  setSelectedComplaint(item);
                  setSelectedMarker(markerEl);
                }}
              />
            ))}

            {selectedComplaint && selectedMarker && (
              <InfoWindow
                anchor={selectedMarker}
                onCloseClick={() => {
                  setSelectedComplaint(null);
                  setSelectedMarker(null);
                }}
              >
                <div className="max-w-[240px] p-1 text-zinc-900">
                  <div className="text-[11px] font-mono text-zinc-500 mb-0.5">
                    {selectedComplaint.id} · {PRIORITY_LABELS[lang][selectedComplaint.priority]}
                  </div>
                  <div className="text-sm font-semibold leading-snug mb-1">{selectedComplaint.title}</div>
                  <div className="text-xs text-zinc-600 mb-2">
                    {CATEGORY_LABELS[lang][selectedComplaint.category]} ·{' '}
                    {STATUS_LABELS[lang][selectedComplaint.status]}
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectComplaint(selectedComplaint)}
                    className="w-full px-3 py-1.5 text-xs font-medium text-white bg-violet-700 hover:bg-violet-800 rounded-md transition-colors"
                  >
                    {lang === 'ta' ? 'புகாரை ஆய்வு செய்க' : 'Inspect & Update'}
                  </button>
                </div>
              </InfoWindow>
            )}
          </Map>
        </div>
      </MapsStatusGuard>
    </APIProvider>
  );
}
