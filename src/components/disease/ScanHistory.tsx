import { useEffect, useState } from "react";
import { History, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { diagnosisApi, type Diagnosis } from "@/lib/diagnosisApi";
import { useI18n } from "@/i18n/context";

function Thumbnail({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoked = false;
    let objectUrl: string | null = null;
    diagnosisApi
      .imageUrl(id, "thumb")
      .then((u) => {
        objectUrl = u;
        if (!revoked) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => {});
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  return url ? (
    <img src={url} alt="" className="w-14 h-14 rounded-md object-cover bg-muted" />
  ) : (
    <Skeleton className="w-14 h-14 rounded-md" />
  );
}

interface ScanHistoryProps {
  items: Diagnosis[] | undefined;
  loading: boolean;
  selectedId: string | null;
  onSelect: (diagnosis: Diagnosis) => void;
  onDelete: (diagnosis: Diagnosis) => void;
}

export function ScanHistory({ items, loading, selectedId, onSelect, onDelete }: ScanHistoryProps) {
  const { t, locale } = useI18n();
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale);
  return (
    <section className="bg-card rounded-xl shadow-card border border-border p-5 md:p-6">
      <div className="flex items-center gap-2 mb-4">
        <History className="w-5 h-5 text-primary" />
        <h2 className="font-display text-lg font-semibold text-foreground">{t("disease.history.title")}</h2>
      </div>

      {loading && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      )}

      {items && items.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("disease.history.empty")}</p>
      )}

      <ul className="space-y-2">
        {items?.map((item) => (
          <li key={item.id} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelect(item)}
              className={`flex flex-1 items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-muted ${
                selectedId === item.id ? "bg-muted" : ""
              }`}
            >
              <Thumbnail id={item.id} />
              <div className="min-w-0">
                <p className="font-medium text-foreground truncate" lang={item.language}>
                  {item.result.diagnosis.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[item.result.crop ?? item.cropHint, day(item.createdAt)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("disease.history.delete", { date: day(item.createdAt) })}
              onClick={() => onDelete(item)}
            >
              <Trash2 className="w-4 h-4 text-muted-foreground" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
