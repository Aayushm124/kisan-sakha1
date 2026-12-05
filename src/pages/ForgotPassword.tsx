import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Mail, MailCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authApi } from "@/lib/apiClient";
import { useI18n } from "@/i18n/context";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t, errorText } = useI18n();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      await authApi.forgotPassword(email.trim());
      // The server answers the same whether or not the account exists.
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthShell
      title={t("auth.forgot.title")}
      subtitle={t("auth.forgot.subtitle")}
    >
      {sent ? (
        <div className="space-y-4" role="status">
          <div className="flex gap-3 rounded-lg bg-primary/5 p-4">
            <MailCheck className="w-5 h-5 text-primary shrink-0" />
            <p className="text-sm text-foreground">
              {t("auth.forgot.sentStart")} <strong>{email.trim()}</strong>, {t("auth.forgot.sentEnd")}
            </p>
          </div>
          <Button variant="outline" className="w-full" onClick={() => setSent(false)}>
            {t("auth.forgot.different")}
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reset-email">{t("auth.form.email")}</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                id="reset-email"
                type="email"
                required
                autoComplete="email"
                className="pl-10"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={sending}>
            {sending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> {t("auth.forgot.sending")}
              </>
            ) : (
              t("auth.forgot.send")
            )}
          </Button>
        </form>
      )}
      <p className="text-sm text-muted-foreground text-center mt-6">
        {t("auth.forgot.remembered")}{" "}
        <Link to="/auth" className="text-primary underline underline-offset-4">
          {t("auth.forgot.backToLogin")}
        </Link>
      </p>
    </AuthShell>
  );
}
