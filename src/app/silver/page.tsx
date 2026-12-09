import { BatchView } from "@/components/batch-view";

export default async function SilverPage({ searchParams }: PageProps<"/silver">) {
  const { batch } = await searchParams;
  return <BatchView kind="silver" batchId={typeof batch === "string" ? batch : undefined} />;
}
