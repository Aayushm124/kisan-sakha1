import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";

/** Supabase puts link problems in the URL hash, e.g. #error_code=otp_expired&error_description=... */
function linkError() {
  const params = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
  const code = params.get("error_code") ?? params.get("error");
  if (!code) return null;
  return code === "otp_expired"
    ? "This reset link has expired or was already used."
    : (params.get("error_description")?.replace(/\+/g, " ") ?? "This reset link isn't valid.");
}

export default function ResetPassword() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [status, setStatus] = useState<"checking" | "ready" | "invalid">("checking");
  const [problem] = useState(linkError);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (problem) return setStatus("invalid");
    // The link signs the user in with a short-lived recovery session; wait for it.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        setStatus("ready");
      }
    });
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) setStatus("ready");
    });
    const timer = setTimeout(() => setStatus((s) => (s === "checking" ? "invalid" : s)), 4000);
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, [problem]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 6) return setError("Use at least 6 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      setError(
        /different from the old/i.test(error.message)
          ? "Choose a password different from your old one."
          : error.message,
      );
      return;
    }
    toast({ title: "Password updated", description: "You're logged in with your new password." });
    navigate("/", { replace: true });
  };

  return (
    <AuthShell title="Set a new password" subtitle="Choose a new password for your Kisan Sakha account.">
      {status === "checking" && <Skeleton className="h-40 w-full" />}

      {status === "invalid" && (
        <div className="space-y-4" role="alert">
          <p className="text-sm text-foreground">
            {problem ?? "This page needs the link from your reset email. It may have expired or already been used."}
          </p>
          <Button asChild className="w-full">
            <Link to="/forgot-password">Send a new link</Link>
          </Button>
        </div>
      )}

      {status === "ready" && (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="new-password">New password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                id="new-password"
                type={show ? "text" : "password"}
                required
                minLength={6}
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
