import { useEffect, useMemo, useState } from "react";
import { Trophy, MapPin } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useBestMandis, useMandiFilters } from "@/hooks/useMandi";
import { formatDate, formatRupees } from "@/lib/format";
import { TrendBadge } from "./TrendBadge";

const PREFERRED_CROPS = ["Soyabean", "Wheat", "Gram", "Paddy(Common)", "Maize", "Cotton", "Onion"];

interface BestMandiProps {
  state: string;
  /** The farmer's district from the page filters ("all" if none). */
  district: string;
  /** The crop from the page filters ("all" if none); used as the starting crop. */
  crop: string;
}

export function BestMandi({ state, district, crop }: BestMandiProps) {
  const { data: filters } = useMandiFilters(state);
  const [chosen, setChosen] = useState("");
  // Empty = let the server pick the most-reported variety.
  const [variety, setVariety] = useState("");
  useEffect(() => setChosen(""), [state]);

  const commodities = useMemo(() => filters?.commodities ?? [], [filters]);
  const commodity =
    chosen ||
    (crop !== "all" ? crop : (PREFERRED_CROPS.find((c) => commodities.includes(c)) ?? commodities[0] ?? ""));

  useEffect(() => setVariety(""), [state, commodity]);

  const { data, isLoading, isError } = useBestMandis({ state, commodity, district, variety: variety || undefined });
  const varietyLabel = (v: string) => (v === "all" ? "All varieties" : v || "Unspecified variety");
  const shownVariety = data?.variety ?? variety;
  const best = data?.items[0];
  const mine = data?.bestInDistrict;
  const gap = best && mine && best.market !== mine.market ? best.modalPrice - mine.modalPrice : 0;

  return (
    <section className="bg-card rounded-xl shadow-card border border-border p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-primary" />
          <div>
            <h3 className="font-display text-lg font-semibold text-foreground">Best mandi to sell at</h3>
            <p className="text-xs text-muted-foreground">
              Each mandi's latest price in the last 7 days, {state}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select value={commodity} onValueChange={setChosen} disabled={!commodities.length}>
            <SelectTrigger className="sm:w-44 bg-background" aria-label="Crop to sell">
              <SelectValue placeholder="Choose crop" />
            </SelectTrigger>
            <SelectContent>
              {commodities.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            // Radix Select cannot hold an empty value, so the unspecified variety travels as a placeholder key.
            value={shownVariety === "" ? "__none__" : (shownVariety ?? undefined)}
            onValueChange={(v) => setVariety(v === "__none__" ? "" : v)}
            disabled={!data?.varieties.length}
          >
            <SelectTrigger className="sm:w-44 bg-background" aria-label="Variety">
              <SelectValue placeholder="Variety" />
            </SelectTrigger>
            <SelectContent>
              {data?.varieties.map((v) => (
                <SelectItem key={v.variety || "__none__"} value={v.variety || "__none__"}>
                  {varietyLabel(v.variety)} ({v.markets})
                </SelectItem>
              ))}
              <SelectItem value="all">All varieties, averaged</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading && <Skeleton className="h-64 w-full" />}
      {isError && <p className="text-sm text-muted-foreground">Couldn't load the ranking.</p>}
      {data && !data.items.length && (
        <p className="text-sm text-muted-foreground">No mandi reported {commodity} in the last 7 days.</p>
      )}

      {best && (
        <div className="space-y-4">
          <div className="rounded-lg bg-primary/5 p-4 text-sm">
            <p className="text-foreground">
              Highest: <strong>{best.market}</strong> ({best.district}) at{" "}
              <strong>{formatRupees(best.modalPrice)}</strong>/quintal. State average across {data.markets} mandis:{" "}
              {formatRupees(data.stateAverage ?? 0)}.
            </p>
            {district !== "all" &&
              (mine ? (
                gap > 0 ? (
                  <p className="text-muted-foreground mt-1">
                    That's {formatRupees(gap)}/quintal more than the best in {district} ({mine.market},{" "}
                    {formatRupees(mine.modalPrice)}). Weigh it against transport costs.
                  </p>
                ) : (
                  <p className="text-muted-foreground mt-1">The best price in the state is in your district.</p>
                )
              ) : (
                <p className="text-muted-foreground mt-1">No mandi in {district} reported {commodity} recently.</p>
              ))}
          </div>

          <ol className="divide-y divide-border">
            {data.items.map((item, index) => {
              const isMine = district !== "all" && item.district.toLowerCase() === district.toLowerCase();
              return (
                <li
                  key={`${item.market}|${item.district}`}
                  className={`flex items-center gap-3 py-2.5 ${isMine ? "bg-secondary/10 -mx-2 px-2 rounded-md" : ""}`}
                >
                  <span className="w-6 text-sm font-semibold text-muted-foreground tabular-nums">{index + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-foreground truncate">{item.market}</p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {item.district}
                      {isMine && " · your district"} · {formatDate(item.date, { day: "numeric", month: "short" })}
                    </p>
                  </div>
                  <span className="font-bold text-foreground tabular-nums">{formatRupees(item.modalPrice)}</span>
                  <span className="w-20 text-right text-sm">
                    <TrendBadge changePct={item.changePct} />
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="text-xs text-muted-foreground">
            {data.variety === "all"
              ? "All varieties averaged per mandi, so premium varieties pull prices up."
              : `Comparing ${varietyLabel(data.variety ?? "")} only, so prices are like for like.`}{" "}
            Modal price in ₹/quintal; change is against that mandi's previous report.
          </p>
        </div>
      )}
    </section>
  );
}
