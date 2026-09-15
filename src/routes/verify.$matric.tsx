import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BadgeCheck, ShieldAlert } from "lucide-react";
import akceLogo from "@/assets/akce-logo.asset.json";
import { verifyStudentCard } from "@/lib/idcards.functions";

export const Route = createFileRoute("/verify/$matric")({
  component: VerifyPage,
  head: () => ({
    meta: [
      { title: "Verify a Student Card | AKCOE" },
      { name: "description", content: "Confirm that an Aminu Kano College of Education student identity card is genuine and currently valid." },
      { property: "og:title", content: "Verify a Student Card | AKCOE" },
      { property: "og:description", content: "Confirm that an AKCOE student identity card is genuine and currently valid." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function VerifyPage() {
  const { matric } = Route.useParams();
  const verify = useServerFn(verifyStudentCard);
  const q = useQuery({ queryKey: ["verify-card", matric], queryFn: () => verify({ data: { matric } }) });

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-12">
      <div className="mb-6 flex items-center gap-3">
        <img src={akceLogo.url} alt="" className="size-12 object-contain" />
        <div>
          <h1 className="font-serif text-xl font-bold">Aminu Kano College of Education</h1>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Card verification</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-mono">{matric}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {q.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : q.data?.valid ? (
            <>
              <div className="flex items-center gap-2 text-emerald-600">
                <BadgeCheck className="h-5 w-5" />
                <span className="font-semibold">Valid student card</span>
              </div>
              <dl className="grid grid-cols-[7rem_1fr] gap-y-1 text-sm">
                <dt className="text-muted-foreground">Name</dt><dd className="uppercase">{q.data.full_name ?? "—"}</dd>
                <dt className="text-muted-foreground">Matric No.</dt><dd className="font-mono">{q.data.matric_number}</dd>
                <dt className="text-muted-foreground">Programme</dt><dd>{q.data.programme ?? "—"}</dd>
                <dt className="text-muted-foreground">Level</dt><dd>{q.data.level ?? "—"}</dd>
              </dl>
            </>
          ) : (
            <div className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" />
              <span className="font-semibold">Not a valid student card</span>
            </div>
          )}
          <p className="pt-2 text-xs text-muted-foreground">
            This page shows only whether the card is genuine. No results or personal records are published here.
          </p>
        </CardContent>
      </Card>

      <Link to="/" className="mt-6 text-sm text-primary underline">Back to the college website</Link>
    </main>
  );
}
