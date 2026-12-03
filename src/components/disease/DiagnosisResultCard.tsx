import { AlertTriangle, CheckCircle2, HelpCircle, Phone, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Diagnosis, DiagnosisResult } from "@/lib/diagnosisApi";

const CAUSE_LABEL: Record<DiagnosisResult["diagnosis"]["cause"], string> = {
  fungal: "Fungal disease",
  bacterial: "Bacterial disease",
  viral: "Viral disease",
  pest: "Pest damage",
  nutrient_deficiency: "Nutrient deficiency",
  environmental: "Weather / environment",
  none: "No problem found",
  unknown: "Cause unclear",
};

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
          <img src={imageUrl} alt="Scanned crop" className="sm:w-48 h-48 sm:h-auto object-cover bg-muted" />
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
            <Badge variant="outline">{CAUSE_LABEL[r.diagnosis.cause]}</Badge>
            {r.severity !== "none" && (
              <Badge variant="outline" className={`border-transparent ${SEVERITY_STYLE[r.severity]}`}>
                Severity: {r.severity}
              </Badge>
            )}
            <Badge variant="outline">Confidence: {r.diagnosis.confidence}</Badge>
          </div>
          <p className="text-foreground">{r.summary}</p>
        </div>
      </div>

      <div className="border-t border-border p-5 md:p-6 space-y-6">
        {unusable && (
          <div className="flex gap-3 rounded-lg bg-secondary/15 p-4 text-sm">
            <HelpCircle className="w-5 h-5 shrink-0 text-secondary-foreground" />
            <p>
              {r.isPlantPhoto
                ? "This photo is hard to judge. Please try again with a closer, sharper photo in daylight."
                : "This doesn't look like a crop photo. Please photograph the affected leaf, stem or fruit."}
            </p>
          </div>
        )}

        {r.symptoms.length > 0 && (
          <section>
            <h3 className="font-semibold text-foreground mb-2">What we see</h3>
            <List items={r.symptoms} empty="" />
          </section>
        )}

        <section>
          <h3 className="font-semibold text-foreground mb-3">What to do</h3>
          <Tabs defaultValue="immediate">
            <TabsList className="grid grid-cols-3 w-full">
              <TabsTrigger value="immediate">Now</TabsTrigger>
              <TabsTrigger value="organic">Organic</TabsTrigger>
              <TabsTrigger value="chemical">Chemical</TabsTrigger>
            </TabsList>
            <TabsContent value="immediate" className="pt-3">
              <List items={r.treatment.immediate} empty="Nothing urgent." />
            </TabsContent>
            <TabsContent value="organic" className="pt-3">
              <List items={r.treatment.organic} empty="No organic treatment needed." />
            </TabsContent>
            <TabsContent value="chemical" className="pt-3 space-y-3">
              <List items={r.treatment.chemical} empty="No chemical treatment needed." />
              {r.treatment.chemical.length > 0 && (
                <p className="flex gap-2 text-xs text-muted-foreground">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Always follow the dose on the product label, wear gloves and a mask, and keep children and
                  animals away while spraying.
                </p>
              )}
            </TabsContent>
          </Tabs>
        </section>

        {r.prevention.length > 0 && (
          <section>
            <h3 className="font-semibold text-foreground mb-2">Prevent it next time</h3>
            <List items={r.prevention} empty="" />
          </section>
        )}

        <section className="flex gap-3 rounded-lg bg-primary/5 p-4 text-sm">
          <Phone className="w-5 h-5 shrink-0 text-primary" />
          <div>
            <p className="text-foreground">{r.seeExpertIf}</p>
            <p className="text-xs text-muted-foreground mt-2">
              AI diagnosis can be wrong. Confirm with your Krishi Vigyan Kendra or the Kisan Call Centre (free:
              1800-180-1551) before spending on treatment.
            </p>
          </div>
        </section>
      </div>
    </article>
  );
}
