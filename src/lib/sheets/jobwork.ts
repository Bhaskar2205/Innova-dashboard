import { toNumber } from "../csv";

/**
 * Parser for the BRASS JOB-WORK tab of the outside-orders sheet.
 *
 * Layout (rows are 0-based here):
 *   row 0: vendor contact / OLD PENDING balance per vendor block
 *   row 1: TOTAL payment row per vendor block
 *   row 2: column headers
 *   row 3+: one line per design / dye
 * Each vendor block is 8 columns around its RATE header:
 *   issued, received, reject, pending-to-receive, RATE, total payment, paid, payment due
 */

export type VendorLine = {
  sr: string;
  date: string;
  collection: string;
  design: string;
  issued: number;
  received: number;
  rejected: number;
  pending: number;
  rate: number | null;
  payment: number;
  paid: number;
  due: number;
};

export type Vendor = {
  name: string;
  slug: string;
  phone: string;
  issued: number;
  received: number;
  rejected: number;
  pending: number;
  totalPayment: number;
  paid: number;
  due: number;
  oldBalance: number;
  lines: VendorLine[];
};

export type JobLine = {
  sr: string;
  date: string;
  collection: string;
  design: string;
  order: number | null;
  castingPlanned: number | null;
  castingWeight: number | null;
  castingReceived: number | null;
  castingPending: number | null;
  castingInHand: number | null;
  shipped: number | null;
  withVendors: number;
  note: string;
};

export type JobWorkData = {
  vendors: Vendor[];
  lines: JobLine[];
  totals: {
    issued: number;
    received: number;
    rejected: number;
    pending: number;
    totalPayment: number;
    paid: number;
    due: number;
    oldBalance: number;
  };
};

const norm = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
const n0 = (v: string | undefined) => toNumber(v) ?? 0;

export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function cleanVendorName(raw: string) {
  return raw
    .replace(/^\s*issue(e?d)?\s*/i, "")
    .replace(/^\s*received\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseJobWork(rows: string[][]): JobWorkData {
  const headerRow = rows.findIndex((r, i) => i < 10 && r.some((c) => norm(c) === "RATE") && r.some((c) => norm(c) === "COLLECTION"));
  if (headerRow < 0) throw new Error("Could not find the header row (COLLECTION, RATE) in the job-work tab.");
  const H = rows[headerRow].map(norm);
  const top = rows[headerRow - 2] ?? [];
  const totalRow = rows[headerRow - 1] ?? [];
  const col = (name: string) => H.indexOf(name);

  const c = {
    sr: 0,
    date: col("DATE"),
    collection: col("COLLECTION"),
    design: col("DYE NO"),
    order: col("ORDER"),
    casting: col("CASTING"),
    weight: col("WEIGHT"),
    qty: col("QTY"),
    pendingQty: col("PENDING QTY"),
    inHand: H.findIndex((h) => h.startsWith("CASTING IN HAND")),
    shipped: col("SHIPPED"),
  };

  const rateCols = H.map((h, i) => (h === "RATE" ? i : -1)).filter((i) => i >= 4);

  const dataRows = rows.slice(headerRow + 1).filter((r) => {
    const design = (r[c.design] ?? "").trim();
    const coll = (r[c.collection] ?? "").trim();
    return coll !== "" || design !== "";
  });

  const vendors: Vendor[] = rateCols.map((rc) => {
    const issueCol = rc - 4;
    const rawName =
      [rows[headerRow][issueCol], top[issueCol], rows[headerRow][rc - 3]].map((s) => cleanVendorName(s ?? "")).find((s) => s) ??
      `Vendor ${rc}`;
    let phone = "";
    for (let i = issueCol - 1; i < rc; i++) {
      const digits = (top[i] ?? "").replace(/\D/g, "");
      if (digits.length >= 10 && digits.length <= 12) phone = digits.slice(-10);
    }
    const oldBalance = norm(top[rc]).startsWith("OLD PENDING") ? n0(top[rc + 1]) : 0;
    const lines: VendorLine[] = [];
    for (const r of dataRows) {
      const line: VendorLine = {
        sr: (r[c.sr] ?? "").trim(),
        date: (r[c.date] ?? "").trim(),
        collection: (r[c.collection] ?? "").trim(),
        design: (r[c.design] ?? "").trim(),
        issued: n0(r[issueCol]),
        received: n0(r[issueCol + 1]),
        rejected: n0(r[issueCol + 2]),
        pending: n0(r[issueCol + 3]),
        rate: toNumber(r[rc]),
        payment: n0(r[rc + 1]),
        paid: n0(r[rc + 2]),
        due: n0(r[rc + 3]),
      };
      if (line.issued || line.received || line.rejected || line.pending || line.payment || line.paid || line.due) lines.push(line);
    }
    const sum = (k: keyof VendorLine) => lines.reduce((a, l) => a + (Number(l[k]) || 0), 0);
    const hasTotalRow = norm(totalRow[rc]) === "TOTAL";
    return {
      name: rawName,
      slug: slugify(rawName),
      phone,
      issued: sum("issued"),
      received: sum("received"),
      rejected: sum("rejected"),
      // Net, as the sheet's own "Pending To Receive" column adds up (lines where more came back are negative).
      pending: sum("pending"),
      totalPayment: hasTotalRow ? n0(totalRow[rc + 1]) : sum("payment"),
      paid: hasTotalRow ? n0(totalRow[rc + 2]) : sum("paid"),
      due: hasTotalRow ? n0(totalRow[rc + 3]) : sum("due") + oldBalance,
      oldBalance,
      lines,
    };
  });

  const lines: JobLine[] = dataRows.map((r, idx) => {
    const withVendors = rateCols.reduce((a, rc) => a + n0(r[rc - 1]), 0);
    const remarkCol = H.indexOf("REMARK");
    return {
      sr: (r[c.sr] ?? "").trim() || String(idx + 1),
      date: (r[c.date] ?? "").trim(),
      collection: (r[c.collection] ?? "").trim(),
      design: (r[c.design] ?? "").trim(),
      order: toNumber(r[c.order]),
      castingPlanned: toNumber(r[c.casting]),
      castingWeight: toNumber(r[c.weight]),
      castingReceived: toNumber(r[c.qty]),
      castingPending: toNumber(r[c.pendingQty]),
      castingInHand: c.inHand >= 0 ? toNumber(r[c.inHand]) : null,
      shipped: c.shipped >= 0 ? toNumber(r[c.shipped]) : null,
      withVendors,
      note: remarkCol >= 0 ? (r[remarkCol] ?? "").trim() : "",
    };
  });

  const t = (k: keyof Vendor) => vendors.reduce((a, v) => a + (Number(v[k]) || 0), 0);
  return {
    vendors,
    lines,
    totals: {
      issued: t("issued"),
      received: t("received"),
      rejected: t("rejected"),
      pending: t("pending"),
      totalPayment: t("totalPayment"),
      paid: t("paid"),
      due: t("due"),
      oldBalance: t("oldBalance"),
    },
  };
}
