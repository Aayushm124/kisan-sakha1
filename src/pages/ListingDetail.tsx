import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Info, MapPin, MessageCircle, Phone } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ListingPhoto } from "@/components/marketplace/ListingCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "@/hooks/useSession";
import { loginPath } from "@/lib/authRedirect";
import { formatRupees, postedAgo } from "@/lib/format";
import { listingsApi, whatsappLink } from "@/lib/listingsApi";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

export default function ListingDetail() {
  const { id = "" } = useParams();
  const { user, loading: sessionLoading } = useSession();
  const { t, locale } = useI18n();
  const names = useNames();
  const listing = useQuery({
    // Refetch when the user signs in, so the phone number appears.
    queryKey: ["listings", "detail", id, user?.id ?? "anon"],
    queryFn: () => listingsApi.get(id),
    enabled: !sessionLoading,
  });
  const l = listing.data;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="pt-24 md:pt-28 pb-16">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-5xl">
          <Link to="/marketplace" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-6">
            <ArrowLeft className="w-4 h-4" /> {t("market.detail.back")}
          </Link>

          {listing.isLoading || sessionLoading ? (
            <Skeleton className="h-96 w-full rounded-xl" />
          ) : listing.isError || !l ? (
            <div className="rounded-xl border border-border p-10 text-center">
              <p className="text-foreground font-medium">{t("market.detail.unavailable")}</p>
              <p className="text-sm text-muted-foreground mt-1">{t("market.detail.removed")}</p>
            </div>
          ) : (
            <article className="grid md:grid-cols-2 gap-8">
              <ListingPhoto listing={l} size="full" className="w-full aspect-square rounded-xl" />

              <div className="space-y-5">
                <div className="flex flex-wrap gap-2">
                  {l.isSample && (
                    <Badge className="bg-foreground/80 text-background hover:bg-foreground/80">{t("market.card.sample")}</Badge>
                  )}
                  <Badge variant="secondary">{t(`market.categories.${l.category}`)}</Badge>
                  {l.organic && <Badge className="bg-accent text-accent-foreground hover:bg-accent">{t("market.card.organic")}</Badge>}
                  {l.status === "sold" && <Badge variant="destructive">{t("market.card.sold")}</Badge>}
                </div>
                <div>
                  <h1 className="font-display text-3xl font-bold text-foreground">
                    {names.crop(l.commodity)}
                    {l.variety && <span className="text-muted-foreground font-normal"> · {l.variety}</span>}
                  </h1>
                  <p className="text-muted-foreground mt-2 flex items-center gap-1">
                    <MapPin className="w-4 h-4" /> {l.district}, {names.state(l.state)} ·{" "}
                    {t("market.detail.posted", { when: postedAgo(l.createdAt).toLowerCase() })}
                  </p>
                </div>
                <div className="rounded-xl bg-primary/5 p-4">
                  <p className="text-3xl font-bold text-foreground">
                    {formatRupees(l.price)}
                    <span className="text-base font-normal text-muted-foreground"> / {t(`market.units.${l.unit}`)}</span>
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t("market.card.available", { quantity: l.quantity.toLocaleString(locale), unit: t(`market.units.${l.unit}`) })}
                  </p>
                </div>
                {l.description && <p className="text-foreground whitespace-pre-line">{l.description}</p>}

                <div className="border-t border-border pt-5 space-y-3">
                  {l.isSample ? (
                    <p className="flex gap-2 text-sm text-muted-foreground">
                      <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      {t("market.detail.sampleNote")}
                    </p>
                  ) : l.mine ? (
                    <p className="text-sm text-muted-foreground">
                      {t("market.detail.yoursStart")}{" "}
                      <Link to="/marketplace" className="text-primary underline underline-offset-4">
                        {t("market.detail.yoursLink")}
                      </Link>
                      .
                    </p>
                  ) : l.status === "sold" ? (
                    <p className="text-sm text-muted-foreground">{t("market.detail.soldNote")}</p>
                  ) : l.phone ? (
                    <>
                      <p className="text-sm text-muted-foreground">{t("market.detail.seller", { name: l.sellerName })}</p>
                      <div className="grid grid-cols-2 gap-3">
                        <Button asChild size="lg">
                          <a href={`tel:+91${l.phone}`}>
                            <Phone className="w-4 h-4" /> {t("market.detail.call")}
                          </a>
                        </Button>
                        <Button asChild size="lg" variant="outline">
                          <a href={whatsappLink(l.phone, l)} target="_blank" rel="noopener noreferrer">
                            <MessageCircle className="w-4 h-4" /> {t("market.detail.whatsapp")}
                          </a>
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {t("market.detail.safety")}
                      </p>
                    </>
                  ) : user ? null : (
                    <Button asChild size="lg" className="w-full">
                      <Link to={loginPath(`/marketplace/${l.id}`)}>{t("market.detail.login")}</Link>
                    </Button>
                  )}
                </div>
              </div>
            </article>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
