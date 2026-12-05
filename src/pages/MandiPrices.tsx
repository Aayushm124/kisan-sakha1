import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MandiHero } from "@/components/mandi/MandiHero";
import { PriceFilters } from "@/components/mandi/PriceFilters";
import { PriceTable } from "@/components/mandi/PriceTable";
import { PriceTrendChart } from "@/components/mandi/PriceTrendChart";
import { MandiStats } from "@/components/mandi/MandiStats";
import { BestMandi } from "@/components/mandi/BestMandi";
import { PriceAlerts } from "@/components/mandi/PriceAlerts";
import { PriceOutlook } from "@/components/mandi/PriceOutlook";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useStoredState } from "@/hooks/useStoredState";
import { DEFAULT_STATE } from "@/lib/mandiApi";

export default function MandiPrices() {
  const [state, setState] = useStoredState("kisan:state", DEFAULT_STATE);
  const [selectedDistrict, setSelectedDistrict] = useStoredState("kisan:district", "all");
  const [selectedCrop, setSelectedCrop] = useState("all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  // Districts and crops belong to a state; clear them when the state changes (not on first load).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSelectedDistrict("all");
    setSelectedCrop("all");
  }, [state, setSelectedDistrict]);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <MandiHero />

      <section className="py-12 md:py-16">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <MandiStats state={state} district={selectedDistrict} />

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="mt-12"
          >
            <PriceFilters
              state={state}
              setState={setState}
              selectedDistrict={selectedDistrict}
              setSelectedDistrict={setSelectedDistrict}
              selectedCrop={selectedCrop}
              setSelectedCrop={setSelectedCrop}
              search={search}
              setSearch={setSearch}
            />
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mt-8">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="lg:col-span-2"
            >
              <PriceTable
                state={state}
                selectedDistrict={selectedDistrict}
                selectedCrop={selectedCrop}
                search={debouncedSearch}
              />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.4 }}
            >
              <PriceTrendChart state={state} selectedDistrict={selectedDistrict} selectedCrop={selectedCrop} />
            </motion.div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mt-8">
            <div className="lg:col-span-2">
              <BestMandi state={state} district={selectedDistrict} crop={selectedCrop} />
            </div>
            <PriceAlerts state={state} district={selectedDistrict} crop={selectedCrop} />
          </div>

          <div className="mt-8">
            <PriceOutlook state={state} crop={selectedCrop} />
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
