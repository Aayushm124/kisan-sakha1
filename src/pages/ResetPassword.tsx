import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { authApi } from "@/lib/apiClient";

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

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!strongEnough(password)) return setError("Use at least 8 characters, with a letter and a number.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setSaving(true);
    try {
      await authApi.resetPassword(token, password);
      toast({ title: "Password updated", description: "You're logged in with your new password." });
      navigate("/", { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      if (/expired|already used/i.test(message)) setLinkDead(true);
      else setError(message === "Failed to fetch" ? "Couldn't connect. Please try again." : message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Set a new password" subtitle="Choose a new password for your Kisan Sakha account.">
      {linkDead ? (
        <div className="space-y-4" role="alert">
          <p className="text-sm text-foreground">
            {token
              ? "This reset link has expired or was already used."
              : "This page needs the link from your reset email."}{" "}
            Links work once and expire after an hour.
          </p>
          <Button asChild className="w-full">
            <Link to="/forgot-password">Send a new link</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="new-password">New password</Label>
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
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">At least 8 characters, with a letter and a number.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-password">Confirm new password</Label>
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
                <Loader2 className="w-4 h-4 animate-spin" /> Saving…
              </>
            ) : (
              "Save new password"
            )}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
