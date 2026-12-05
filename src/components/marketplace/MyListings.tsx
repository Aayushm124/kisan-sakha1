import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { formatRupees, postedAgo } from "@/lib/format";
import { listingsApi, type Listing } from "@/lib/listingsApi";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";
import { ListingPhoto } from "./ListingCard";

export function MyListings({ userId }: { userId: string }) {
  const { toast } = useToast();
  const { t, errorText } = useI18n();
  const names = useNames();
  const queryClient = useQueryClient();
  const mine = useQuery({ queryKey: ["listings", "mine", userId], queryFn: listingsApi.mine });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["listings"] });
  const onError = (error: Error) =>
    toast({ title: t("market.mine.updateFailed"), description: errorText(error), variant: "destructive" });

  const setStatus = useMutation({
    mutationFn: (l: Listing) => listingsApi.update(l.id, { status: l.status === "sold" ? "available" : "sold" }),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: (l: Listing) => listingsApi.remove(l.id),
    onSuccess: () => {
      refresh();
      toast({ title: t("market.mine.deleted") });
    },
    onError,
  });

  if (mine.isLoading) return <Skeleton className="h-24 w-full rounded-xl" />;
  if (!mine.data?.length) return null;

  return (
    <section className="bg-card rounded-xl shadow-card border border-border p-4 md:p-6">
      <h2 className="font-display text-lg font-semibold text-foreground mb-3">{t("market.mine.title")}</h2>
      <ul className="divide-y divide-border">
        {mine.data.map((listing) => (
          <li key={listing.id} className="flex items-center gap-3 py-3">
            <ListingPhoto listing={listing} size="thumb" className="w-14 h-14 rounded-md shrink-0" />
            <Link to={`/marketplace/${listing.id}`} className="flex-1 min-w-0 hover:underline">
              <p className="font-medium text-foreground truncate">
                {names.crop(listing.commodity)}
                {listing.variety && ` · ${listing.variety}`}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatRupees(listing.price)}/{t(`market.units.${listing.unit}`)} · {postedAgo(listing.createdAt)}
              </p>
            </Link>
            {listing.status === "sold" && <Badge variant="secondary">{t("market.card.sold")}</Badge>}
            <Button variant="outline" size="sm" onClick={() => setStatus.mutate(listing)} disabled={setStatus.isPending}>
              {listing.status === "sold" ? t("market.mine.markAvailable") : t("market.mine.markSold")}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("market.mine.delete", { crop: names.crop(listing.commodity) })}
              onClick={() => {
                if (window.confirm(t("market.mine.confirm", { crop: names.crop(listing.commodity) }))) remove.mutate(listing);
              }}
            >
              <Trash2 className="w-4 h-4 text-muted-foreground" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
