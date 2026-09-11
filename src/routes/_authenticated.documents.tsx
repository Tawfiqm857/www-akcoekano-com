import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/portal/PageHeader";
import { DocumentUploader } from "@/components/portal/DocumentUploader";
import { getPortalUser } from "@/lib/portal.functions";

export const Route = createFileRoute("/_authenticated/documents")({
  component: DocumentsPage,
});

function DocumentsPage() {
  const getUser = useServerFn(getPortalUser);
  const { data: user } = useQuery({
    queryKey: ["portal", "user"],
    queryFn: () => getUser(),
    staleTime: 60_000,
  });
  const audience = user?.roles.includes("student") ? "student" : "applicant";

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Documents"
        description="Credentials and receipts you have sent to the college. Staff review each one and tell you if a re-upload is needed."
      />
      <Card className="rounded-2xl">
        <CardContent className="p-5">
          <DocumentUploader title="Uploaded documents" audience={audience} />
        </CardContent>
      </Card>
    </div>
  );
}
