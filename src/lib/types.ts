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

export type SourceKind = "jobwork" | "silver" | "brass" | "sampling";

export type Source = {
  id: string;
  label: string;
  kind: SourceKind;
  spreadsheetId: string;
  tabs: SheetTab[];
  /** Only count rows whose METAL cell equals this (upper case). Used for brass. */
  metalFilter?: string;
};

/** Collections that started as demo data and can be cleared or replaced by CSV import. */
export const SAMPLE_COLLECTIONS = ["orders", "weekly", "stones", "qc", "tasks"] as const;
export type SampleCollection = (typeof SAMPLE_COLLECTIONS)[number];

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
  meta: {
    createdAt: string;
    sample: Record<SampleCollection, boolean>;
    /** Built-in sheet links the user removed on Data & setup, so they are not added back. */
    removedSources?: string[];
  };
};
