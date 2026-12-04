import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Mail, MailCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authApi } from "@/lib/apiClient";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      await authApi.forgotPassword(email.trim());
      // The server answers the same whether or not the account exists.
      setSent(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setError(
        message === "Failed to fetch"
          ? "Couldn't connect. Check your internet connection and try again."
          : message || "Something went wrong. Please try again.",
      );
    } finally {
      setSending(false);
    }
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
              minutes; check your spam folder too. The link works once and expires in an hour.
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
