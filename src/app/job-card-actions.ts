"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/accounts";
import { updateDb } from "@/lib/db";
import { cleanJobCard } from "@/lib/job-card";
import { skuKey } from "@/lib/photos";
import type { JobCard } from "@/lib/types";
import { viewer } from "@/lib/viewer";

/** Keep what the owner typed on an SKU's job card. The owner and admins only: it holds rates. */
export async function saveJobCard(sku: string, card: JobCard): Promise<{ error?: string; message?: string }> {
  const v = await viewer();
  if (v?.role !== "owner") return { error: "Only the owner can change job cards." };
  const K = skuKey(String(sku ?? "").slice(0, 80));
  if (!K) return { error: "Choose an SKU first." };
  const clean = cleanJobCard(card);
  await updateDb((db) => {
    db.jobCards ??= {};
    db.jobCards[K] = { ...clean, updatedAt: new Date().toISOString(), by: v.name };
    if (v.name !== "Owner") logActivity(db, { by: v.name, role: "owner", text: `changed the job card of ${K}` });
  });
  revalidatePath("/job-card");
  return { message: "Job card saved." };
}
