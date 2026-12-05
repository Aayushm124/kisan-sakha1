import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CloudSun, MapPin } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LocationPicker, type ChosenPlace } from "@/components/weather/LocationPicker";
import { CurrentConditions, DailyForecast, FarmAdvice } from "@/components/weather/ForecastView";
import { placeLabel, weatherApi } from "@/lib/weatherApi";

const STORAGE_KEY = "kisan:weather-place";

function loadPlace(): ChosenPlace | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as ChosenPlace | null;
    return saved && typeof saved.latitude === "number" && typeof saved.longitude === "number" ? saved : null;
  } catch {
    return null;
  }
}

function savePlace(place: ChosenPlace) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(place));
  } catch {
    // Not remembered when storage is blocked; the page still works.
  }
}

/** The district picked on Mandi Prices, if any, as a first guess at where the farmer is. */
function mandiDistrict() {
  try {
    const district = localStorage.getItem("kisan:district");
    return district && district !== "all" ? { district, state: localStorage.getItem("kisan:state") } : null;
  } catch {
    return null;
  }
}

export default function Weather() {
  const [place, setPlace] = useState<ChosenPlace | null>(loadPlace);
  const [guessing, setGuessing] = useState(() => !loadPlace() && Boolean(mandiDistrict()));

  // First visit: start from the district chosen on Mandi Prices.
  useEffect(() => {
    if (!guessing) return;
    const guess = mandiDistrict()!;
    const controller = new AbortController();
    weatherApi
      .places(guess.district, controller.signal)
      .then((places) => {
        const match = places.find((p) => p.state === guess.state) ?? places[0];
        if (match) setPlace({ label: placeLabel(match), latitude: match.latitude, longitude: match.longitude });
      })
      .catch(() => {})
      .finally(() => setGuessing(false));
    return () => controller.abort();
  }, [guessing]);

  const choose = (next: ChosenPlace) => {
    setPlace(next);
    savePlace(next);
  };

  const forecast = useQuery({
    queryKey: ["forecast", place?.latitude.toFixed(2), place?.longitude.toFixed(2)],
    queryFn: ({ signal }) => weatherApi.forecast(place!.latitude, place!.longitude, signal),
    enabled: Boolean(place),
    staleTime: 10 * 60_000,
  });

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <section className="pt-28 pb-8 md:pt-32 bg-gradient-to-b from-sky/10 to-background">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky/10 text-sky text-sm font-medium">
            <CloudSun className="w-4 h-4" /> Weather & farm advice
          </div>
          <h1 className="font-display text-3xl md:text-5xl font-bold text-foreground mt-4">Weather for your farm</h1>
          <p className="text-muted-foreground mt-3 max-w-2xl">
            A 7-day forecast for your village or town, with plain advice on when to spray, irrigate and protect your
            crops.
          </p>
        </div>
      </section>

      <section className="pb-16">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <LocationPicker current={place} onChoose={choose} />

          {!place && !guessing ? (
            <div className="text-center py-16 text-muted-foreground">
              <MapPin className="w-10 h-10 mx-auto mb-3 text-primary" />
              <p>Search for your village or town above, or use your location, to see the forecast.</p>
            </div>
          ) : forecast.isError ? (
            <div className="flex flex-col items-center text-center py-12 gap-3">
              <AlertCircle className="w-8 h-8 text-destructive" />
              <p className="text-muted-foreground">{forecast.error.message}</p>
              <Button variant="outline" onClick={() => forecast.refetch()}>Try again</Button>
            </div>
          ) : !forecast.data ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6" aria-busy="true">
              <Skeleton className="h-72" />
              <Skeleton className="h-72 lg:col-span-2" />
              <Skeleton className="h-40 lg:col-span-3" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <CurrentConditions forecast={forecast.data} />
                <div className="lg:col-span-2">
                  <FarmAdvice forecast={forecast.data} />
                </div>
              </div>
              <DailyForecast forecast={forecast.data} />
            </>
          )}

          <p className="text-xs text-muted-foreground">
            Weather data by{" "}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline">
              Open-Meteo.com
            </a>{" "}
            (CC BY 4.0). Forecasts can be wrong, especially more than 3 days ahead.
          </p>
        </div>
      </section>
      <Footer />
    </div>
  );
}
