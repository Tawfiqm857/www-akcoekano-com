import { createFileRoute } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/portal/PageHeader";
import { DocumentUploader } from "@/components/portal/DocumentUploader";

export const Route = createFileRoute("/_authenticated/documents")({
  component: DocumentsPage,
});

function DocumentsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="My Documents"
        description="Credentials and receipts you have sent to the college. Staff review each one and tell you if a re-upload is needed."
      />
      <Card className="rounded-2xl">
        <CardContent className="p-5">
          <DocumentUploader title="Uploaded documents" />
        </CardContent>
      </Card>
    </div>
  );
}
