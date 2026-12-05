import { motion } from "framer-motion";
import { Heart, Target, ShieldCheck, Database } from "lucide-react";
import { useI18n } from "@/i18n/context";

const values = [
  { icon: Heart, key: "farmerFirst" },
  { icon: Target, key: "practical" },
  { icon: ShieldCheck, key: "honest" },
  { icon: Database, key: "open" },
] as const;

export function About() {
  const { t } = useI18n();
  return (
    <section id="about" className="py-20 md:py-32 bg-cream overflow-x-clip">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          {/* Content */}
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7 }}
          >
            <span className="inline-block px-4 py-1.5 rounded-full bg-primary/10 text-primary text-sm font-semibold mb-4">
              {t("home.about.badge")}
            </span>
            <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold text-foreground mb-6">
              {t("home.about.titleStart")}{" "}
              <span className="text-primary">{t("home.about.titleEnd")}</span>
            </h2>
            <p className="text-lg text-muted-foreground mb-6">
              {t("home.about.p1")}
            </p>
            <p className="text-muted-foreground">
              {t("home.about.p2")}
            </p>
          </motion.div>

          {/* Values Grid */}
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7, delay: 0.2 }}
            className="grid sm:grid-cols-2 gap-6"
          >
            {values.map((value, index) => (
              <motion.div
                key={value.key}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: 0.3 + index * 0.1 }}
                className="bg-card rounded-xl p-6 shadow-soft border border-border/50"
              >
                <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                  <value.icon className="w-6 h-6 text-primary" />
                </div>
                <h3 className="font-display text-lg font-bold text-foreground mb-2">
                  {t(`home.about.values.${value.key}`)}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {t(`home.about.values.${value.key}Body`)}
                </p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}
