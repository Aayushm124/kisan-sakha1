import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useMandiFilters } from "@/hooks/useMandi";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/hooks/use-toast";
import { alertsApi, type PriceAlert } from "@/lib/alertsApi";
import { loginPath } from "@/lib/authRedirect";
import { formatDate, formatRupees } from "@/lib/format";
import { useI18n, type I18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

interface PriceAlertsProps {
  state: string;
  district: string;
  crop: string;
}

function describer(t: I18n["t"], names: ReturnType<typeof useNames>) {
  return (alert: PriceAlert) => {
    const state = names.state(alert.state);
    const place = alert.district ? `${alert.district}, ${state}` : state;
    const vars = { crop: names.crop(alert.commodity), price: formatRupees(alert.targetPrice), place };
    return alert.direction === "above" ? t("mandi.alerts.describeAbove", vars) : t("mandi.alerts.describeBelow", vars);
  };
}

export function PriceAlerts({ state, district, crop }: PriceAlertsProps) {
  const { user } = useSession();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: filters } = useMandiFilters(state);
  const { t, errorText } = useI18n();
  const names = useNames();
  const describe = describer(t, names);

  const [commodity, setCommodity] = useState(crop !== "all" ? crop : "");
  const [direction, setDirection] = useState<"above" | "below">("above");
  const [price, setPrice] = useState("");
  useEffect(() => {
    if (crop !== "all") setCommodity(crop);
  }, [crop]);

  const alerts = useQuery({ queryKey: ["alerts", user?.id], queryFn: alertsApi.list, enabled: Boolean(user) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["alerts"] });
  const onError = (error: Error) =>
    toast({ title: t("mandi.alerts.saveFailed"), description: errorText(error), variant: "destructive" });

  const create = useMutation({
    mutationFn: () =>
      alertsApi.create({
        state,
        district: district === "all" ? null : district,
        commodity,
        direction,
        targetPrice: Number(price),
      }),
    onSuccess: (alert) => {
      setPrice("");
      refresh();
      toast({ title: t("mandi.alerts.saved"), description: t("mandi.alerts.savedBody", { alert: describe(alert) }) });
    },
    onError,
  });
  const toggle = useMutation({
    mutationFn: (alert: PriceAlert) => alertsApi.setActive(alert.id, !alert.active),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({ mutationFn: (alert: PriceAlert) => alertsApi.remove(alert.id), onSuccess: refresh, onError });

  return (
    <section className="bg-card rounded-xl shadow-card border border-border p-4 md:p-6">
      <div className="flex items-center gap-2 mb-1">
        <BellRing className="w-5 h-5 text-primary" />
        <h3 className="font-display text-lg font-semibold text-foreground">{t("mandi.alerts.title")}</h3>
      </div>
      <p className="text-xs text-muted-foreground mb-4">
        {t("mandi.alerts.body", { place: district === "all" ? names.state(state) : `${district}, ${names.state(state)}` })}
      </p>

      {!user ? (
        <Button asChild variant="outline" className="w-full">
          <Link to={loginPath("/mandi-prices")}>{t("mandi.alerts.login")}</Link>
        </Button>
      ) : (
        <>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate();
            }}
          >
            <Select value={commodity} onValueChange={setCommodity}>
              <SelectTrigger aria-label={t("mandi.alerts.cropLabel")} className="bg-background">
                <SelectValue placeholder={t("mandi.alerts.chooseCrop")} />
              </SelectTrigger>
              <SelectContent>
                {(filters?.commodities ?? []).map((c) => (
                  <SelectItem key={c} value={c}>
                    {names.crop(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="grid grid-cols-2 gap-3">
              <Select value={direction} onValueChange={(v) => setDirection(v as "above" | "below")}>
                <SelectTrigger aria-label={t("mandi.alerts.condition")} className="bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="above">{t("mandi.alerts.above")}</SelectItem>
                  <SelectItem value="below">{t("mandi.alerts.below")}</SelectItem>
                </SelectContent>
              </Select>
              <div>
                <Label htmlFor="alert-price" className="sr-only">
                  {t("mandi.alerts.priceLabel")}
                </Label>
                <Input
                  id="alert-price"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  placeholder={t("mandi.alerts.pricePlaceholder")}
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  className="bg-background"
                />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={!commodity || !(Number(price) > 0) || create.isPending}>
              {create.isPending ? t("mandi.alerts.saving") : t("mandi.alerts.create")}
            </Button>
          </form>

          <div className="mt-5">
            {alerts.isLoading && <Skeleton className="h-16 w-full" />}
            {alerts.data && alerts.data.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("mandi.alerts.none")}</p>
            )}
            <ul className="divide-y divide-border">
              {alerts.data?.map((alert) => (
                <li key={alert.id} className="flex items-center gap-2 py-2">
                  <div className={`flex-1 min-w-0 text-sm ${alert.active ? "text-foreground" : "text-muted-foreground"}`}>
                    <p className="truncate">{describe(alert)}</p>
                    {alert.lastNotifiedDate && (
                      <p className="text-xs text-muted-foreground">
                        {t("mandi.alerts.lastEmailed", { date: formatDate(alert.lastNotifiedDate) })}
                      </p>
                    )}
                  </div>
                  <Switch
                    checked={alert.active}
                    onCheckedChange={() => toggle.mutate(alert)}
                    aria-label={
                      alert.active
                        ? t("mandi.alerts.pause", { alert: describe(alert) })
                        : t("mandi.alerts.resume", { alert: describe(alert) })
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => remove.mutate(alert)}
                    aria-label={t("mandi.alerts.delete", { alert: describe(alert) })}
                  >
                    <Trash2 className="w-4 h-4 text-muted-foreground" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
