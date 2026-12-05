import { Search, Filter } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMandiFilters } from "@/hooks/useMandi";
import { useI18n } from "@/i18n/context";
import { useNames } from "@/i18n/names";

interface PriceFiltersProps {
  state: string;
  setState: (value: string) => void;
  selectedDistrict: string;
  setSelectedDistrict: (value: string) => void;
  selectedCrop: string;
  setSelectedCrop: (value: string) => void;
  search: string;
  setSearch: (value: string) => void;
}

export function PriceFilters({
  state,
  setState,
  selectedDistrict,
  setSelectedDistrict,
  selectedCrop,
  setSelectedCrop,
  search,
  setSearch,
}: PriceFiltersProps) {
  const { data, isLoading } = useMandiFilters(state);
  const { t } = useI18n();
  const names = useNames();
  const states = data?.states.length ? data.states : [state];
  const districts = data?.districts ?? [];
  const crops = data?.commodities ?? [];

  return (
    <div className="bg-card rounded-xl p-4 md:p-6 shadow-card border border-border">
      <div className="flex items-center gap-2 mb-4">
        <Filter className="w-5 h-5 text-primary" />
        <h3 className="font-semibold text-foreground">{t("mandi.filters.title")}</h3>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Select value={state} onValueChange={setState}>
          <SelectTrigger className="bg-background" aria-label={t("mandi.filters.state")}>
            <SelectValue placeholder={t("mandi.filters.selectState")} />
          </SelectTrigger>
          <SelectContent>
            {states.map((name) => (
              <SelectItem key={name} value={name}>
                {names.state(name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder={t("mandi.filters.search")}
            className="pl-10 bg-background"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={t("mandi.filters.searchLabel")}
            maxLength={80}
          />
        </div>

        <Select value={selectedDistrict} onValueChange={setSelectedDistrict} disabled={isLoading}>
          <SelectTrigger className="bg-background" aria-label={t("mandi.filters.district")}>
            <SelectValue placeholder={t("mandi.filters.selectDistrict")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("mandi.filters.allDistricts")}</SelectItem>
            {districts.map((district) => (
              <SelectItem key={district} value={district}>
                {district}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={selectedCrop} onValueChange={setSelectedCrop} disabled={isLoading}>
          <SelectTrigger className="bg-background" aria-label={t("mandi.filters.crop")}>
            <SelectValue placeholder={t("mandi.filters.selectCrop")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("mandi.filters.allCrops")}</SelectItem>
            {crops.map((crop) => (
              <SelectItem key={crop} value={crop}>
                {names.crop(crop)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
