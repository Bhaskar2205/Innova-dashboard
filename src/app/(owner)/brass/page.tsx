import { BatchView } from "@/components/batch-view";
import { requirePage } from "@/lib/viewer";

export default async function BrassPage({ searchParams }: PageProps<"/brass">) {
  const v = await requirePage("brass");
  const { batch } = await searchParams;
  return <BatchView kind="brass" batchId={typeof batch === "string" ? batch : undefined} owner={v.role === "owner"} />;
}
