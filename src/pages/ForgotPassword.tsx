import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Mail, MailCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setSending(false);
    if (error && (error.name === "AuthRetryableFetchError" || error.status === 0)) {
      setError("Couldn't connect. Check your internet connection and try again.");
      return;
    }
    if (error && /rate limit|too many|seconds/i.test(error.message)) {
      setError("Too many requests. Please wait a few minutes and try again.");
      return;
    }
    if (error && /invalid/i.test(error.message)) {
      setError("Please enter a valid email address.");
      return;
    }
    // Same message whether or not the account exists, so this page can't be used
    // to find out who has signed up.
    setSent(true);
  };

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter the email you signed up with and we'll send you a link to set a new password."
    >
      {sent ? (
        <div className="space-y-4" role="status">
          <div className="flex gap-3 rounded-lg bg-primary/5 p-4">
            <MailCheck className="w-5 h-5 text-primary shrink-0" />
            <p className="text-sm text-foreground">
              If an account exists for <strong>{email.trim()}</strong>, a reset link is on its way. It can take a few
              minutes; check your spam folder too.
            </p>
          </div>
          <Button variant="outline" className="w-full" onClick={() => setSent(false)}>
            Use a different email
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reset-email">Email</Label>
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
                <Loader2 className="w-4 h-4 animate-spin" /> Sending…
              </>
            ) : (
              "Send reset link"
            )}
          </Button>
        </form>
      )}
      <p className="text-sm text-muted-foreground text-center mt-6">
        Remembered it?{" "}
        <Link to="/auth" className="text-primary underline underline-offset-4">
          Back to log in
        </Link>
      </p>
    </AuthShell>
  );
}
