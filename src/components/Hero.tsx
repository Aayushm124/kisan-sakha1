import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowRight, Scan, CloudSun, TrendingUp, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import heroImage from "@/assets/hero-farm.jpg";
import { useI18n } from "@/i18n/context";

export function Hero() {
  const { t } = useI18n();
  const stats = [
    { value: t("home.hero.stats.statesValue"), label: t("home.hero.stats.states") },
    { value: t("home.hero.stats.daysValue"), label: t("home.hero.stats.days") },
    { value: t("home.hero.stats.costValue"), label: t("home.hero.stats.cost") },
  ];
  const quick = [
    { icon: Scan, label: t("home.hero.quick.disease"), href: "/disease-detection" },
    { icon: CloudSun, label: t("home.hero.quick.weather"), href: "/weather" },
    { icon: TrendingUp, label: t("home.hero.quick.prices"), href: "/mandi-prices" },
    { icon: ShoppingBag, label: t("home.hero.quick.sales"), href: "/marketplace" },
  ];
  return (
    <section className="relative min-h-screen pt-20 overflow-hidden">
      {/* Background Image with Overlay */}
      <div className="absolute inset-0 z-0">
        <img
          src={heroImage}
          alt={t("home.hero.imageAlt")}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-foreground/90 via-foreground/70 to-foreground/40" />
        <div className="absolute inset-0 bg-gradient-to-t from-foreground/50 to-transparent" />
      </div>

      <div className="relative z-10 container mx-auto px-4 sm:px-6 lg:px-8 pt-20 pb-16 md:pt-32 md:pb-24">
        <div className="max-w-3xl">
          {/* Badge */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-secondary/20 backdrop-blur-sm border border-secondary/30 mb-6"
          >
            <span className="w-2 h-2 rounded-full bg-secondary animate-pulse-soft" />
            <span className="text-sm font-medium text-primary-foreground/90">
              {t("home.hero.badge")}
            </span>
          </motion.div>

          {/* Headline */}
          <motion.h1
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.1 }}
            className="font-display text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold text-primary-foreground leading-tight mb-6"
          >
            {t("home.hero.titleStart")}{" "}
            <span className="text-secondary">{t("home.hero.titleEnd")}</span>
          </motion.h1>

          {/* Description */}
          <motion.p
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.2 }}
            className="text-lg sm:text-xl text-primary-foreground/80 mb-8 max-w-2xl"
          >
            {t("home.hero.body")}
          </motion.p>

          {/* CTA Buttons */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.3 }}
            className="flex flex-col sm:flex-row gap-4 mb-12"
          >
            <Button asChild variant="golden" size="xl" className="group">
              <Link to="/auth">
                {t("home.hero.primary")}
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </Link>
            </Button>
            <Button asChild variant="heroOutline" size="xl">
              <Link to="/mandi-prices">{t("home.hero.secondary")}</Link>
            </Button>
          </motion.div>

          {/* Quick Features */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.4 }}
            className="grid grid-cols-2 sm:grid-cols-4 gap-4"
          >
            {quick.map((feature) => (
              <Link
                key={feature.href}
                to={feature.href}
                className="flex items-center gap-2 text-primary-foreground/80 hover:text-primary-foreground"
              >
                <div className="w-8 h-8 rounded-lg bg-primary-foreground/10 flex items-center justify-center backdrop-blur-sm">
                  <feature.icon className="w-4 h-4" />
                </div>
                <span className="text-sm font-medium">{feature.label}</span>
              </Link>
            ))}
          </motion.div>
        </div>
      </div>

      {/* Stats Bar */}
      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.5 }}
        className="relative z-10 bg-card/90 backdrop-blur-md border-t border-border"
      >
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-3 gap-8 md:gap-16 max-w-2xl mx-auto">
            {stats.map((stat) => (
              <div key={stat.label} className="text-center">
                <p className="font-display text-2xl sm:text-3xl md:text-4xl font-bold text-primary">
                  {stat.value}
                </p>
                <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    </section>
  );
}
