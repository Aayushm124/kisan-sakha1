import { useEffect, useMemo, useState } from "react";
import { Trophy, MapPin } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useBestMandis, useMandiFilters } from "@/hooks/useMandi";
import { formatDate, formatRupees } from "@/lib/format";
import { TrendBadge } from "./TrendBadge";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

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
  const { t } = useI18n();
  const names = useNames();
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
  const varietyLabel = (v: string) => (v === "all" ? t("mandi.best.allVarieties") : v || t("mandi.best.unspecified"));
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
            <h3 className="font-display text-lg font-semibold text-foreground">{t("mandi.best.title")}</h3>
            <p className="text-xs text-muted-foreground">
              {t("mandi.best.subtitle", { state: names.state(state) })}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select value={commodity} onValueChange={setChosen} disabled={!commodities.length}>
            <SelectTrigger className="sm:w-44 bg-background" aria-label={t("mandi.best.cropLabel")}>
              <SelectValue placeholder={t("mandi.best.chooseCrop")} />
            </SelectTrigger>
            <SelectContent>
              {commodities.map((c) => (
                <SelectItem key={c} value={c}>
                  {names.crop(c)}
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
            <SelectTrigger className="sm:w-44 bg-background" aria-label={t("mandi.best.variety")}>
              <SelectValue placeholder={t("mandi.best.variety")} />
            </SelectTrigger>
            <SelectContent>
              {data?.varieties.map((v) => (
                <SelectItem key={v.variety || "__none__"} value={v.variety || "__none__"}>
                  {varietyLabel(v.variety)} ({v.markets})
                </SelectItem>
              ))}
              <SelectItem value="all">{t("mandi.best.allAveraged")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading && <Skeleton className="h-64 w-full" />}
      {isError && <p className="text-sm text-muted-foreground">{t("mandi.best.loadFailed")}</p>}
      {data && !data.items.length && (
        <p className="text-sm text-muted-foreground">{t("mandi.best.none", { crop: names.crop(commodity) })}</p>
      )}

      {best && (
        <div className="space-y-4">
          <div className="rounded-lg bg-primary/5 p-4 text-sm">
            <p className="text-foreground">
              {t("mandi.best.highest", {
                market: best.market,
                district: best.district,
                price: formatRupees(best.modalPrice),
                count: data.markets,
                average: formatRupees(data.stateAverage ?? 0),
              })}
            </p>
            {district !== "all" &&
              (mine ? (
                gap > 0 ? (
                  <p className="text-muted-foreground mt-1">
                    {t("mandi.best.gap", {
                      gap: formatRupees(gap),
                      district,
                      market: mine.market,
                      price: formatRupees(mine.modalPrice),
                    })}
                  </p>
                ) : (
                  <p className="text-muted-foreground mt-1">{t("mandi.best.yours")}</p>
                )
              ) : (
                <p className="text-muted-foreground mt-1">{t("mandi.best.noneInDistrict", { district, crop: names.crop(commodity) })}</p>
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
                      {isMine && ` · ${t("mandi.best.yourDistrict")}`} · {formatDate(item.date, { day: "numeric", month: "short" })}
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
              ? t("mandi.best.noteAll")
              : t("mandi.best.noteOne", { variety: varietyLabel(data.variety ?? "") })}{" "}
            {t("mandi.best.noteEnd")}
          </p>
        </div>
      )}
    </section>
  );
}
