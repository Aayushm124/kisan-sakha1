import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, LineChart as LineChartIcon } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useMandiFilters, useMandiForecast } from "@/hooks/useMandi";
import { formatDate, formatRupees } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PriceOutlook as Outlook } from "@/lib/mandiApi";

const PREFERRED_CROPS = ["Soyabean", "Wheat", "Gram", "Paddy(Common)", "Maize", "Mustard", "Onion"];
const HISTORY_SHOWN = 30;

interface PriceOutlookProps {
  state: string;
  /** The crop from the page filters ("all" if none); used as the starting crop. */
  crop: string;
}

const short = (date: string) => formatDate(date, { day: "numeric", month: "short" });

function Headline({ outlook }: { outlook: Outlook }) {
  const pct = Math.abs(outlook.changePct).toFixed(1);
  const { icon: Icon, text, tone } =
    outlook.direction === "up"
      ? { icon: ArrowUpRight, text: `Likely to rise about ${pct}%`, tone: "text-primary bg-primary/10" }
      : outlook.direction === "down"
        ? { icon: ArrowDownRight, text: `Likely to fall about ${pct}%`, tone: "text-destructive bg-destructive/10" }
        : { icon: ArrowRight, text: "Likely to stay about the same", tone: "text-muted-foreground bg-muted" };
  const end = outlook.forecast[outlook.forecast.length - 1]!;
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
      <span className={cn("inline-flex items-center gap-2 rounded-lg px-3 py-2 font-semibold", tone)}>
        <Icon className="w-5 h-5" /> {text}
      </span>
      <p className="text-sm text-muted-foreground">
        Around <strong className="text-foreground">{formatRupees(end.price)}</strong>/quintal by {short(end.date)}, most
        likely between {formatRupees(end.low)} and {formatRupees(end.high)}.
      </p>
    </div>
  );
}

const CONFIDENCE: Record<Outlook["confidence"], { label: string; className: string }> = {
  high: { label: "High confidence", className: "bg-primary/10 text-primary" },
  medium: { label: "Medium confidence", className: "bg-secondary/20 text-secondary-foreground" },
  low: { label: "Low confidence", className: "bg-muted text-muted-foreground" },
};

export function PriceOutlook({ state, crop }: PriceOutlookProps) {
  const { data: filters } = useMandiFilters(state);
  const [chosen, setChosen] = useState("");
  const [variety, setVariety] = useState("");
  useEffect(() => setChosen(""), [state]);

  const commodities = useMemo(() => filters?.commodities ?? [], [filters]);
  const commodity =
    chosen ||
    (crop !== "all" ? crop : (PREFERRED_CROPS.find((c) => commodities.includes(c)) ?? commodities[0] ?? ""));
  useEffect(() => setVariety(""), [state, commodity]);

  const { data, isLoading, isError } = useMandiForecast({ state, commodity, variety: variety || undefined });
  const outlook = data?.outlook ?? null;

  const chartData = useMemo(() => {
    if (!data) return [];
    const rows: { date: string; price?: number; forecast?: number; range?: [number, number] }[] = data.history
      .slice(-HISTORY_SHOWN)
      .map((p) => ({ date: p.date, price: p.price }));
    if (outlook && rows.length) {
      // Start the dashed line at the last real price so the two lines join.
      const last = rows[rows.length - 1]!;
      last.forecast = last.price;
      last.range = [last.price!, last.price!];
      for (const p of outlook.forecast) rows.push({ date: p.date, forecast: p.price, range: [p.low, p.high] });
    }
    return rows;
  }, [data, outlook]);

  const shownVariety = data?.variety ?? variety;
  const varietyLabel = (v: string) => (v === "all" ? "All varieties" : v || "Unspecified variety");

  return (
    <section className="bg-card rounded-xl shadow-card border border-border p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <LineChartIcon className="w-5 h-5 text-primary" />
          <div>
            <h3 className="font-display text-lg font-semibold text-foreground">Price outlook: next 7 days</h3>
            <p className="text-xs text-muted-foreground">Typical price across mandis in {state}, from its recent history</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select value={commodity} onValueChange={setChosen} disabled={!commodities.length}>
            <SelectTrigger className="sm:w-44 bg-background" aria-label="Crop for outlook">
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
            value={shownVariety === "" ? "__none__" : (shownVariety ?? undefined)}
            onValueChange={(v) => setVariety(v === "__none__" ? "" : v)}
            disabled={!data?.varieties.length}
          >
            <SelectTrigger className="sm:w-44 bg-background" aria-label="Variety for outlook">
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

      {isLoading ? (
        <Skeleton className="h-80 w-full" />
      ) : isError ? (
        <p className="text-sm text-muted-foreground">Couldn't load the outlook.</p>
      ) : !data?.history.length ? (
        <p className="text-sm text-muted-foreground">No prices for {commodity} in {state} recently.</p>
      ) : (
        <div className="space-y-4">
          {outlook ? (
            <Headline outlook={outlook} />
          ) : (
            <p className="text-sm text-muted-foreground rounded-lg bg-muted/60 p-3">
              Not enough price history for an outlook yet: it needs {data.minDays} days of reports and has{" "}
              {data.history.length}. It will appear as more days come in.
            </p>
          )}

          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(45, 20%, 85%)" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "hsl(140, 15%, 40%)", fontSize: 12 }}
                  axisLine={{ stroke: "hsl(45, 20%, 85%)" }}
                  tickFormatter={short}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fill: "hsl(140, 15%, 40%)", fontSize: 12 }}
                  axisLine={{ stroke: "hsl(45, 20%, 85%)" }}
                  tickFormatter={(value: number) => formatRupees(value)}
                  width={70}
                  domain={["auto", "auto"]}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: "hsl(0, 0%, 100%)", border: "1px solid hsl(45, 20%, 85%)", borderRadius: "0.5rem" }}
                  labelFormatter={(date: string) => formatDate(date)}
                  formatter={(value: number | [number, number], name: string) =>
                    Array.isArray(value)
                      ? [`${formatRupees(value[0])} – ${formatRupees(value[1])}`, "Likely range"]
                      : [`${formatRupees(value)} / qtl`, name]
                  }
                />
                <Area dataKey="range" name="Likely range" stroke="none" fill="hsl(38, 75%, 55%)" fillOpacity={0.2} isAnimationActive={false} />
                <Line dataKey="price" name="Price" stroke="hsl(145, 45%, 28%)" strokeWidth={2} dot={false} connectNulls />
                <Line dataKey="forecast" name="Outlook" stroke="hsl(38, 75%, 45%)" strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {outlook && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className={cn("rounded-full px-2 py-0.5 font-medium", CONFIDENCE[outlook.confidence].className)}>
                {CONFIDENCE[outlook.confidence].label}
              </span>
              {outlook.backtest ? (
                <span>
                  Tested on the last {outlook.backtest.samples} days: off by {outlook.backtest.mape}% on average (guessing
                  "no change" was off by {outlook.backtest.naiveMape}%). Based on {data.history.length} days of prices.
                </span>
              ) : (
                <span>Only {data.history.length} days of prices so far, too few to test how accurate this is.</span>
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            This only looks at past prices. Rain, arrivals at the mandi, MSP and export rules can change prices quickly,
            so use it as a guide, not a promise.
          </p>
        </div>
      )}
    </section>
  );
}
