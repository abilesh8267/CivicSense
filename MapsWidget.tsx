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
import { ChevronDown, LocateFixed, MapPin, Search, X } from 'lucide-react';
import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS } from '../i18n/translations';
import type { Complaint, Language } from '../types';
import { DEFAULT_CENTER } from '../types';

export interface ReverseGeocodeDetails {
  locationName?: string;
  formattedAddress?: string;
  wardHint?: string | null;
}

interface PlaceSearchItem {
  key: string;
  placeId?: string;
  name: string;
  address: string;
  lat?: number;
  lng?: number;
  wardHint?: string | null;
  prediction?: google.maps.places.PlacePrediction;
}

type AnyAddressComponent =
  | google.maps.GeocoderAddressComponent
  | google.maps.places.AddressComponent;

function getComponentLongName(comp: AnyAddressComponent): string {
  if ('longText' in comp) {
    return (comp.longText ?? '').trim();
  }
  if ('long_name' in comp) {
    return (comp.long_name ?? '').trim();
  }
  return '';
}

function extractAddressDetails(
  components: AnyAddressComponent[] | undefined,
  formattedAddress?: string | null,
  explicitDisplayName?: string | null
): { locationName: string; formattedAddress: string; wardHint: string | null } {
  const list = components ?? [];
  const findComponent = (types: string[]): string => {
    for (const type of types) {
      const match = list.find((c) => c.types?.includes(type));
      if (match) {
        const val = getComponentLongName(match);
        if (val) return val;
      }
    }
    return '';
  };

  // Detect explicit ward component if provided by Google Geocoding/Places
  const explicitWardComp = list.find((c) => /\bward\b/i.test(getComponentLongName(c)));
  const wardHint =
    (explicitWardComp ? getComponentLongName(explicitWardComp) : '') ||
    findComponent([
      'sublocality_level_1',
      'sublocality_level_2',
      'sublocality',
      'neighborhood',
      'administrative_area_level_3',
      'locality',
    ]) ||
    null;

  const cleanFormatted = (formattedAddress ?? '').trim();
  const cleanDisplay = (explicitDisplayName ?? '').trim();

  const locationName =
    cleanDisplay ||
    findComponent([
      'point_of_interest',
      'establishment',
      'premise',
      'subpremise',
      'route',
      'sublocality_level_2',
      'sublocality_level_1',
      'neighborhood',
      'locality',
    ]) ||
    cleanFormatted.split(',')[0]?.trim() ||
    '';

  return {
    locationName,
    formattedAddress: cleanFormatted || cleanDisplay,
    wardHint,
  };
}

function normalizePlaceDedupeKey(name: string, address: string, placeId?: string): string {
  if (placeId) return `pid:${placeId}`;
  const n = name.toLowerCase().replace(/\s+/g, ' ').trim();
  const a = address.toLowerCase().replace(/\s+/g, ' ').trim();
  return `txt:${n}|${a}`;
}

