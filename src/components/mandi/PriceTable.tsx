import { useEffect, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMandiPrices } from "@/hooks/useMandi";
import { formatDate, formatRupees } from "@/lib/format";
import { TrendBadge } from "./TrendBadge";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

const PAGE_SIZE = 15;

interface PriceTableProps {
  state: string;
  selectedDistrict: string;
  selectedCrop: string;
  search: string;
}

export function PriceTable({ state, selectedDistrict, selectedCrop, search }: PriceTableProps) {
  const [page, setPage] = useState(0);
  const { t, errorText } = useI18n();
  const names = useNames();

  // A new filter means a new result set; start again from its first page.
  useEffect(() => setPage(0), [state, selectedDistrict, selectedCrop, search]);

  const { data, isLoading, isError, error, isFetching, refetch } = useMandiPrices({
    state,
    district: selectedDistrict,
    commodity: selectedCrop,
    search,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const firstRow = total ? page * PAGE_SIZE + 1 : 0;
  const lastRow = Math.min(total, (page + 1) * PAGE_SIZE);

  return (
    <div className="bg-card rounded-xl shadow-card border border-border overflow-hidden">
      <div className="p-4 md:p-6 border-b border-border">
        <h3 className="font-display text-xl font-semibold text-foreground">
          {data?.date ? t("mandi.table.titleOn", { date: formatDate(data.date) }) : t("mandi.table.title")}
        </h3>
        <p className="text-sm text-muted-foreground mt-1">
          {t("mandi.table.subtitle")}
        </p>
      </div>

      <div className={`overflow-x-auto transition-opacity ${isFetching && !isLoading ? "opacity-60" : ""}`}>
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="font-semibold">{t("mandi.table.crop")}</TableHead>
              <TableHead className="font-semibold">{t("mandi.table.mandi")}</TableHead>
              <TableHead className="font-semibold text-right">{t("mandi.table.min")}</TableHead>
              <TableHead className="font-semibold text-right">{t("mandi.table.max")}</TableHead>
              <TableHead className="font-semibold text-right">{t("mandi.table.modal")}</TableHead>
              <TableHead className="font-semibold text-right">{t("mandi.table.change")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading &&
              Array.from({ length: 6 }, (_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 6 }, (_, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}

            {isError && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center">
                  <div className="flex flex-col items-center gap-3 text-muted-foreground">
                    <AlertCircle className="w-6 h-6 text-destructive" />
                    <p>{t("mandi.table.loadFailed", { message: errorText(error) })}</p>
                    <Button variant="outline" size="sm" onClick={() => refetch()}>
                      {t("common.actions.tryAgain")}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            )}

            {data?.items.map((item) => (
              <TableRow key={item.id} className="hover:bg-muted/30">
                <TableCell>
                  <Badge variant="secondary" className="bg-primary/10 text-primary font-medium">
                    {names.crop(item.commodity)}
                  </Badge>
                  {item.variety && <p className="text-xs text-muted-foreground mt-1">{item.variety}</p>}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3 h-3 text-muted-foreground shrink-0" />
                    <div>
                      <p className="font-medium text-foreground">{item.market}</p>
                      <p className="text-xs text-muted-foreground">{item.district}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-right font-medium text-muted-foreground">
                  {formatRupees(item.minPrice)}
                </TableCell>
                <TableCell className="text-right font-medium text-muted-foreground">
                  {formatRupees(item.maxPrice)}
                </TableCell>
                <TableCell className="text-right font-bold text-foreground">
                  {formatRupees(item.modalPrice)}
                </TableCell>
                <TableCell className="text-right">
                  <TrendBadge changePct={item.changePct} />
                </TableCell>
              </TableRow>
            ))}

            {data && data.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                  {data.date ? t("mandi.table.noMatch") : t("mandi.table.none")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-4 p-4 border-t border-border text-sm text-muted-foreground">
          <span>
            {t("mandi.table.range", { first: firstRow, last: lastRow, total })}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => p - 1)}
              disabled={page === 0 || isFetching}
            >
              <ChevronLeft className="w-4 h-4" /> {t("mandi.table.previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= pageCount - 1 || isFetching}
            >
              {t("mandi.table.next")} <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
