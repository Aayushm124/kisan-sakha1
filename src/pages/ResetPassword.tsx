import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { authApi } from "@/lib/apiClient";
import { useI18n } from "@/i18n/context";

const strongEnough = (value: string) => value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value);

export default function ResetPassword() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkDead, setLinkDead] = useState(!token);
  const { t, errorText } = useI18n();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!strongEnough(password)) return setError(t("auth.validation.weak"));
    if (password !== confirm) return setError(t("auth.validation.mismatch"));
    setSaving(true);
    try {
      await authApi.resetPassword(token, password);
      toast({ title: t("auth.reset.doneToast"), description: t("auth.reset.doneToastBody") });
      navigate("/", { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (/expired|already used/i.test(message)) setLinkDead(true);
      else setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell title={t("auth.reset.title")} subtitle={t("auth.reset.subtitle")}>
      {linkDead ? (
        <div className="space-y-4" role="alert">
          <p className="text-sm text-foreground">
            {token ? t("auth.reset.expired") : t("auth.reset.noToken")} {t("auth.reset.linkRule")}
          </p>
          <Button asChild className="w-full">
            <Link to="/forgot-password">{t("auth.reset.newLink")}</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="new-password">{t("auth.reset.newPassword")}</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                id="new-password"
                type={show ? "text" : "password"}
                required
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                className="pl-10 pr-10"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={show ? t("auth.form.hidePassword") : t("auth.form.showPassword")}
              >
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">{t("auth.form.passwordHint")}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-password">{t("auth.reset.confirm")}</Label>
            <Input
              id="confirm-password"
              type={show ? "text" : "password"}
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> {t("auth.reset.saving")}
              </>
            ) : (
              t("auth.reset.save")
            )}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