function checkQuotaError(err: unknown): void {
  const msg = String(err ?? '');
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

function usePlaceSearch({
  inputValue,
  enabled,
  language,
  viewportBounds,
  cameraCenter,
}: {
  inputValue: string;
  enabled: boolean;
  language: Language;
  viewportBounds: google.maps.LatLngBounds | null;
  cameraCenter: { lat: number; lng: number };
}) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [results, setResults] = useState<PlaceSearchItem[]>([]);
  const [visibleLimit, setVisibleLimit] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [expandedDone, setExpandedDone] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const runSearch = useCallback(
    async (trimmedQuery: string, bounds: google.maps.LatLngBounds | null, isLoadMore: boolean) => {
      if (!placesLib || trimmedQuery.length < 2) {
        return;
      }

      const { AutocompleteSessionToken, AutocompleteSuggestion, Place } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      const textSearchPromise =
        typeof Place?.searchByText === 'function'
          ? Place.searchByText({
              textQuery: trimmedQuery,
              fields: ['id', 'displayName', 'formattedAddress', 'location', 'addressComponents'],
              maxResultCount: 20,
              language,
              ...(isLoadMore
                ? {
                    locationBias: {
                      center: cameraCenter,
                      radius: 50000,
                    },
                  }
                : bounds
                  ? { locationBias: bounds }
                  : {
                      locationBias: {
                        center: cameraCenter,
                        radius: 25000,
                      },
                    }),
            }).catch((err: unknown) => {
              checkQuotaError(err);
              return { places: [] as google.maps.places.Place[] };
            })
          : Promise.resolve({ places: [] as google.maps.places.Place[] });

      const autocompletePromise =
        !isLoadMore && trimmedQuery.length >= 2 && typeof AutocompleteSuggestion?.fetchAutocompleteSuggestions === 'function'
          ? AutocompleteSuggestion.fetchAutocompleteSuggestions({
              input: trimmedQuery,
              sessionToken: sessionTokenRef.current ?? undefined,
              language,
              ...(bounds ? { locationBias: bounds } : {}),
            }).catch((err: unknown) => {
              checkQuotaError(err);
              return { suggestions: [] as google.maps.places.AutocompleteSuggestion[] };
            })
          : Promise.resolve({ suggestions: [] as google.maps.places.AutocompleteSuggestion[] });

      const [textRes, autoRes] = await Promise.all([textSearchPromise, autocompletePromise]);

      const merged = new globalThis.Map<string, PlaceSearchItem>();
      const seenLabels = new Set<string>();

      for (const p of textRes.places ?? []) {
        if (!p.location) continue;
        const details = extractAddressDetails(p.addressComponents, p.formattedAddress, p.displayName);
        const name = details.locationName || p.displayName || p.formattedAddress || 'Selected Place';
        const address = details.formattedAddress || name;
        const dedupeKey = normalizePlaceDedupeKey(name, address, p.id);
        const labelKey = `${name.toLowerCase()}|${address.toLowerCase()}`;
        if (merged.has(dedupeKey) || seenLabels.has(labelKey)) continue;
        seenLabels.add(labelKey);
        merged.set(dedupeKey, {
          key: dedupeKey,
          placeId: p.id,
          name,
          address,
          lat: p.location.lat(),
          lng: p.location.lng(),
          wardHint: details.wardHint,
        });
      }

      for (const s of autoRes.suggestions ?? []) {
        const pred = s.placePrediction;
        if (!pred) continue;
        const mainText = pred.mainText?.text || pred.text.text || '';
        const secondaryText = pred.secondaryText?.text || '';
        const fullText = pred.text.text || mainText;
        const address = secondaryText ? `${mainText}, ${secondaryText}` : fullText;
        const dedupeKey = normalizePlaceDedupeKey(mainText, address, pred.placeId);
        const labelKey = `${mainText.toLowerCase()}|${address.toLowerCase()}`;
        if (merged.has(dedupeKey) || seenLabels.has(labelKey)) continue;
        seenLabels.add(labelKey);
        merged.set(dedupeKey, {
          key: dedupeKey,
          placeId: pred.placeId,
          name: mainText || fullText,
          address,
          prediction: pred,
        });
      }

      return Array.from(merged.values());
    },
    [placesLib, language, cameraCenter]
  );

  useEffect(() => {
    if (!enabled || !placesLib) return;
    const trimmed = inputValue.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setVisibleLimit(10);
      setExpandedDone(false);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setExpandedDone(false);

    const timer = window.setTimeout(() => {
      void runSearch(trimmed, viewportBounds, false).then((items) => {
        if (cancelled) return;
        setResults(items ?? []);
        setVisibleLimit(10);
        setIsLoading(false);
      });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, placesLib, inputValue, viewportBounds, runSearch]);

  const loadMore = useCallback(async () => {
    const trimmed = inputValue.trim();
    if (!placesLib || trimmed.length < 2 || isLoadingMore) return;

    if (visibleLimit < results.length) {
      setVisibleLimit((prev) => prev + 10);
      return;
    }

    if (expandedDone) return;

    setIsLoadingMore(true);
    try {
      const broaderItems = (await runSearch(trimmed, null, true)) ?? [];
      setResults((prev) => {
        const nextMap = new globalThis.Map<string, PlaceSearchItem>();
        const seen = new Set<string>();
        for (const item of prev) {
          nextMap.set(item.key, item);
          seen.add(`${item.name.toLowerCase()}|${item.address.toLowerCase()}`);
        }
        for (const item of broaderItems) {
          const lk = `${item.name.toLowerCase()}|${item.address.toLowerCase()}`;
          if (!nextMap.has(item.key) && !seen.has(lk)) {
            nextMap.set(item.key, item);
            seen.add(lk);
          }
        }
        return Array.from(nextMap.values());
      });
      setVisibleLimit((prev) => prev + 20);
      setExpandedDone(true);
    } finally {
      setIsLoadingMore(false);
    }
  }, [inputValue, placesLib, isLoadingMore, visibleLimit, results.length, expandedDone, runSearch]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    setResults([]);
    setDropdownOpen(false);
    setVisibleLimit(10);
    setExpandedDone(false);
  }, []);

  return {
    placesLib,
    results,
    visibleResults: results.slice(0, visibleLimit),
    hasMore: visibleLimit < results.length || (!expandedDone && results.length > 0),
    isLoading,
    isLoadingMore,
    dropdownOpen,
    setDropdownOpen,
    loadMore,
    resetSession,
  };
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
  loadMoreLabel,
  loadingMoreLabel,
  placesFoundSuffix,
  onSelectCoordinates,
  onReverseGeocode,
}: {
  apiKey: string;
  lang: Language;
  latitude: number | null;
  longitude: number | null;
  searchPlaceholder: string;
  searchLabel: string;
  loadMoreLabel?: string;
  loadingMoreLabel?: string;
  placesFoundSuffix?: string;
  onSelectCoordinates: (lat: number, lng: number) => void;
  onReverseGeocode: (lat: number, lng: number, details?: ReverseGeocodeDetails) => void;
}) {
  const [query, setQuery] = useState('');
  const [cameraState, setCameraState] = useState<{
    center: { lat: number; lng: number };
    zoom?: number;
  }>({
    center: {
      lat: latitude ?? DEFAULT_CENTER.lat,
      lng: longitude ?? DEFAULT_CENTER.lng,
    },
  });

  useEffect(() => {
    if (latitude !== null && longitude !== null) {
      setCameraState({
        center: { lat: latitude, lng: longitude },
        zoom: 16,
      });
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
    <APIProvider apiKey={apiKey} language={lang} region="IN" libraries={['marker', 'places', 'geocoding']}>
      <LocationPickerInner
        lang={lang}
        latitude={latitude}
        longitude={longitude}
        cameraCenter={cameraState.center}
        cameraZoom={cameraState.zoom}
        query={query}
        setQuery={setQuery}
        searchPlaceholder={searchPlaceholder}
        searchLabel={searchLabel}
        loadMoreLabel={loadMoreLabel}
        loadingMoreLabel={loadingMoreLabel}
        placesFoundSuffix={placesFoundSuffix}
        onSelectCoordinates={(lat, lng) => {
          setCameraState({ center: { lat, lng }, zoom: 16 });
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
  cameraZoom,
  query,
  setQuery,
  searchPlaceholder,
  searchLabel,
  loadMoreLabel,
  loadingMoreLabel,
  placesFoundSuffix,
  onSelectCoordinates,
  onReverseGeocode,
}: {
  lang: Language;
  latitude: number | null;
  longitude: number | null;
  cameraCenter: { lat: number; lng: number };
  cameraZoom?: number;
  query: string;
  setQuery: (val: string) => void;
  searchPlaceholder: string;
  searchLabel: string;
  loadMoreLabel?: string;
  loadingMoreLabel?: string;
  placesFoundSuffix?: string;
  onSelectCoordinates: (lat: number, lng: number) => void;
  onReverseGeocode: (lat: number, lng: number, details?: ReverseGeocodeDetails) => void;
}) {
  const geocodingLib = useMapsLibrary('geocoding');
  const [viewportBounds, setViewportBounds] = useState<google.maps.LatLngBounds | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  const {
    placesLib,
    results,
    visibleResults,
    hasMore,
    isLoading,
    isLoadingMore,
    dropdownOpen,
    setDropdownOpen,
    loadMore,
    resetSession,
  } = usePlaceSearch({
    inputValue: query,
    enabled: true,
    language: lang,
    viewportBounds,
    cameraCenter,
  });

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [setDropdownOpen]);

  const reverseGeocodePoint = useCallback(
    async (lat: number, lng: number) => {
      if (geocodingLib?.Geocoder) {
        try {
          const geocoder = new geocodingLib.Geocoder();
          const res = await geocoder.geocode({ location: { lat, lng } });
          const first = res.results?.[0];
          if (first?.formatted_address) {
            const details = extractAddressDetails(first.address_components, first.formatted_address);
            onReverseGeocode(lat, lng, details);
            return;
          }
        } catch (err) {
          checkQuotaError(err);
        }
      }
      onReverseGeocode(lat, lng);
    },
    [geocodingLib, onReverseGeocode]
  );

  const handleSelectItem = async (item: PlaceSearchItem) => {
    try {
      if (typeof item.lat === 'number' && typeof item.lng === 'number') {
        onSelectCoordinates(item.lat, item.lng);
        onReverseGeocode(item.lat, item.lng, {
          locationName: item.name,
          formattedAddress: item.address,
          wardHint: item.wardHint ?? null,
        });
        setQuery(item.name || item.address);
        setDropdownOpen(false);
        return;
      }

      if (placesLib && item.prediction) {
        const place = item.prediction.toPlace();
        await place.fetchFields({
          fields: ['location', 'formattedAddress', 'displayName', 'addressComponents'],
        });
        resetSession();
        if (place.location) {
          const lat = place.location.lat();
          const lng = place.location.lng();
          const details = extractAddressDetails(
            place.addressComponents,
            place.formattedAddress,
            place.displayName || item.name
          );
          onSelectCoordinates(lat, lng);
          onReverseGeocode(lat, lng, details);
          setQuery(details.locationName || details.formattedAddress || item.name);
        }
      }
    } catch (err) {
      checkQuotaError(err);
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
        <div className="relative" ref={searchContainerRef}>
          <label htmlFor="place-search-input" className="block text-sm font-medium text-zinc-800 mb-1.5">
            {searchLabel}
          </label>
          <div className="relative">
            <Search
              className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="place-search-input"
              type="text"
              value={query}
              onFocus={() => {
                if (query.trim().length >= 2) setDropdownOpen(true);
              }}
              onChange={(e) => {
                const val = e.target.value;
                setQuery(val);
                setDropdownOpen(val.trim().length >= 2);
              }}
              placeholder={searchPlaceholder}
              className="w-full pl-10 pr-16 py-2.5 text-sm bg-white border border-zinc-300 rounded-lg focus:border-violet-700 min-h-[44px]"
              autoComplete="off"
            />
            {isLoading ? (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400">...</span>
            ) : query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  resetSession();
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 rounded"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {dropdownOpen && query.trim().length >= 2 && (visibleResults.length > 0 || !isLoading) && (
            <div
              className="absolute z-30 mt-1 w-full bg-white border border-zinc-200 rounded-xl shadow-lg max-h-80 overflow-y-auto"
              role="listbox"
            >
              {visibleResults.length > 0 ? (
                <>
                  <div className="px-3.5 py-2 bg-zinc-50 border-b border-zinc-100 text-[11px] font-medium text-zinc-500 flex items-center justify-between">
                    <span>
                      {results.length} {placesFoundSuffix || (lang === 'ta' ? 'இடங்கள் கிடைத்தன' : 'places found')}
                    </span>
                    <span>
                      {lang === 'ta' ? 'வரைபடத்தை நகர்த்திப் பிற பகுதிகளையும் தேடலாம்' : 'Pan map to search nearby areas'}
                    </span>
                  </div>
                  <ul className="divide-y divide-zinc-100">
                    {visibleResults.map((item) => (
                      <li key={item.key}>
                        <button
                          type="button"
                          onClick={() => void handleSelectItem(item)}
                          className="w-full text-left px-3.5 py-2.5 text-sm text-zinc-800 hover:bg-violet-50 flex items-start gap-2.5"
                        >
                          <MapPin className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" aria-hidden="true" />
                          <div className="min-w-0">
                            <div className="font-medium text-zinc-900 truncate">{item.name}</div>
                            {item.address && item.address !== item.name && (
                              <div className="text-xs text-zinc-500 line-clamp-2">{item.address}</div>
                            )}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {hasMore && (
                    <div className="p-2 border-t border-zinc-100 bg-zinc-50">
                      <button
                        type="button"
                        disabled={isLoadingMore}
                        onClick={() => void loadMore()}
                        className="w-full py-2 px-3 text-xs font-semibold text-violet-800 bg-white hover:bg-violet-50 border border-violet-200 rounded-lg inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {isLoadingMore
                            ? loadingMoreLabel || (lang === 'ta' ? 'மேலும் இடங்கள் தேடப்படுகின்றன...' : 'Loading more places...')
                            : loadMoreLabel || (lang === 'ta' ? 'மேலும் இடங்களை ஏற்றவும்' : 'Load More Places')}
                        </span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="px-4 py-3 text-xs text-zinc-500">
                  {lang === 'ta'
                    ? 'பொருந்தும் இடங்கள் இல்லை. வேறு தெரு அல்லது பகுதியைத் தேடவும்.'
                    : 'No matching places found. Try another street, landmark, or area.'}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl overflow-hidden border border-zinc-200 bg-zinc-100 h-[280px] sm:h-[320px] relative">
          <Map
            mapId="DEMO_MAP_ID"
            defaultCenter={cameraCenter}
            defaultZoom={cameraZoom ?? 14}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onIdle={(ev) => {
              const bounds = ev.map.getBounds() ?? null;
              if (bounds && dropdownOpen && query.trim().length >= 2) {
                setViewportBounds(bounds);
              }
            }}
            onClick={(ev) => {
              const latLng = ev.detail?.latLng;
              if (latLng) {
                onSelectCoordinates(latLng.lat, latLng.lng);
                void reverseGeocodePoint(latLng.lat, latLng.lng);
              }
            }}
            style={{ width: '100%', height: '100%' }}
          >
            <MapCameraSync center={cameraCenter} zoom={cameraZoom} />
            {latitude !== null && longitude !== null && (
              <AdvancedMarker
                position={{ lat: latitude, lng: longitude }}
                draggable={true}
                onDragEnd={(ev) => {
                  const lat = ev.latLng?.lat();
                  const lng = ev.latLng?.lng();
                  if (typeof lat === 'number' && typeof lng === 'number') {
                    onSelectCoordinates(lat, lng);
                    void reverseGeocodePoint(lat, lng);
                  }
                }}
              >
                <Pin background="#5b21b6" borderColor="#3b0764" glyphColor="#ffffff" />
              </AdvancedMarker>
            )}
          </Map>
          <div className="absolute bottom-2.5 left-2.5 bg-white/95 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-700 shadow-xs flex items-center gap-1.5 pointer-events-none">
            <LocateFixed className="w-3.5 h-3.5 text-violet-700" aria-hidden="true" />
            <span>
              {lang === 'ta'
                ? 'வரைபடத்தில் தட்டவும் அல்லது முள்ளை இழுத்து இடத்தை மாற்றவும்'
                : 'Tap map or drag pin to set exact location'}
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
