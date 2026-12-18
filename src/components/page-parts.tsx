"use client";

import { SheetLevels } from "./access-control";
import { AccessPicker } from "./access-picker";
import { BatchStatCards, MetalByStep } from "./batch-stats";
import { BatchPicker } from "./batch-picker";
import { FormDialog } from "./client";
import { ColumnChart } from "./column-chart";
import { LineChart } from "./line-chart";
import { PhotoGrid } from "./photo-grid";
import { CredentialDialog } from "./portal-forms";
import { SampleTable } from "./sample-table";
import { SheetGrid } from "./sheet-grid";
import { SheetWatch } from "./sheet-watch";
import { SkuTable } from "./tables";

const PARTS = [SheetLevels, AccessPicker, BatchStatCards, MetalByStep, BatchPicker, FormDialog, ColumnChart, LineChart, PhotoGrid, CredentialDialog, SampleTable, SheetGrid, SheetWatch, SkuTable];

/**
 * Shows nothing. It makes the tables, charts and forms of every page download with the
 * menu (about 60 KB, once), so opening a page never needs a second trip to the server to
 * fetch its scripts. Add a page's larger browser-side parts here.
 */
export function PageParts() {
  return <template data-parts={PARTS.length} />;
}
