"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Picked = { brand: string; collection: string; product: string; metal: string };

/** The Find address for a choice: a collection keeps its brand; product and metal narrow it. */
function findHref(o: Picked, typed: { q: string; by: string } | null) {
  const p = new URLSearchParams();
  if (o.collection) {
    p.set("by", "collection");
    p.set("q", o.collection);
    if (o.brand) p.set("brand", o.brand);
  } else if (o.brand) {
    p.set("by", "brand");
    p.set("q", o.brand);
  } else if (typed?.q) {
    p.set("by", typed.by);
    p.set("q", typed.q);
  }
  if (o.product) p.set("product", o.product);
  if (o.metal) p.set("metal", o.metal);
  const qs = p.toString();
  return qs ? `/find?${qs}` : "/find";
}

/**
 * Brand, Collection, Product and Metal dropdowns for Find. Picking a brand shows its rows
 * and narrows the other lists to that brand; product and metal narrow whatever is chosen.
 */
export function BrandCollectionPicker({
  brands,
  collections,
  products = [],
  metals = [],
  brand,
  collection,
  product = "",
  metal = "",
  typed = null,
}: {
  brands: [string, number][];
  collections: [string, number][];
  products?: [string, number][];
  metals?: [string, number][];
  brand: string;
  collection: string;
  product?: string;
  metal?: string;
  typed?: { q: string; by: string } | null;
}) {
  const router = useRouter();
  const now: Picked = { brand, collection, product, metal };
  const go = (change: Partial<Picked>) => router.push(findHref({ ...now, ...change }, typed));
  const pick = (label: string, value: string, list: [string, number][], all: string, onPick: (v: string) => void, width: number) => (
    <select className="input" style={{ width: "auto", maxWidth: width }} value={value} onChange={(e) => onPick(e.target.value)} aria-label={label} disabled={!list.length && !value}>
      <option value="">{all}</option>
      {list.map(([v, n]) => (
        <option key={v} value={v}>
          {v} ({n})
        </option>
      ))}
      {value && !list.some(([v]) => v === value) && <option value={value}>{value}</option>}
    </select>
  );
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 text-[13.5px]">
      {pick("Brand", brand, brands, "All brands", (v) => go({ brand: v, collection: "" }), 260)}
      {pick("Collection", collection, collections, brand ? `All ${brand} collections` : "All collections", (v) => go({ collection: v }), 300)}
      {pick("Product", product, products, "All products", (v) => go({ product: v }), 220)}
      {pick("Metal", metal, metals, "All metals", (v) => go({ metal: v }), 180)}
    </div>
  );
}

/**
 * Brand and Collection dropdowns inside a search form (named brand and collection): the
 * collection list follows the brand chosen, before the form is sent.
 */
export function BrandCollectionSelects({ byBrand, brand: startBrand, collection: startCollection }: { byBrand: Record<string, string[]>; brand: string; collection: string }) {
  const [brand, setBrand] = useState(startBrand);
  const [collection, setCollection] = useState(startCollection);
  const brands = Object.keys(byBrand).filter(Boolean).sort((a, b) => a.localeCompare(b));
  const collections = brand ? (byBrand[brand] ?? []) : [...new Set(Object.values(byBrand).flat())].sort((a, b) => a.localeCompare(b));
  return (
    <>
      <select
        className="input"
        name="brand"
        value={brand}
        onChange={(e) => {
          setBrand(e.target.value);
          setCollection("");
        }}
        aria-label="Brand"
      >
        <option value="">All brands</option>
        {brands.map((b) => (
          <option key={b}>{b}</option>
        ))}
      </select>
      <select className="input" name="collection" value={collection} onChange={(e) => setCollection(e.target.value)} aria-label="Collection" disabled={!collections.length}>
        <option value="">{brand ? `All ${brand} collections` : "All collections"}</option>
        {collections.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    </>
  );
}
