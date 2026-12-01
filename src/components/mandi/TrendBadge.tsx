import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { formatPct, trendOf } from "@/lib/format";

const colour = {
  up: "text-accent",
  down: "text-destructive",
  neutral: "text-muted-foreground",
} as const;

/** Arrow plus signed percentage; a dash when there is nothing to compare against. */
export function TrendBadge({ changePct }: { changePct: number | null }) {
  const trend = trendOf(changePct);
  const Icon = trend === "up" ? TrendingUp : trend === "down" ? TrendingDown : Minus;
  return (
    <span className={`inline-flex items-center gap-1 font-medium ${colour[trend]}`}>
      <Icon className="w-4 h-4" aria-hidden />
      <span>{changePct === null ? "—" : formatPct(changePct)}</span>
    </span>
  );
}
