import { AlertTriangle, CheckCircle2, HelpCircle, Phone, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Diagnosis, DiagnosisResult } from "@/lib/diagnosisApi";
import { useI18n } from "@/i18n/context";

const SEVERITY_STYLE: Record<DiagnosisResult["severity"], string> = {
  none: "bg-accent/15 text-accent",
  mild: "bg-secondary/20 text-secondary-foreground",
  moderate: "bg-orange-100 text-orange-800",
  severe: "bg-destructive/15 text-destructive",
};

function List({ items, empty }: { items: string[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-2">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2 text-sm text-foreground">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function DiagnosisResultCard({ diagnosis, imageUrl }: { diagnosis: Diagnosis; imageUrl?: string }) {
  const { t } = useI18n();
  const r = diagnosis.result;
  const unusable = !r.isPlantPhoto || !r.photoUsable;
  const StatusIcon = r.status === "healthy" ? CheckCircle2 : r.status === "diseased" ? AlertTriangle : HelpCircle;
  const statusColour =
    r.status === "healthy" ? "text-accent" : r.status === "diseased" ? "text-destructive" : "text-muted-foreground";

  return (
    <article
      className="bg-card rounded-xl shadow-card border border-border overflow-hidden"
      lang={diagnosis.language}
      aria-live="polite"
    >
      <div className="flex flex-col sm:flex-row">
        {imageUrl && (
          <img src={imageUrl} alt={t("disease.result.scanned")} className="sm:w-48 h-48 sm:h-auto object-cover bg-muted" />
        )}
        <div className="p-5 md:p-6 flex-1 space-y-3">
          <div className="flex items-start gap-3">
            <StatusIcon className={`w-7 h-7 shrink-0 ${statusColour}`} aria-hidden />
            <div>
              <h2 className="font-display text-2xl font-semibold text-foreground">{r.diagnosis.name}</h2>
              {r.diagnosis.scientificName && (
                <p className="text-sm italic text-muted-foreground">{r.diagnosis.scientificName}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {r.crop && <Badge variant="secondary">{r.crop}</Badge>}
            <Badge variant="outline">{t(`disease.result.causes.${r.diagnosis.cause}`)}</Badge>
            {r.severity !== "none" && (
              <Badge variant="outline" className={`border-transparent ${SEVERITY_STYLE[r.severity]}`}>
                {t("disease.result.severity", { level: t(`disease.result.levels.${r.severity}`) })}
              </Badge>
            )}
            <Badge variant="outline">
              {t("disease.result.confidence", { level: t(`disease.result.levels.${r.diagnosis.confidence}`) })}
            </Badge>
          </div>
          <p className="text-foreground">{r.summary}</p>
        </div>
      </div>

      <div className="border-t border-border p-5 md:p-6 space-y-6">
        {unusable && (
          <div className="flex gap-3 rounded-lg bg-secondary/15 p-4 text-sm">
            <HelpCircle className="w-5 h-5 shrink-0 text-secondary-foreground" />
            <p>
              {r.isPlantPhoto ? t("disease.result.blurry") : t("disease.result.notPlant")}
            </p>
          </div>
        )}

        {r.symptoms.length > 0 && (
          <section>
            <h3 className="font-semibold text-foreground mb-2">{t("disease.result.symptoms")}</h3>
            <List items={r.symptoms} empty="" />
          </section>
        )}

        <section>
          <h3 className="font-semibold text-foreground mb-3">{t("disease.result.whatToDo")}</h3>
          <Tabs defaultValue="immediate">
            <TabsList className="grid grid-cols-3 w-full">
              <TabsTrigger value="immediate">{t("disease.result.now")}</TabsTrigger>
              <TabsTrigger value="organic">{t("disease.result.organic")}</TabsTrigger>
              <TabsTrigger value="chemical">{t("disease.result.chemical")}</TabsTrigger>
            </TabsList>
            <TabsContent value="immediate" className="pt-3">
              <List items={r.treatment.immediate} empty={t("disease.result.nothingUrgent")} />
            </TabsContent>
            <TabsContent value="organic" className="pt-3">
              <List items={r.treatment.organic} empty={t("disease.result.noOrganic")} />
            </TabsContent>
            <TabsContent value="chemical" className="pt-3 space-y-3">
              <List items={r.treatment.chemical} empty={t("disease.result.noChemical")} />
              {r.treatment.chemical.length > 0 && (
                <p className="flex gap-2 text-xs text-muted-foreground">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  {t("disease.result.safety")}
                </p>
              )}
            </TabsContent>
          </Tabs>
        </section>

        {r.prevention.length > 0 && (
          <section>
            <h3 className="font-semibold text-foreground mb-2">{t("disease.result.prevention")}</h3>
            <List items={r.prevention} empty="" />
          </section>
        )}

        <section className="flex gap-3 rounded-lg bg-primary/5 p-4 text-sm">
          <Phone className="w-5 h-5 shrink-0 text-primary" />
          <div>
            <p className="text-foreground">{r.seeExpertIf}</p>
            <p className="text-xs text-muted-foreground mt-2">
              {t("disease.result.disclaimer")}
            </p>
          </div>
        </section>
      </div>
    </article>
  );
}
