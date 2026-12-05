import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Droplets, Info, Umbrella, Wind } from "lucide-react";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/format";
import { adviceText, dayLabel, describeWeather } from "@/lib/weatherText";
import type { Advice, Forecast } from "@/lib/weatherApi";
import { useI18n } from "@/i18n/context";

export function CurrentConditions({ forecast }: { forecast: Forecast }) {
  const { t } = useI18n();
  const { current } = forecast;
  const today = forecast.daily[0];
  const { label, icon: Icon } = describeWeather(t, current.weatherCode, current.isDay);
  return (
    <section className="bg-card rounded-xl shadow-card border border-border p-5 md:p-6">
      <p className="text-sm text-muted-foreground">{t("weather.now.title")}</p>
      <div className="flex items-center gap-4 mt-2">
        <Icon className="w-14 h-14 text-secondary" aria-hidden />
        <div>
          <p className="font-display text-4xl font-bold text-foreground">{Math.round(current.temperature)}°C</p>
          <p className="text-muted-foreground">{label}</p>
        </div>
      </div>
      {today && (
        <p className="text-sm text-muted-foreground mt-3">
          {t("weather.now.today", { low: Math.round(today.tempMin), high: Math.round(today.tempMax) })}
        </p>
      )}
      <dl className="grid grid-cols-3 gap-3 mt-4 text-sm">
        <div className="rounded-lg bg-muted/60 p-3">
          <dt className="flex items-center gap-1 text-muted-foreground"><Droplets className="w-4 h-4" /> {t("weather.now.humidity")}</dt>
          <dd className="font-semibold text-foreground mt-1">{current.humidity}%</dd>
        </div>
        <div className="rounded-lg bg-muted/60 p-3">
          <dt className="flex items-center gap-1 text-muted-foreground"><Wind className="w-4 h-4" /> {t("weather.now.wind")}</dt>
          <dd className="font-semibold text-foreground mt-1">{Math.round(current.windSpeed)} km/h</dd>
        </div>
        <div className="rounded-lg bg-muted/60 p-3">
          <dt className="flex items-center gap-1 text-muted-foreground"><Umbrella className="w-4 h-4" /> {t("weather.now.rainToday")}</dt>
          <dd className="font-semibold text-foreground mt-1">{today ? `${today.rainChance}%` : "—"}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground mt-4">
        {t("weather.now.updated", { when: timeAgo(forecast.fetchedAt) })}
        {forecast.stale && ` · ${t("weather.now.stale")}`}
      </p>
    </section>
  );
}

export function DailyForecast({ forecast }: { forecast: Forecast }) {
  const { t } = useI18n();
  const today = forecast.daily[0]?.date ?? "";
  return (
    <section className="bg-card rounded-xl shadow-card border border-border p-4 md:p-6">
      <h2 className="font-display text-lg font-semibold text-foreground mb-4">{t("weather.week.title")}</h2>
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
        {forecast.daily.map((day) => {
          const { label, icon: Icon } = describeWeather(t, day.weatherCode);
          return (
            <li
              key={day.date}
              className="flex lg:flex-col items-center lg:items-stretch gap-3 lg:gap-1 rounded-lg border border-border p-3 lg:text-center"
            >
              <p className="text-sm font-medium text-foreground w-24 lg:w-auto">{dayLabel(t, day.date, today)}</p>
              <Icon className="w-7 h-7 text-secondary lg:mx-auto" aria-hidden />
              <p className="sr-only">{label}</p>
              <p className="text-sm text-foreground flex-1 lg:flex-none whitespace-nowrap">
                <span className="font-semibold">{Math.round(day.tempMax)}°</span>{" "}
                <span className="text-muted-foreground">{Math.round(day.tempMin)}°</span>
              </p>
              <p className={cn("text-xs flex items-center gap-1 lg:justify-center", day.rainChance >= 60 ? "text-sky font-medium" : "text-muted-foreground")}>
                <Umbrella className="w-3.5 h-3.5" /> {day.rainChance}%{day.rainMm >= 1 && ` · ${Math.round(day.rainMm)} mm`}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const STYLES: Record<Advice["severity"], { icon: typeof Info; box: string; iconClass: string }> = {
  warning: { icon: AlertTriangle, box: "border-destructive/40 bg-destructive/5", iconClass: "text-destructive" },
  caution: { icon: Info, box: "border-secondary/50 bg-secondary/10", iconClass: "text-secondary" },
  good: { icon: CheckCircle2, box: "border-primary/40 bg-primary/5", iconClass: "text-primary" },
};

export function FarmAdvice({ forecast }: { forecast: Forecast }) {
  const { t } = useI18n();
  const today = forecast.daily[0]?.date ?? "";
  return (
    <section className="bg-card rounded-xl shadow-card border border-border p-4 md:p-6">
      <h2 className="font-display text-lg font-semibold text-foreground">{t("weather.advice.title")}</h2>
      <p className="text-xs text-muted-foreground mb-4">{t("weather.advice.subtitle")}</p>
      {forecast.advice.length ? (
        <ul className="space-y-3">
          {forecast.advice.map((advice) => {
            const { title, body } = adviceText(t, advice, today);
            const style = STYLES[advice.severity];
            return (
              <li key={advice.code} className={cn("flex gap-3 rounded-lg border p-3", style.box)}>
                <style.icon className={cn("w-5 h-5 shrink-0 mt-0.5", style.iconClass)} aria-hidden />
                <div>
                  <p className="font-medium text-foreground">{title}</p>
                  <p className="text-sm text-muted-foreground mt-0.5">{body}</p>
                  {advice.code === "fungal_risk" && (
                    <Link to="/disease-detection" className="text-sm text-primary font-medium hover:underline mt-1 inline-block">
                      {t("weather.advice.openDoctor")}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("weather.advice.nothing")}</p>
      )}
    </section>
  );
}
