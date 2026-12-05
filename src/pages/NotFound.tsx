import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";

const NotFound = () => {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted px-4">
      <div className="text-center">
        <h1 className="mb-2 text-5xl font-bold">404</h1>
        <p className="mb-1 text-xl font-semibold text-foreground">{t("common.notFound.title")}</p>
        <p className="mb-4 text-muted-foreground">{t("common.notFound.body")}</p>
        <Link to="/" className="text-primary underline hover:text-primary/90">
          {t("common.notFound.home")}
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
