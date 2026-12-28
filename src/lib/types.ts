export const ORDER_STATUSES = ["On track", "At risk", "Late", "On hold", "Dispatched"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type Order = {
  id: string;
  client: string;
  country: string;
  product: string;
  metal: string;
  stone: string;
  stonesPerPc: number;
  qty: number;
  value: number;
  orderDate: string;
  dueDate: string;
  stageNo: number;
  unit: string;
  status: OrderStatus;
  notes: string;
};

export type Stage = {
  no: number;
  name: string;
  what: string;
  mode: string;
  capacity: number | null;
  avgDays: number;
  unit: string;
};

export type WeeklyOutput = {
  id: string;
  weekStart: string;
  cast: number;
  set: number;
  qcPassed: number;
  qcRejected: number;
  dispatched: number;
};

export type Stone = {
  id: string;
  name: string;
  roughIn: number;
  polishedOut: number;
  stock: number;
};

export type StoneMove = {
  id: string;
  date: string;
  stoneId: string;
  change: number;
  note: string;
};

export type QcEntry = {
  id: string;
  date: string;
  defect: string;
  stage: string;
  pcs: number;
  orderId: string;
  note: string;
};

export const TASK_STATUSES = ["Pending", "Called", "Done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export type Task = {
  id: string;
  phone: string;
  name: string;
  task: string;
  deadline: string;
  lastUpdate: string;
  status: TaskStatus;
  createdAt: string;
};

export type OpenItem = {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
};

export type SheetTab = { gid: string; name: string };

/** "expenses": sheets linked for the Expenses page, which became Attendance; kept so they still show on Data & setup. */
export type SourceKind = "jobwork" | "silver" | "brass" | "sampling" | "expenses" | "attendance";

export type Source = {
  id: string;
  label: string;
  kind: SourceKind;
  spreadsheetId: string;
  tabs: SheetTab[];
  /** Only count rows whose METAL cell equals this (upper case). Used for brass. */
  metalFilter?: string;
};

/* ---------- Inventory ---------- */

export const INVENTORY_CATEGORIES = ["Metal", "Stones", "Findings", "Packaging", "Plating & chemicals", "Tools & consumables", "Finished goods", "Other"] as const;
export const INVENTORY_UNITS = ["g", "kg", "pcs", "pairs", "ct", "ml", "L", "m", "sets"] as const;

export type InventoryItem = {
  id: string;
  name: string;
  category: string;
  unit: string;
  /** Warn when stock falls to this or below. 0 = no warning. */
  reorderLevel: number;
  location: string;
  note: string;
  archived?: boolean;
  createdAt: string;
};

/** in = received, out = issued or used, count = physical count (the change makes stock match it). */
export type StockMoveKind = "in" | "out" | "count";

export type StockMove = {
  id: string;
  itemId: string;
  kind: StockMoveKind;
  /** Signed change to stock: + for in, − for out, either for a count. */
  change: number;
  date: string;
  /** Order, supplier, job worker or bill number. */
  ref: string;
  note: string;
  /** Who entered it: "Owner" or the staff member's name. */
  by: string;
  at: string;
};

/* ---------- Portals: staff and clients ---------- */

/**
 * The dashboard tabs a staff member can be given, in the order of the menu. Each one opens
 * that dashboard page (href) for them; five also have a quick-entry screen in the staff
 * portal (Sampling, Orders, Inventory, Production, Quality). Keys are stored, so never rename one.
 * Staff & entries, Staff access, How portals work and Data & setup are the owner's only.
 */
export const STAFF_AREAS = [
  { key: "overview", label: "Overview", hi: "ओवरव्यू", href: "/" },
  { key: "find", label: "Find SKU, brand…", hi: "खोजें", href: "/find" },
  { key: "sampling", label: "Sampling", hi: "सैंपलिंग", href: "/sampling" },
  { key: "silver", label: "Silver batches", hi: "सिल्वर बैच", href: "/silver" },
  { key: "brass", label: "Brass batches", hi: "ब्रास बैच", href: "/brass" },
  { key: "jobwork", label: "Job workers", hi: "जॉब वर्कर", href: "/job-workers" },
  { key: "photos", label: "Product photos", hi: "प्रोडक्ट फ़ोटो", href: "/product-photos" },
  { key: "jobcard", label: "Job cards", hi: "जॉब कार्ड", href: "/job-card" },
  // "expenses" (the Expenses page, now gone) is no longer offered; staff who had it simply lose it.
  { key: "attendance", label: "Attendance", hi: "हाज़िरी", href: "/attendance" },
  { key: "orders", label: "Orders", hi: "ऑर्डर", href: "/orders" },
  { key: "stock", label: "Inventory", hi: "स्टॉक", href: "/inventory" },
  { key: "production", label: "Production", hi: "उत्पादन", href: "/production" },
  { key: "stones", label: "Stones", hi: "स्टोन", href: "/stones" },
  { key: "qc", label: "Quality", hi: "रिजेक्शन", href: "/quality" },
  { key: "tasks", label: "Follow-up calls", hi: "फ़ॉलो-अप कॉल", href: "/tasks" },
  { key: "shipments", label: "Shipments", hi: "शिपमेंट", href: "/shipments" },
  { key: "clients", label: "Client requests", hi: "क्लाइंट रिक्वेस्ट", href: "/clients" },
] as const;
export type StaffArea = (typeof STAFF_AREAS)[number]["key"];

export type StaffMember = {
  id: string;
  name: string;
  /** scrypt hash of the 6-digit PIN; the PIN itself is never stored. */
  pinHash: string;
  active: boolean;
  createdAt: string;
  lastSeenAt?: string;
  /** What they may do in the staff portal. Missing for staff added before access could be chosen (see staffAreas). */
  access?: StaffArea[];
  /** Older switch for sampling alone, from before access could be chosen. Read by staffAreas only. */
  sampling?: boolean;
  /** Sheet pages they may edit, by linked sheet (Source id): every column, or only some (by column name). */
  sheets?: Record<string, SheetAccess>;
  /** Raised when the PIN is reset or access removed, which signs out old sessions. */
  v: number;
};

/**
 * A staff member asking for a locked tab or sheet. what: the area's key, or "sheet-<Source id>".
 * Removed once it is open to them; declined = the owner said not now (they can ask again).
 */
export type AccessRequest = { id: string; staffId: string; what: string; at: string; declined?: boolean };

/**
 * Rows one staff member may see and change on a sheet, on every tab: rows whose `col` cell
 * is one of `values` (case and extra spaces ignored), or rows by their number in the sheet.
 */
export type RowLimit = { by: "value"; col: string; values: string[] } | { by: "numbers"; ranges: { from: number; to: number }[] };

/**
 * What they may change. "all": every column staff may see. "some": only the listed columns (names from the header row); none listed = see only.
 * rows: only these rows (none = every row). see: only these columns are shown (none = every column not hidden from staff).
 */
export type SheetAccess = { mode: "all" | "some"; cols: string[]; rows?: RowLimit; see?: string[] };

/**
 * What one column holds, by column name, for every tab of a sheet: one kind of value per
 * cell. "person" is a dropdown of names; "choice" a dropdown of the listed options.
 */
/** A list people can add to from a dropdown's + button. */
export type ListName = "brands" | "collections" | "issuedTo" | "products" | "metals" | "statuses" | "platings";

/**
 * What a sheet column holds. "brand" and "collection" are dropdowns of the brands and
 * collections found in every sheet; a collection cell offers that row's brand's collections.
 * add: the dropdown has a + button that adds a new name to that list.
 */
export type ColumnRule = { type?: "text" | "number" | "date" | "choice" | "person" | "brand" | "collection"; options?: string[]; required?: boolean; add?: ListName };

/** A department: its steps, how many days an SKU may stay in them, and who is called. */
export type Department = { id: string; name: string; steps: string[]; days: number; person: string; phone: string };

/** One change to an SKU made in a sheet page, for its history. */
export type HistoryEvent = { at: string; by: string; tab: string; row: number; col: string; from: string; to: string };

/** The owner's choices for one linked sheet's page. */
export type SheetSettings = {
  /** Column types and required columns, by column name. */
  columns?: Record<string, ColumnRule>;
  /** Columns hidden from staff, by name. Missing until the owner changes it: then money and phone columns are hidden. */
  ownerOnly?: string[];
  /** Header row (1 = first row) per tab gid, when the owner picked it instead of the one found automatically. */
  headerRows?: Record<string, number>;
};

export type ClientAccount = {
  id: string;
  name: string;
  loginId: string;
  passHash: string;
  /** Names that mean this client in orders (Client) and the sampling sheet (BRAND), matched ignoring case. */
  matches: string[];
  contact: string;
  active: boolean;
  createdAt: string;
  lastSeenAt?: string;
  v: number;
};

export const REQUEST_KINDS = ["New order", "New sample", "Sample feedback", "Question"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
export const REQUEST_STATUSES = ["New", "Seen", "Accepted", "Done", "Declined"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export type ClientRequest = {
  id: string;
  clientId: string;
  clientName: string;
  kind: RequestKind;
  title: string;
  details: string;
  qty: number;
  targetDate: string;
  /** Sample or product SKU the request is about. */
  sku: string;
  status: RequestStatus;
  /** Owner's reply, shown to the client. */
  reply: string;
  /** Set when an order request was turned into an order. */
  orderId?: string;
  createdAt: string;
  updatedAt: string;
};

/** One line in the "who did what" feed: staff entries, client requests, owner replies. */
export type Activity = {
  id: string;
  at: string;
  by: string;
  role: "owner" | "staff" | "client";
  text: string;
};

/** One task the owner gave the agent (components/agent-chat) and what it changed. */
export type AgentWork = {
  id: string;
  at: string;
  /** Who asked: "Owner" or the admin's name. */
  by: string;
  /** The owner's words, or "Confirmed on screen" when they tapped Yes. */
  ask: string;
  /** What was changed, one line each (no PINs or passwords). */
  did: string[];
};

/** Collections that started as demo data and can be cleared or replaced by CSV import. */
export const SAMPLE_COLLECTIONS = ["orders", "weekly", "stones", "qc", "tasks"] as const;
export type SampleCollection = (typeof SAMPLE_COLLECTIONS)[number];

/** A person who signs in to the owner's dashboard with a username and password (added on Super admin). */
export type AdminAccount = {
  id: string;
  name: string;
  /** Lower case, 3–30 letters, digits, dots, dashes or underscores. "owner" is kept for the main sign-in. */
  username: string;
  /** scrypt hash of the password; the password itself is never stored. */
  passHash: string;
  active: boolean;
  /** Raised when the password changes or access is turned off, which ends old sign-ins. */
  v: number;
  createdAt: string;
  lastSeenAt?: string;
};

/** A stone line on a job card: typed by the owner, or read from the batch sheet's STONE, SHAPE, SIZE and QTY columns. */
export type JobCardStone = { item: string; size: string; remark: string; sizeWt: string; pc: string; wt: string; rate: string; unit: string };

/**
 * What the owner typed on an SKU's job card, kept by SKU (upper case), or by SKU and order
 * date ("AE01139@2026-12-08") for a card printed for one date. Everything is kept as
 * typed; net weight, labour, metal amount and value are worked out from it on the card.
 */
export type JobCard = {
  designName?: string;
  stamp?: string;
  reference?: string;
  size?: string;
  date?: string;
  /** Typed on the card when the sheet has no such column. */
  deliveryDate?: string;
  issueDate?: string;
  grossWt?: string;
  beadsWt?: string;
  lessWt?: string;
  otherWt?: string;
  otherPc?: string;
  waxWt?: string;
  /** Money: the owner's only. */
  labPerGm?: string;
  wastagePct?: string;
  metalRate?: string;
  stones?: JobCardStone[];
  notes?: string;
  updatedAt?: string;
  by?: string;
};

/** One printing of a job card: who printed which SKU's card, when, and what was on it. */
export type JobCardPrint = {
  /** ISO time it was printed. */
  at: string;
  by: string;
  role: "owner" | "staff";
  sku: string;
  innovSku?: string;
  /** The batch tab's name. */
  batch: string;
  /** The order date the card was for ("" = all dates), as shown on the card. */
  orderDate: string;
  invNo: string;
  pieces: number;
  /** "landscape", "portrait" or "portrait 85%" (shrunk to fit). */
  layout: string;
};

/* ---------- Shipments ---------- */

export const SHIPMENT_STATUSES = ["Booked", "In transit", "Delivered", "Returned"] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/** A parcel sent by courier: its AWB (tracking) number opens the courier's tracking. */
export type Shipment = {
  id: string;
  /** YYYY-MM-DD, the day it was booked. */
  date: string;
  courier: string;
  awb: string;
  /** Who it went to: a client, brand or job worker. */
  to: string;
  city: string;
  /** What is in it: SKUs, samples, pieces. */
  contents: string;
  pcs: string;
  status: ShipmentStatus;
  note: string;
  by: string;
  createdAt: string;
  updatedAt?: string;
};

export type DB = {
  orders: Order[];
  stages: Stage[];
  weekly: WeeklyOutput[];
  stones: Stone[];
  stoneMoves: StoneMove[];
  qc: QcEntry[];
  tasks: Task[];
  openItems: OpenItem[];
  sources: Source[];
  inventory: InventoryItem[];
  stockMoves: StockMove[];
  staff: StaffMember[];
  clients: ClientAccount[];
  requests: ClientRequest[];
  /** Staff asking for locked tabs and sheets. */
  accessRequests?: AccessRequest[];
  /** Admins: full dashboard, each with their own username and password (Super admin page). */
  admins?: AdminAccount[];
  activity: Activity[];
  /** Tasks the owner gave the agent and what it did, oldest first (the newest 300 are kept). */
  agentLog?: AgentWork[];
  /** Per linked sheet (Source id): owner-only columns and header rows for its sheet page. */
  sheetSettings?: Record<string, SheetSettings>;
  /** Departments with day limits and the person called (missing: DEFAULT_DEPARTMENTS). */
  departments?: Department[];
  /** Names added from a dropdown's + button. collections are keyed by brand (upper case), "" for no brand. */
  lists?: { brands?: string[]; collections?: Record<string, string[]>; issuedTo?: string[]; products?: string[]; metals?: string[]; statuses?: string[]; platings?: string[] };
  /** Parcels sent by courier (Trackon), newest first. */
  shipments?: Shipment[];
  /** Job cards: what the owner typed for each SKU (by SKU, upper case). */
  jobCards?: Record<string, JobCard>;
  /** Every job card printed, newest last (the last 5,000 are kept). */
  jobCardPrints?: JobCardPrint[];
  /** The morning check of due and late SKUs: when it last ran and what it did. */
  alerts?: { lastRun?: string; log?: { at: string; text: string }[] };
  meta: {
    createdAt: string;
    sample: Record<SampleCollection, boolean>;
    /** Built-in sheet links the user removed on Data & setup, so they are not added back. */
    removedSources?: string[];
    /** Signs staff and client sessions when SESSION_SECRET is not set. */
    secret?: string;
    /** Fingerprint of the reCAPTCHA keys Google has confirmed a tick with (lib/recaptcha). */
    robotCheck?: string;
  };
};
