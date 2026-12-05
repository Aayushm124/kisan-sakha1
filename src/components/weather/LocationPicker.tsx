import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Crosshair, Loader2, MapPin, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { placeLabel, weatherApi, type Place } from "@/lib/weatherApi";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

/** Label stored for "use my location", shown in the site language. */
export const YOUR_LOCATION = "__my_location__";

export interface ChosenPlace {
  label: string;
  latitude: number;
  longitude: number;
}

interface LocationPickerProps {
  current: ChosenPlace | null;
  onChoose: (place: ChosenPlace) => void;
}

export function LocationPicker({ current, onChoose }: LocationPickerProps) {
  const { t, errorText } = useI18n();
  const names = useNames();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState("");
  const debounced = useDebouncedValue(query.trim(), 300);
  const boxRef = useRef<HTMLDivElement>(null);

  const search = useQuery({
    queryKey: ["weather-places", debounced.toLowerCase()],
    queryFn: ({ signal }) => weatherApi.places(debounced, signal),
    enabled: debounced.length >= 2,
    staleTime: 86_400_000,
  });

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const choose = (place: Place) => {
    onChoose({ label: placeLabel(place), latitude: place.latitude, longitude: place.longitude });
    setQuery("");
    setOpen(false);
  };

  const useMyLocation = () => {
    if (!("geolocation" in navigator)) {
      setLocateError(t("weather.picker.noGeo"));
      return;
    }
    setLocating(true);
    setLocateError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        // Stored as a marker, so the label follows the language.
        onChoose({ label: YOUR_LOCATION, latitude: position.coords.latitude, longitude: position.coords.longitude });
      },
      (error) => {
        setLocating(false);
        setLocateError(error.code === error.PERMISSION_DENIED ? t("weather.picker.blocked") : t("weather.picker.failed"));
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
    );
  };

  const places = search.data ?? [];

  return (
    <div className="bg-card rounded-xl shadow-card border border-border p-4 md:p-5">
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex items-center gap-2 min-w-0 md:flex-1">
          <MapPin className="w-5 h-5 text-primary shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t("weather.picker.for")}</p>
            <p className="font-semibold text-foreground truncate">
              {!current ? t("weather.picker.choose") : current.label === YOUR_LOCATION || current.label === "Your location" ? t("weather.picker.yourLocation") : current.label}
            </p>
          </div>
        </div>

        <div ref={boxRef} className="relative md:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder={t("weather.picker.search")}
            className="pl-9 bg-background"
            aria-label={t("weather.picker.searchLabel")}
            role="combobox"
            aria-expanded={open && debounced.length >= 2}
          />
          {open && debounced.length >= 2 && (
            <div className="absolute z-20 mt-1 w-full bg-popover border border-border rounded-lg shadow-lg overflow-hidden" role="listbox">
              {search.isFetching && !places.length ? (
                <p className="px-3 py-2 text-sm text-muted-foreground flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> {t("weather.picker.searching")}
                </p>
              ) : search.isError ? (
                <p className="px-3 py-2 text-sm text-destructive">{errorText(search.error)}</p>
              ) : places.length ? (
                places.map((place) => (
                  <button
                    key={place.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => choose(place)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-muted focus:bg-muted focus:outline-none"
                  >
                    <span className="font-medium text-foreground">{place.name}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      {[place.district !== place.name ? place.district : null, place.state ? names.state(place.state) : null]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </button>
                ))
              ) : (
                <p className="px-3 py-2 text-sm text-muted-foreground">{t("weather.picker.noMatch", { query: debounced })}</p>
              )}
            </div>
          )}
        </div>

        <Button variant="outline" onClick={useMyLocation} disabled={locating} className="shrink-0">
          {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
          {t("weather.picker.myLocation")}
        </Button>
      </div>
      {locateError && <p className="text-sm text-destructive mt-2">{locateError}</p>}
    </div>
  );
}
