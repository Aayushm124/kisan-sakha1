import { motion } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";
import { useMandiSummary } from "@/hooks/useMandi";
import { formatRupees, timeAgo } from "@/lib/format";
import { TrendBadge } from "./TrendBadge";

export function MandiStats({ state, district }: { state: string; district: string }) {
  const { data, isLoading, isError } = useMandiSummary({ state, district });

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[116px] rounded-xl" />
        ))}
      </div>
    );
  }

  if (isError || !data || data.cards.length === 0) {
    return (
      <div className="bg-card rounded-xl p-5 shadow-card border border-border text-sm text-muted-foreground text-center">
        {isError ? "Price summary is unavailable right now." : "No prices have been collected yet."}
      </div>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {data.cards.map((card, index) => (
          <motion.div
            key={card.commodity}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: index * 0.1 }}
            className="bg-card rounded-xl p-5 shadow-card border border-border"
          >
            <p className="text-sm text-muted-foreground mb-1">Avg. {card.commodity} Price</p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-foreground">{formatRupees(card.avgModalPrice)}</span>
              <span className="text-xs text-muted-foreground">/quintal</span>
            </div>
            <div className="flex items-center gap-1 mt-2 text-sm">
              <TrendBadge changePct={card.changePct} />
              <span className="text-xs text-muted-foreground">vs previous 7 days</span>
            </div>
          </motion.div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground mt-3 text-right">
        {data.markets} {data.markets === 1 ? "mandi" : "mandis"} · {data.commodities}{" "}
        {data.commodities === 1 ? "crop" : "crops"} reported
        {data.lastUpdatedAt && ` · Updated ${timeAgo(data.lastUpdatedAt)}`}
      </p>
    </div>
  );
}
