import { Link } from "react-router-dom";
import { MapPin, Wheat, Carrot, Apple, Bean, Sprout, Flame, Package } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatRupees, postedAgo } from "@/lib/format";
import { listingsApi, type Category, type Listing } from "@/lib/listingsApi";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

const CATEGORY_ICON: Record<Category, typeof Wheat> = {
  Grains: Wheat,
  Pulses: Bean,
  Oilseeds: Sprout,
  Vegetables: Carrot,
  Fruits: Apple,
  Spices: Flame,
  Other: Package,
};

export function ListingPhoto({ listing, size, className }: { listing: Listing; size: "full" | "thumb"; className: string }) {
  const { t } = useI18n();
  const names = useNames();
  if (listing.hasPhoto) {
    return (
      <img
        src={listingsApi.imageUrl(listing.id, size)}
        alt={t("market.card.forSale", { crop: names.crop(listing.commodity) })}
        loading="lazy"
        className={`object-cover bg-muted ${className}`}
      />
    );
  }
  const Icon = CATEGORY_ICON[listing.category];
  return (
    <div className={`flex items-center justify-center bg-primary/5 ${className}`} aria-hidden>
      <Icon className="w-12 h-12 text-primary/40" />
    </div>
  );
}

export function ListingCard({ listing }: { listing: Listing }) {
  const { t, locale } = useI18n();
  const names = useNames();
  const unit = t(`market.units.${listing.unit}`);
  return (
    <Link
      to={`/marketplace/${listing.id}`}
      className="group bg-card rounded-xl shadow-card border border-border overflow-hidden flex flex-col hover:shadow-lg transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative">
        <ListingPhoto listing={listing} size="thumb" className="w-full aspect-[4/3]" />
        <div className="absolute top-2 left-2 flex gap-1.5">
          {listing.isSample && (
            <Badge className="bg-foreground/80 text-background hover:bg-foreground/80">{t("market.card.sample")}</Badge>
          )}
          {listing.organic && <Badge className="bg-accent text-accent-foreground hover:bg-accent">{t("market.card.organic")}</Badge>}
          {listing.status === "sold" && <Badge variant="destructive">{t("market.card.sold")}</Badge>}
        </div>
      </div>
      <div className="p-4 flex-1 flex flex-col gap-1">
        <p className="text-xs text-muted-foreground">{t(`market.categories.${listing.category}`)}</p>
        <h3 className="font-semibold text-foreground leading-tight">
          {names.crop(listing.commodity)}
          {listing.variety && <span className="font-normal text-muted-foreground"> · {listing.variety}</span>}
        </h3>
        <p className="text-lg font-bold text-foreground mt-1">
          {formatRupees(listing.price)}
          <span className="text-sm font-normal text-muted-foreground"> / {unit}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          {t("market.card.available", { quantity: listing.quantity.toLocaleString(locale), unit })}
        </p>
        <p className="text-xs text-muted-foreground mt-auto pt-2 flex items-center gap-1">
          <MapPin className="w-3 h-3 shrink-0" />
          <span className="truncate">
            {listing.district}, {names.state(listing.state)}
          </span>
          <span className="ml-auto shrink-0">{postedAgo(listing.createdAt)}</span>
        </p>
      </div>
    </Link>
  );
}
