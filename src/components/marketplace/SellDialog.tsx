import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ImagePlus, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { compressImage } from "@/lib/compressImage";
import { INDIAN_STATES } from "@/lib/indianStates";
import { CATEGORIES, UNITS, listingsApi, type Unit } from "@/lib/listingsApi";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

interface SellDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultState: string;
}

function Field({ id, label, children, hint }: { id: string; label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function SellDialog({ open, onOpenChange, defaultState }: SellDialogProps) {
  const { toast } = useToast();
  const { t, errorText } = useI18n();
  const names = useNames();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const photoInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("Grains");
  const [unit, setUnit] = useState<Unit>("quintal");
  const [state, setState] = useState(defaultState);
  const [organic, setOrganic] = useState(false);

  useEffect(() => {
    if (!photo) return setPreview(null);
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const create = useMutation({
    mutationFn: async (form: HTMLFormElement) => {
      const data = new FormData(form);
      data.set("category", category);
      data.set("unit", unit);
      data.set("state", state);
      data.set("organic", String(organic));
      data.delete("photo");
      if (photo) data.append("photo", await compressImage(photo), "produce.jpg");
      return listingsApi.create(data);
    },
    onSuccess: (listing) => {
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      onOpenChange(false);
      setPhoto(null);
      toast({ title: t("market.sell.posted"), description: t("market.sell.postedBody") });
      navigate(`/marketplace/${listing.id}`);
    },
    onError: (error) => toast({ title: t("market.sell.failed"), description: errorText(error), variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("market.sell.title")}</DialogTitle>
          <DialogDescription>{t("market.sell.body")}</DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate(event.currentTarget);
          }}
        >
          {preview ? (
            <div className="relative rounded-lg overflow-hidden border border-border">
              <img src={preview} alt={t("market.sell.selected")} className="w-full max-h-56 object-cover" />
              <Button
                type="button"
                size="icon"
                variant="secondary"
                className="absolute top-2 right-2"
                onClick={() => setPhoto(null)}
                aria-label={t("market.sell.removePhoto")}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          ) : (
            <Button type="button" variant="outline" className="w-full h-24 flex-col gap-2" onClick={() => photoInput.current?.click()}>
              <ImagePlus className="w-6 h-6 text-primary" />
              {t("market.sell.addPhoto")}
            </Button>
          )}
          <input
            ref={photoInput}
            type="file"
            name="photo"
            accept="image/jpeg,image/png,image/webp,image/heic"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) setPhoto(file);
              event.target.value = "";
            }}
          />

          <div className="grid grid-cols-2 gap-3">
            <Field id="sell-category" label={t("market.sell.category")}>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger id="sell-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(`market.categories.${c}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="sell-commodity" label={t("market.sell.crop")}>
              <Input
                id="sell-commodity"
                name="commodity"
                required
                minLength={2}
                maxLength={60}
                placeholder={t("market.sell.cropPlaceholder")}
              />
            </Field>
          </div>

          <Field id="sell-variety" label={t("market.sell.variety")}>
            <Input id="sell-variety" name="variety" maxLength={60} placeholder={t("market.sell.varietyPlaceholder")} />
          </Field>

          <div className="grid grid-cols-3 gap-3">
            <Field id="sell-quantity" label={t("market.sell.quantity")}>
              <Input id="sell-quantity" name="quantity" type="number" inputMode="decimal" min={0.01} step="any" required />
            </Field>
            <Field id="sell-unit" label={t("market.sell.unit")}>
              <Select value={unit} onValueChange={(v) => setUnit(v as Unit)}>
                <SelectTrigger id="sell-unit">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNITS.map((u) => (
                    <SelectItem key={u} value={u}>
                      {t(`market.units.${u}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="sell-price" label={t("market.sell.price", { unit: t(`market.units.${unit}`) })}>
              <Input id="sell-price" name="price" type="number" inputMode="decimal" min={0.01} step="any" required />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field id="sell-state" label={t("market.sell.state")}>
              <Select value={state} onValueChange={setState}>
                <SelectTrigger id="sell-state">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INDIAN_STATES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {names.state(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="sell-district" label={t("market.sell.district")}>
              <Input id="sell-district" name="district" required minLength={2} maxLength={80} />
            </Field>
          </div>

          <Field id="sell-description" label={t("market.sell.details")}>
            <Textarea
              id="sell-description"
              name="description"
              maxLength={1000}
              rows={3}
              placeholder={t("market.sell.detailsPlaceholder")}
            />
          </Field>

          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={organic} onCheckedChange={(v) => setOrganic(v === true)} />
            {t("market.sell.organic")}
          </label>

          <div className="grid grid-cols-2 gap-3">
            <Field id="sell-name" label={t("market.sell.name")}>
              <Input id="sell-name" name="sellerName" required minLength={2} maxLength={60} autoComplete="name" />
            </Field>
            <Field id="sell-phone" label={t("market.sell.phone")} hint={t("market.sell.phoneHint")}>
              <Input
                id="sell-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                required
                autoComplete="tel"
                placeholder="98765 43210"
                minLength={10}
                maxLength={16}
              />
            </Field>
          </div>

          <Button type="submit" className="w-full" size="lg" disabled={create.isPending}>
            {create.isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> {t("market.sell.posting")}
              </>
            ) : (
              t("market.sell.post")
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
