import { ScanSearch } from "lucide-react";
import { SAMPLE_PHOTO } from "@/data/cropSample";
import { useI18n } from "@/i18n/context";
import type { Diagnosis } from "@/lib/diagnosisApi";
import { DiagnosisResultCard } from "./DiagnosisResultCard";

/** A saved scan, so visitors can see what the Crop Doctor does before making an account. */
export function SampleScan({ sample }: { sample: Diagnosis }) {
  const { t, locale } = useI18n();
  const date = new Date(sample.createdAt).toLocaleDateString(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return (
    <section aria-labelledby="sample-title" className="space-y-4">
      <div className="flex gap-3">
        <ScanSearch className="w-6 h-6 text-primary shrink-0 mt-0.5" aria-hidden />
        <div>
          <h2 id="sample-title" className="font-display text-xl font-semibold text-foreground">
            {t("disease.sample.title")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">{t("disease.sample.body", { date })}</p>
        </div>
      </div>
      <DiagnosisResultCard diagnosis={sample} imageUrl={SAMPLE_PHOTO.src} />
      <p className="text-xs text-muted-foreground">
        {t("disease.sample.photo")}{" "}
        <a href={SAMPLE_PHOTO.source} target="_blank" rel="noreferrer" className="underline" lang="en">
          {SAMPLE_PHOTO.credit}
        </a>
        ,{" "}
        <a href={SAMPLE_PHOTO.licenceUrl} target="_blank" rel="noreferrer" className="underline" lang="en">
          {SAMPLE_PHOTO.licence}
        </a>
        {t("disease.sample.cropped")}
      </p>
    </section>
  );
}
