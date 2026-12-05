import { useState } from "react";
import { nextPath } from "@/lib/authRedirect";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Mail, Lock, User, Phone, MapPin, Eye, EyeOff, Loader2 } from "lucide-react";
import { z } from "zod";
import { useAuth } from "@/auth/authContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import type { UserRole } from "@/pages/Auth";
import { useI18n, type I18n } from "@/i18n/context";

interface AuthFormProps {
  role: UserRole;
}

function schemas(t: I18n["t"]) {
  const loginSchema = z.object({
    email: z.string().email(t("auth.validation.email")),
    password: z.string().min(1, t("auth.validation.password")),
  });
  const signupSchema = loginSchema.extend({
    password: z
      .string()
      .min(8, t("auth.validation.min8"))
      .max(72, t("auth.validation.max72"))
      .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), t("auth.validation.letterNumber")),
    fullName: z.string().min(2, t("auth.validation.name")),
    phone: z.string().optional(),
    location: z.string().optional(),
  });
  return { loginSchema, signupSchema };
}

export function AuthForm({ role }: AuthFormProps) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { login, register } = useAuth();
  const { t, errorText } = useI18n();
  const { loginSchema, signupSchema } = schemas(t);
  const [isLogin, setIsLogin] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [formData, setFormData] = useState({
    email: "",
    password: "",
    fullName: "",
    phone: "",
    location: "",
  });

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const validateForm = () => {
    try {
      if (isLogin) {
        loginSchema.parse(formData);
      } else {
        signupSchema.parse(formData);
      }
      setErrors({});
      return true;
    } catch (error) {
      if (error instanceof z.ZodError) {
        const newErrors: Record<string, string> = {};
        error.errors.forEach((err) => {
          if (err.path[0]) {
            newErrors[err.path[0] as string] = err.message;
          }
        });
        setErrors(newErrors);
      }
      return false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validateForm()) return;

    setIsLoading(true);

    try {
      if (isLogin) {
        await login(formData.email, formData.password);
        toast({ title: t("auth.form.welcomeToast"), description: t("auth.form.welcomeToastBody") });
      } else {
        await register({
          fullName: formData.fullName,
          email: formData.email,
          password: formData.password,
          role,
          phone: formData.phone || undefined,
          location: formData.location || undefined,
        });
        toast({ title: t("auth.form.createdToast"), description: t("auth.form.createdToastBody") });
      }
      navigate(nextPath(), { replace: true });
    } catch (error: unknown) {
      // The API words its errors for people ("Wrong email or password.", ...); errorText translates them.
      toast({
        title: t("auth.form.errorTitle"),
        description: errorText(error),
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };


  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-card rounded-2xl p-8 border border-border shadow-soft"
    >
      <div className="text-center mb-8">
        <h2 className="text-2xl font-bold text-foreground mb-2">
          {isLogin ? t("auth.form.welcomeBack") : role === "farmer" ? t("auth.form.createFarmer") : t("auth.form.createConsumer")}
        </h2>
        <p className="text-muted-foreground">
          {isLogin
            ? t("auth.form.welcomeBackBody")
            : role === "farmer"
              ? t("auth.form.joinFarmer")
              : t("auth.form.joinConsumer")}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {!isLogin && (
          <>
            <div className="space-y-2">
              <Label htmlFor="fullName">{t("auth.form.fullName")}</Label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="fullName"
                  name="fullName"
                  placeholder={t("auth.form.fullNamePlaceholder")}
                  value={formData.fullName}
                  onChange={handleInputChange}
                  className={`pl-10 ${errors.fullName ? "border-destructive" : ""}`}
                />
              </div>
              {errors.fullName && (
                <p className="text-sm text-destructive">{errors.fullName}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="phone">{t("auth.form.phone")}</Label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="phone"
                    name="phone"
                    placeholder="+91"
                    value={formData.phone}
                    onChange={handleInputChange}
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="location">{t("auth.form.location")}</Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="location"
                    name="location"
                    placeholder={t("auth.form.locationPlaceholder")}
                    value={formData.location}
                    onChange={handleInputChange}
                    className="pl-10"
                  />
                </div>
              </div>
            </div>
          </>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">{t("auth.form.email")}</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              id="email"
              name="email"
              type="email"
              placeholder={t("auth.form.emailPlaceholder")}
              value={formData.email}
              onChange={handleInputChange}
              className={`pl-10 ${errors.email ? "border-destructive" : ""}`}
            />
          </div>
          {errors.email && (
            <p className="text-sm text-destructive">{errors.email}</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">{t("auth.form.password")}</Label>
            {isLogin && (
              <Link to="/forgot-password" className="text-sm text-primary hover:underline underline-offset-4">
                {t("auth.form.forgot")}
              </Link>
            )}
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              placeholder={t("auth.form.passwordPlaceholder")}
              value={formData.password}
              onChange={handleInputChange}
              className={`pl-10 pr-10 ${errors.password ? "border-destructive" : ""}`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? t("auth.form.hidePassword") : t("auth.form.showPassword")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
          {errors.password && (
            <p className="text-sm text-destructive">{errors.password}</p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              {isLogin ? t("auth.form.loggingIn") : t("auth.form.creating")}
            </>
          ) : (
            <>{isLogin ? t("auth.form.logIn") : t("auth.form.create")}</>
          )}
        </Button>
      </form>

      <div className="mt-6 text-center">
        <p className="text-muted-foreground">
          {isLogin ? t("auth.form.noAccount") : t("auth.form.haveAccount")}{" "}
          <button
            type="button"
            onClick={() => {
              setIsLogin(!isLogin);
              setErrors({});
            }}
            className="text-primary hover:underline font-medium"
          >
            {isLogin ? t("auth.form.signUp") : t("auth.form.logIn")}
          </button>
        </p>
      </div>
    </motion.div>
  );
}
