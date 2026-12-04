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
import { listingsApi, unitLabel, whatsappLink } from "@/lib/listingsApi";

export default function ListingDetail() {
  const { id = "" } = useParams();
  const { user, loading: sessionLoading } = useSession();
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
            <ArrowLeft className="w-4 h-4" /> Back to marketplace
          </Link>

          {listing.isLoading || sessionLoading ? (
            <Skeleton className="h-96 w-full rounded-xl" />
          ) : listing.isError || !l ? (
            <div className="rounded-xl border border-border p-10 text-center">
              <p className="text-foreground font-medium">This listing isn't available.</p>
              <p className="text-sm text-muted-foreground mt-1">It may have been removed by the seller.</p>
            </div>
          ) : (
            <article className="grid md:grid-cols-2 gap-8">
              <ListingPhoto listing={l} size="full" className="w-full aspect-square rounded-xl" />

              <div className="space-y-5">
                <div className="flex flex-wrap gap-2">
                  {l.isSample && <Badge className="bg-foreground/80 text-background hover:bg-foreground/80">Sample</Badge>}
                  <Badge variant="secondary">{l.category}</Badge>
                  {l.organic && <Badge className="bg-accent text-accent-foreground hover:bg-accent">Organic</Badge>}
                  {l.status === "sold" && <Badge variant="destructive">Sold</Badge>}
                </div>
                <div>
                  <h1 className="font-display text-3xl font-bold text-foreground">
                    {l.commodity}
                    {l.variety && <span className="text-muted-foreground font-normal"> · {l.variety}</span>}
                  </h1>
                  <p className="text-muted-foreground mt-2 flex items-center gap-1">
                    <MapPin className="w-4 h-4" /> {l.district}, {l.state} · posted {postedAgo(l.createdAt).toLowerCase()}
                  </p>
                </div>
                <div className="rounded-xl bg-primary/5 p-4">
                  <p className="text-3xl font-bold text-foreground">
                    {formatRupees(l.price)}
                    <span className="text-base font-normal text-muted-foreground"> / {unitLabel(l.unit)}</span>
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {l.quantity.toLocaleString("en-IN")} {unitLabel(l.unit)} available
                  </p>
                </div>
                {l.description && <p className="text-foreground whitespace-pre-line">{l.description}</p>}

                <div className="border-t border-border pt-5 space-y-3">
                  {l.isSample ? (
                    <p className="flex gap-2 text-sm text-muted-foreground">
                      <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      This is a sample listing that shows how the marketplace works. It has no real seller.
                    </p>
                  ) : l.mine ? (
                    <p className="text-sm text-muted-foreground">
                      This is your listing. Manage it from{" "}
                      <Link to="/marketplace" className="text-primary underline underline-offset-4">
                        Your listings
                      </Link>
                      .
                    </p>
                  ) : l.status === "sold" ? (
                    <p className="text-sm text-muted-foreground">The seller has marked this as sold.</p>
                  ) : l.phone ? (
                    <>
                      <p className="text-sm text-muted-foreground">Seller: {l.sellerName}</p>
                      <div className="grid grid-cols-2 gap-3">
                        <Button asChild size="lg">
                          <a href={`tel:+91${l.phone}`}>
                            <Phone className="w-4 h-4" /> Call
                          </a>
                        </Button>
                        <Button asChild size="lg" variant="outline">
                          <a href={whatsappLink(l.phone, l)} target="_blank" rel="noopener noreferrer">
                            <MessageCircle className="w-4 h-4" /> WhatsApp
                          </a>
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Check the produce and agree on price and delivery with the seller before you pay.
                      </p>
                    </>
                  ) : user ? null : (
                    <Button asChild size="lg" className="w-full">
                      <Link to={loginPath(`/marketplace/${l.id}`)}>Log in to contact the seller</Link>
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
