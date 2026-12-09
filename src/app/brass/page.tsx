import { BatchView } from "@/components/batch-view";

export default async function BrassPage({ searchParams }: PageProps<"/brass">) {
  const { batch } = await searchParams;
  return <BatchView kind="brass" batchId={typeof batch === "string" ? batch : undefined} />;
}
