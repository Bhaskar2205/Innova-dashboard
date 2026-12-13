/**
 * The questions on the owner's agent button, each with its saved answer. Plain text
 * written by hand, no AI. Keep them few and short enough for one line. When a page or
 * button is renamed, change its answer here too.
 */
export type SavedAnswer = { q: string; icon: string; a: string[]; link: { href: string; label: string } };

export const SAVED_ANSWERS: SavedAnswer[] = [
  {
    q: "How fresh are my figures?",
    icon: "overview",
    a: ["A change in your Google Sheets shows here within about 2 minutes.", "To see it straight away, press Refresh on the page."],
    link: { href: "/", label: "Overview" },
  },
  {
    q: "What do I owe job workers?",
    icon: "workers",
    a: ["Job workers shows the total payment due, old balances included, and the amount for each person."],
    link: { href: "/job-workers", label: "Job workers" },
  },
  {
    q: "How do I add an order?",
    icon: "orders",
    a: ["On Orders, press “+ New order”.", "As the work moves on, press “Next stage” on that order."],
    link: { href: "/orders", label: "Orders" },
  },
  {
    q: "How do I add a staff member?",
    icon: "team",
    a: ["On Staff & entries, press “Give a staff member access” and type their name.", "Then press “Send on WhatsApp” to send them their PIN."],
    link: { href: "/team", label: "Staff & entries" },
  },
  {
    q: "How do I lock a tab for staff?",
    icon: "key",
    a: ["On Staff access, pick the person and switch the tab off.", "It saves by itself and works from their next tap."],
    link: { href: "/access", label: "Staff access" },
  },
  {
    q: "How do I add a client?",
    icon: "clients",
    a: ["On Clients & requests, press “Give a client access” and pick their name.", "They see only their own orders and samples."],
    link: { href: "/clients", label: "Clients & requests" },
  },
];
