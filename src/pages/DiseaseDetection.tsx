import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, LogIn, ScanLine } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { UploadCard, type UploadValues } from "@/components/disease/UploadCard";
import { DiagnosisResultCard } from "@/components/disease/DiagnosisResultCard";
import { ScanHistory } from "@/components/disease/ScanHistory";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/hooks/use-toast";
import { loginPath } from "@/lib/authRedirect";
import { compressImage } from "@/lib/compressImage";
import { diagnosisApi, type Diagnosis } from "@/lib/diagnosisApi";

function Header() {
  return (
    <section className="pt-28 pb-8 md:pt-32 bg-gradient-to-b from-primary/10 to-background">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-medium">
          <ScanLine className="w-4 h-4" /> AI Crop Doctor
        </div>
        <h1 className="font-display text-3xl md:text-5xl font-bold text-foreground mt-4">Crop Disease Detection</h1>
        <p className="text-muted-foreground mt-3 max-w-2xl">
          Upload a photo of a sick plant and get a likely diagnosis with organic and chemical treatment options, in
          English or Hindi.
        </p>
      </div>
    </section>
  );
}

export default function DiseaseDetection() {
  const { user, loading: sessionLoading } = useSession();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [selected, setSelected] = useState<Diagnosis | null>(null);
  const [selectedImage, setSelectedImage] = useState<string | undefined>();
  const resultRef = useRef<HTMLDivElement>(null);

  const history = useQuery({
    queryKey: ["diagnoses", user?.id],
    queryFn: diagnosisApi.list,
    enabled: Boolean(user),
  });

  const scan = useMutation({
    mutationFn: async ({ file, cropHint, language }: UploadValues) =>
      diagnosisApi.create({ photo: await compressImage(file), cropHint: cropHint || undefined, language }),
    onSuccess: (diagnosis) => {
      setSelected(diagnosis);
      queryClient.invalidateQueries({ queryKey: ["diagnoses"] });
    },
  });

  const remove = useMutation({
    mutationFn: (diagnosis: Diagnosis) => diagnosisApi.remove(diagnosis.id),
    onSuccess: (_data, diagnosis) => {
      if (selected?.id === diagnosis.id) setSelected(null);
      queryClient.invalidateQueries({ queryKey: ["diagnoses"] });
      toast({ title: "Scan deleted" });
    },
    onError: (error) => toast({ title: "Could not delete", description: error.message, variant: "destructive" }),
  });

  // On phones the result sits below the form and history; bring it into view.
  useEffect(() => {
    if (!scan.isPending && !selected) return;
    if (window.matchMedia("(max-width: 1023px)").matches) {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [scan.isPending, selected]);

  // Load the full-size photo of whichever scan is on screen.
  useEffect(() => {
    if (!selected) return setSelectedImage(undefined);
    let url: string | undefined;
    let cancelled = false;
    diagnosisApi
      .imageUrl(selected.id, "full")
      .then((u) => {
        url = u;
        if (!cancelled) setSelectedImage(u);
      })
      .catch(() => setSelectedImage(undefined));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [selected]);

  let body: React.ReactNode;
  if (sessionLoading) {
    body = <Skeleton className="h-96 w-full rounded-xl" />;
  } else if (!user) {
    body = (
      <div className="bg-card rounded-xl shadow-card border border-border p-8 text-center max-w-lg mx-auto">
        <LogIn className="w-10 h-10 text-primary mx-auto" />
        <h2 className="font-display text-xl font-semibold mt-4">Log in to check your crops</h2>
        <p className="text-muted-foreground mt-2">
          A free account keeps a history of your scans so you can track how a disease develops.
        </p>
        <Button asChild className="mt-6">
          <Link to={loginPath("/disease-detection")}>Log in or sign up</Link>
        </Button>
      </div>
    );
  } else {
    body = (
      <div className="grid lg:grid-cols-5 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <UploadCard busy={scan.isPending} onSubmit={(values) => scan.mutate(values)} />
          <ScanHistory
            items={history.data}
            loading={history.isLoading}
            selectedId={selected?.id ?? null}
            onSelect={setSelected}
            onDelete={(d) => remove.mutate(d)}
          />
        </div>
        <div className="lg:col-span-3 scroll-mt-24" ref={resultRef}>
          {scan.isError && (
            <div className="flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 mb-6" role="alert">
              <AlertCircle className="w-5 h-5 text-destructive shrink-0" />
              <p className="text-sm text-foreground">{scan.error.message}</p>
            </div>
          )}
          {scan.isPending ? (
            <div className="space-y-4" aria-busy>
              <Skeleton className="h-48 w-full rounded-xl" />
              <Skeleton className="h-72 w-full rounded-xl" />
              <p className="text-sm text-muted-foreground text-center">
                Looking closely at your photo. This usually takes 5 to 15 seconds.
              </p>
            </div>
          ) : selected ? (
            <DiagnosisResultCard diagnosis={selected} imageUrl={selectedImage} />
          ) : (
            <div className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">
              Your diagnosis will appear here.
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <Header />
      <section className="pb-16">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">{body}</div>
      </section>
      <Footer />
    </div>
  );
}
