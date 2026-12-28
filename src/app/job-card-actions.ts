"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/accounts";
import { updateDb } from "@/lib/db";
import { cleanJobCard, jobCardKey } from "@/lib/job-card";
import type { JobCard, JobCardPrint } from "@/lib/types";
import { viewer } from "@/lib/viewer";

const PRINTS_KEPT = 5000;
const short = (v: unknown, max = 80) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * Note that a job card was printed: by whom, when, which SKU, batch and order date, its INV NO
 * and order qty. Anyone who can open job cards (the owner, admins, staff given Job cards).
 */
export async function recordJobCardPrint(info: Omit<JobCardPrint, "at" | "by" | "role">): Promise<{ print?: JobCardPrint; error?: string }> {
  const v = await viewer();
  if (!v || (v.role === "staff" && !v.areas.includes("jobcard"))) return { error: "Please sign in again." };
  const sku = short(info?.sku);
  if (!sku) return { error: "No SKU on this card." };
  const print: JobCardPrint = {
    at: new Date().toISOString(),
    by: v.role === "owner" ? v.name : v.me.name,
    role: v.role,
    sku,
    innovSku: short(info.innovSku) || undefined,
    batch: short(info.batch),
    orderDate: short(info.orderDate),
    invNo: short(info.invNo),
    pieces: Number.isFinite(Number(info.pieces)) ? Math.max(0, Math.round(Number(info.pieces))) : 0,
    layout: short(info.layout, 30),
  };
  await updateDb((db) => {
    const list = (db.jobCardPrints ??= []);
    list.push(print);
    if (list.length > PRINTS_KEPT) list.splice(0, list.length - PRINTS_KEPT);
  });
  return { print };
}

/**
 * Keep what the owner typed on an SKU's job card: for one order date when the card is
 * printed for a date, else for the SKU. The owner and admins only: it holds rates.
 */
export async function saveJobCard(sku: string, card: JobCard, dateKey = ""): Promise<{ error?: string; message?: string }> {
  const v = await viewer();
  if (v?.role !== "owner") return { error: "Only the owner can change job cards." };
  const K = jobCardKey(String(sku ?? "").slice(0, 80), String(dateKey ?? ""));
  if (!K || K.startsWith("@")) return { error: "Choose an SKU first." };
  const clean = cleanJobCard(card);
  await updateDb((db) => {
    db.jobCards ??= {};
    db.jobCards[K] = { ...clean, updatedAt: new Date().toISOString(), by: v.name };
    if (v.name !== "Owner") logActivity(db, { by: v.name, role: "owner", text: `changed the job card of ${K}` });
  });
  revalidatePath("/job-card");
  return { message: "Job card saved." };
}
