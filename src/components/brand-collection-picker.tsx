"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const enc = encodeURIComponent;

/**
 * Brand and Collection dropdowns for Find. Picking a brand shows its rows and narrows the
 * collection list to that brand's collections; picking a collection shows its rows.
 */
export function BrandCollectionPicker({
  brands,
  collections,
  brand,
  collection,
}: {
  brands: [string, number][];
  collections: [string, number][];
  brand: string;
  collection: string;
}) {
  const router = useRouter();
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 text-[13.5px]">
      <select
        className="input max-w-[260px]"
        style={{ width: "auto" }}
        value={brand}
        onChange={(e) => router.push(e.target.value ? `/find?by=brand&q=${enc(e.target.value)}` : "/find")}
        aria-label="Brand"
      >
        <option value="">All brands</option>
        {brands.map(([b, n]) => (
          <option key={b} value={b}>
            {b} ({n})
          </option>
        ))}
      </select>
      <select
        className="input max-w-[300px]"
        style={{ width: "auto" }}
        value={collection}
        onChange={(e) => {
          const c = e.target.value;
          router.push(c ? `/find?by=collection&q=${enc(c)}${brand ? `&brand=${enc(brand)}` : ""}` : brand ? `/find?by=brand&q=${enc(brand)}` : "/find");
        }}
        aria-label="Collection"
        disabled={!collections.length}
      >
        <option value="">{brand ? `All ${brand} collections` : "All collections"}</option>
        {collections.map(([c, n]) => (
          <option key={c} value={c}>
            {c} ({n})
          </option>
        ))}
      </select>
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
