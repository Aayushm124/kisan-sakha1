import { useMemo } from "react";
import { TrendingUp } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { useMandiTrend } from "@/hooks/useMandi";
import { formatDate, formatRupees } from "@/lib/format";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

const DAYS = 7;
const LINE_COLOURS = ["hsl(145, 45%, 28%)", "hsl(38, 75%, 55%)", "hsl(200, 55%, 45%)", "hsl(25, 35%, 35%)"];

interface PriceTrendChartProps {
  state: string;
  selectedDistrict: string;
  selectedCrop: string;
}

export function PriceTrendChart({ state, selectedDistrict, selectedCrop }: PriceTrendChartProps) {
  const { t } = useI18n();
  const names = useNames();
  const { data, isLoading, isError } = useMandiTrend({
    state,
    district: selectedDistrict,
    commodity: selectedCrop,
    days: DAYS,
  });

  // The API returns one row per (date, commodity); Recharts wants one row per date.
  const chartData = useMemo(() => {
    const byDate = new Map<string, Record<string, string | number>>();
    for (const point of data?.points ?? []) {
      const row = byDate.get(point.date) ?? { date: point.date };
      row[point.commodity] = point.avgModalPrice;
      byDate.set(point.date, row);
    }
    return [...byDate.values()];
  }, [data]);

  const commodities = data?.commodities ?? [];

  return (
    <div className="bg-card rounded-xl shadow-card border border-border p-4 md:p-6 h-full">
      <div className="flex items-center gap-2 mb-6">
        <TrendingUp className="w-5 h-5 text-primary" />
        <h3 className="font-display text-lg font-semibold text-foreground">{t("mandi.trend.title", { days: DAYS })}</h3>
      </div>

      <div className="h-[300px]">
        {isLoading ? (
          <Skeleton className="h-full w-full" />
        ) : isError ? (
          <p className="h-full flex items-center justify-center text-sm text-muted-foreground">
            {t("mandi.trend.loadFailed")}
          </p>
        ) : chartData.length === 0 ? (
          <p className="h-full flex items-center justify-center text-sm text-muted-foreground">
            {t("mandi.trend.none")}
          </p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(45, 20%, 85%)" />
              <XAxis
                dataKey="date"
                tick={{ fill: "hsl(140, 15%, 40%)", fontSize: 12 }}
                axisLine={{ stroke: "hsl(45, 20%, 85%)" }}
                tickFormatter={(date: string) => formatDate(date, { day: "numeric", month: "short" })}
              />
              <YAxis
                tick={{ fill: "hsl(140, 15%, 40%)", fontSize: 12 }}
                axisLine={{ stroke: "hsl(45, 20%, 85%)" }}
                tickFormatter={(value: number) => formatRupees(value)}
                width={70}
                domain={["auto", "auto"]}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "hsl(0, 0%, 100%)",
                  border: "1px solid hsl(45, 20%, 85%)",
                  borderRadius: "0.5rem",
                  boxShadow: "0 4px 20px -4px hsl(145, 45%, 28%, 0.15)",
                }}
                labelStyle={{ color: "hsl(140, 25%, 15%)", fontWeight: 600 }}
                labelFormatter={(date: string) => formatDate(date)}
                formatter={(value: number, name: string) => [t("mandi.trend.perQuintal", { price: formatRupees(value) }), names.crop(name)]}
              />
              <Legend
                formatter={(value: string) => <span className="text-sm text-muted-foreground">{names.crop(value)}</span>}
              />
              {commodities.map((commodity, index) => (
                <Line
                  key={commodity}
                  type="monotone"
                  dataKey={commodity}
                  stroke={LINE_COLOURS[index % LINE_COLOURS.length]}
                  strokeWidth={2}
                  dot={{ fill: LINE_COLOURS[index % LINE_COLOURS.length], r: 3 }}
                  activeDot={{ r: 5 }}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-border">
        <p className="text-xs text-muted-foreground text-center">
          {selectedDistrict === "all"
            ? t("mandi.trend.footerAll", { state: names.state(state) })
            : t("mandi.trend.footerDistrict", { district: selectedDistrict })}
        </p>
      </div>
    </div>
  );
}
