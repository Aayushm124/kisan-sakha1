import { Link } from "react-router-dom";
import { ExternalLink, Leaf, Phone } from "lucide-react";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";

const product: { key: MessageKey; href: string }[] = [
  { key: "common.nav.cropDoctor", href: "/disease-detection" },
  { key: "common.nav.mandiPrices", href: "/mandi-prices" },
  { key: "common.nav.weather", href: "/weather" },
  { key: "common.nav.marketplace", href: "/marketplace" },
];

const help: { key: MessageKey; href: string; external?: boolean }[] = [
  { key: "common.footer.howItWorks", href: "/how-it-works" },
  { key: "common.footer.kvk", href: "https://kvk.icar.gov.in/", external: true },
  { key: "common.footer.source", href: "https://github.com/Aayushm124/kisan-sakha1", external: true },
];

const linkClass = "text-primary-foreground/70 hover:text-primary-foreground transition-colors text-sm";

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="bg-foreground text-primary-foreground py-16">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-10 mb-12">
          <div className="lg:col-span-2">
            <Link to="/" className="flex items-center gap-2 mb-4 w-fit">
              <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center">
                <Leaf className="w-5 h-5 text-primary-foreground" />
              </div>
              <span className="font-display text-xl font-bold">
                {t("common.brand.first")} <span className="text-secondary">{t("common.brand.second")}</span>
              </span>
            </Link>
            <p className="text-primary-foreground/70 mb-6 max-w-sm">{t("common.footer.tagline")}</p>
            <a href="tel:18001801551" className="flex items-start gap-2 text-sm text-primary-foreground/80 hover:text-primary-foreground w-fit">
              <Phone className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                {t("common.footer.helpline")}
                <span className="block text-primary-foreground/60">{t("common.footer.helplineNote")}</span>
              </span>
            </a>
          </div>

          <div>
            <h4 className="font-semibold mb-4">{t("common.footer.product")}</h4>
            <ul className="space-y-2">
              {product.map((link) => (
                <li key={link.key}>
                  <Link to={link.href} className={linkClass}>
                    {t(link.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-semibold mb-4">{t("common.footer.help")}</h4>
            <ul className="space-y-2">
              {help.map((link) => (
                <li key={link.key}>
                  {link.external ? (
                    <a href={link.href} target="_blank" rel="noreferrer" className={`${linkClass} inline-flex items-center gap-1`}>
                      {t(link.key)} <ExternalLink className="w-3 h-3" aria-hidden />
                    </a>
                  ) : (
                    <Link to={link.href} className={linkClass}>
                      {t(link.key)}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-primary-foreground/10 flex flex-col sm:flex-row justify-between gap-2 text-sm text-primary-foreground/50">
          <p>{t("common.footer.copyright", { year: new Date().getFullYear() })}</p>
          <p>{t("common.footer.dataCredits")}</p>
        </div>
      </div>
    </footer>
  );
}
