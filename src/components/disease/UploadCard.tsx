import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Loader2, ScanLine, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useI18n } from "@/i18n/context";
import { hindiCrop } from "@/i18n/names";

const COMMON_CROPS = ["Wheat", "Rice", "Soyabean", "Tomato", "Potato", "Cotton", "Maize", "Chilli", "Onion", "Gram"];

export interface UploadValues {
  file: File;
  cropHint: string;
  language: "en" | "hi";
}

interface UploadCardProps {
  busy: boolean;
  onSubmit: (values: UploadValues) => void;
}

export function UploadCard({ busy, onSubmit }: UploadCardProps) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [cropHint, setCropHint] = useState("");
  const { t, lang } = useI18n();
  // Answer in the site's language unless the farmer picks the other one.
  const [language, setLanguage] = useState<"en" | "hi">(lang);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    if (chosen) setFile(chosen);
    event.target.value = ""; // allow choosing the same file again
  };

  return (
    <form
      className="bg-card rounded-xl shadow-card border border-border p-5 md:p-6 space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (file) onSubmit({ file, cropHint: cropHint.trim(), language });
      }}
    >
      <div>
        <h2 className="font-display text-xl font-semibold text-foreground">{t("disease.upload.title")}</h2>
        <p className="text-sm text-muted-foreground mt-1">
          {t("disease.upload.body")}
        </p>
      </div>

      {preview ? (
        <div className="relative rounded-lg overflow-hidden border border-border bg-muted">
          <img src={preview} alt={t("disease.upload.selected")} className="w-full max-h-80 object-contain" />
          {!busy && (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="absolute top-2 right-2"
              onClick={() => setFile(null)}
              aria-label={t("disease.upload.remove")}
            >
              <X className="w-4 h-4" />
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Button
            type="button"
            variant="outline"
            className="h-28 flex-col gap-2"
            onClick={() => cameraInput.current?.click()}
          >
            <Camera className="w-6 h-6 text-primary" />
            {t("disease.upload.take")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-28 flex-col gap-2"
            onClick={() => galleryInput.current?.click()}
          >
            <ImagePlus className="w-6 h-6 text-primary" />
            {t("disease.upload.gallery")}
          </Button>
        </div>
      )}
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      <input ref={galleryInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic" hidden onChange={pick} />

      <div className="space-y-2">
        <Label htmlFor="crop-hint">{t("disease.upload.crop")}</Label>
        <Input
          id="crop-hint"
          list="crop-options"
          placeholder={t("disease.upload.cropPlaceholder")}
          value={cropHint}
          maxLength={60}
          onChange={(event) => setCropHint(event.target.value)}
        />
        <datalist id="crop-options">
          {COMMON_CROPS.map((crop) => (
            <option key={crop} value={lang === "hi" ? (hindiCrop(crop) ?? crop) : crop} />
          ))}
        </datalist>
      </div>

      <div className="space-y-2">
        <Label>{t("disease.upload.language")}</Label>
        <ToggleGroup
          type="single"
          variant="outline"
          value={language}
          onValueChange={(value) => value && setLanguage(value as "en" | "hi")}
          className="justify-start"
        >
          <ToggleGroupItem value="en">English</ToggleGroupItem>
          <ToggleGroupItem value="hi">हिन्दी</ToggleGroupItem>
        </ToggleGroup>
      </div>

      <Button type="submit" className="w-full" size="lg" disabled={!file || busy}>
        {busy ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" /> {t("disease.upload.analysing")}
          </>
        ) : (
          <>
            <ScanLine className="w-4 h-4" /> {t("disease.upload.diagnose")}
          </>
        )}
      </Button>
    </form>
  );
}
