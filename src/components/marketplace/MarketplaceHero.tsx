import { motion } from "framer-motion";
import { ShoppingBasket, PhoneCall, BadgeIndianRupee, Leaf } from "lucide-react";

export function MarketplaceHero() {
  return (
    <section className="pt-24 pb-12 md:pt-32 md:pb-16 bg-gradient-nature">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center max-w-3xl mx-auto"
        >
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-accent/20 text-accent-foreground mb-6">
            <ShoppingBasket className="w-4 h-4 text-accent" />
            <span className="text-sm font-medium">Direct from Farms</span>
          </div>

          <h1 className="font-display text-4xl md:text-5xl lg:text-6xl font-bold text-foreground mb-6">
            Farm Fresh <span className="text-gradient-hero">Marketplace</span>
          </h1>

          <p className="text-lg md:text-xl text-muted-foreground mb-8 max-w-2xl mx-auto">
            Farmers list their produce for free. Buyers contact them directly by phone or WhatsApp, with no
            middlemen and no commission.
          </p>

          <div className="flex flex-wrap justify-center gap-6 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <BadgeIndianRupee className="w-4 h-4 text-primary" />
              <span>Free to list</span>
            </div>
            <div className="flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-primary" />
              <span>Talk to the seller directly</span>
            </div>
            <div className="flex items-center gap-2">
              <Leaf className="w-4 h-4 text-primary" />
              <span>Grains, pulses, vegetables, fruits and more</span>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
