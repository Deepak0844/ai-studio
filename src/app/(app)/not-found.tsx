import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/ui/primitives/button";
import { EmptyState } from "@/ui/states/empty-state";
import { LinkBusy } from "@/ui/primitives/link-pending";

export default function NotFound() {
  return (
    <EmptyState
      icon={FileQuestion}
      title="Page not found"
      body="The link may be old, or the item was deleted."
      action={
        <Button asChild variant="secondary">
          <Link href="/">Go home<LinkBusy /></Link>
        </Button>
      }
    />
  );
}
