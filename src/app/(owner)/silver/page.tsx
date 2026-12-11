import { BatchView } from "@/components/batch-view";
import { requirePage } from "@/lib/viewer";

export default async function SilverPage({ searchParams }: PageProps<"/silver">) {
  await requirePage("silver");
  const { batch } = await searchParams;
  return <BatchView kind="silver" batchId={typeof batch === "string" ? batch : undefined} />;
}
