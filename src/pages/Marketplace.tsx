import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { AlertCircle, Plus, Search } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MarketplaceHero } from "@/components/marketplace/MarketplaceHero";
import { ListingCard } from "@/components/marketplace/ListingCard";
import { MyListings } from "@/components/marketplace/MyListings";
import { SellDialog } from "@/components/marketplace/SellDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useSession } from "@/hooks/useSession";
import { loginPath } from "@/lib/authRedirect";
import { CATEGORIES, listingsApi, type BrowseParams } from "@/lib/listingsApi";
import { DEFAULT_STATE } from "@/lib/mandiApi";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

const PAGE = 12;

export default function Marketplace() {
  const { user } = useSession();
  const navigate = useNavigate();
  const { t, errorText } = useI18n();
  const names = useNames();
  const [selling, setSelling] = useState(false);
  const [category, setCategory] = useState("all");
  const [state, setState] = useState("all");
  const [sort, setSort] = useState<BrowseParams["sort"]>("newest");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);

  const facets = useQuery({ queryKey: ["listings", "facets"], queryFn: listingsApi.facets });
  const listings = useInfiniteQuery({
    queryKey: ["listings", "browse", { category, state, sort, search: debounced }],
    queryFn: ({ pageParam }) =>
      listingsApi.browse({ category, state, sort, search: debounced, limit: PAGE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const items = listings.data?.pages.flatMap((p) => p.items) ?? [];
  const total = listings.data?.pages[0]?.total ?? 0;

  const startSelling = () => (user ? setSelling(true) : navigate(loginPath("/marketplace")));

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MarketplaceHero />

      <section className="py-10 md:py-14">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col md:flex-row gap-3 md:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                className="pl-10 bg-card"
                placeholder={t("market.browse.search")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={t("market.browse.searchLabel")}
                maxLength={80}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 md:flex">
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="md:w-40 bg-card" aria-label={t("market.browse.category")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("market.browse.allCategories")}</SelectItem>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(`market.categories.${c}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={state} onValueChange={setState}>
                <SelectTrigger className="md:w-44 bg-card" aria-label={t("market.browse.state")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("market.browse.allStates")}</SelectItem>
                  {(facets.data?.states ?? []).map((s) => (
                    <SelectItem key={s} value={s}>
                      {names.state(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={sort} onValueChange={(v) => setSort(v as BrowseParams["sort"])}>
                <SelectTrigger className="col-span-2 md:col-span-1 md:w-40 bg-card" aria-label={t("market.browse.sort")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">{t("market.browse.newest")}</SelectItem>
                  <SelectItem value="price_asc">{t("market.browse.priceAsc")}</SelectItem>
                  <SelectItem value="price_desc">{t("market.browse.priceDesc")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button onClick={startSelling} className="md:ml-2">
              <Plus className="w-4 h-4" /> {t("market.browse.sell")}
            </Button>
          </div>

          {user && <MyListings userId={user.id} />}

          {listings.isError && (
            <div className="flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4" role="alert">
              <AlertCircle className="w-5 h-5 text-destructive shrink-0" />
              <p className="text-sm">{t("market.browse.loadFailed", { message: errorText(listings.error) })}</p>
            </div>
          )}

          {listings.isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-72 rounded-xl" />
              ))}
            </div>
          ) : items.length === 0 && !listings.isError ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center">
              <p className="text-muted-foreground">{t("market.browse.empty")}</p>
              <Button className="mt-4" onClick={startSelling}>
                {t("market.browse.sell")}
              </Button>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {t("market.browse.count", { count: total })}
                {items.some((l) => l.isSample) && <> · {t("market.browse.sampleNote")}</>}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {items.map((listing) => (
                  <ListingCard key={listing.id} listing={listing} />
                ))}
              </div>
              {listings.hasNextPage && (
                <div className="text-center">
                  <Button variant="outline" onClick={() => listings.fetchNextPage()} disabled={listings.isFetchingNextPage}>
                    {listings.isFetchingNextPage ? t("market.browse.loadingMore") : t("market.browse.showMore")}
                  </Button>
                </div>
              )}
            </>
          )}

          {!user && (
            <p className="text-sm text-muted-foreground text-center">
              {t("market.browse.haveProduce")}{" "}
              <Link to={loginPath("/marketplace")} className="text-primary underline underline-offset-4">
                {t("market.browse.logIn")}
              </Link>{" "}
              {t("market.browse.toPost")}
            </p>
          )}
        </div>
      </section>

      <SellDialog open={selling} onOpenChange={setSelling} defaultState={DEFAULT_STATE} />
      <Footer />
    </div>
  );
}
