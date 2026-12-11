// Demo data for the dashboard. Replace with API calls to the FastAPI backend.

export type ToolStatus = "approved" | "passed" | "failed" | "needs_revalidation";

export type Tool = {
  id: string;
  name: string;
  description: string;
  status: ToolStatus;
  params: { name: string; type: string; pattern?: string }[];
  returns: string[];
  verification: boolean;
  maxRows: number;
  query: string;
  tests: { name: string; passed: boolean; ms: number }[];
  calls7d: number;
};

export const tenant = {
  name: "ShopKart",
  type: "E-commerce",
  db: "MongoDB",
  dbHost: "cluster0.shopkart.mongodb.net / shop",
  number: "+91 80 4718 2290",
  blueprint: "v4",
};

export const kpis = [
  { label: "Calls today", value: "128", delta: "+18%", up: true },
  { label: "Resolved by agent", value: "86%", delta: "+4 pts", up: true },
  { label: "Avg. response", value: "1.2 s", delta: "-0.3 s", up: true },
  { label: "Escalations", value: "9", delta: "+2", up: false },
];

export const callVolume = [42, 58, 51, 74, 69, 88, 96, 81, 104, 117, 109, 128];

export const tools: Tool[] = [
  {
    id: "t1",
    name: "track_order",
    description: "Get the status, carrier and delivery estimate of a caller's order.",
    status: "approved",
    params: [{ name: "order_id", type: "string", pattern: "^ORD\\d{4,}$" }],
    returns: ["status", "shipment.carrier", "shipment.eta"],
    verification: true,
    maxRows: 1,
    query: `db.orders.aggregate([
  { $match: { order_id: $order_id, cust_ref: $verified_customer } },
  { $lookup: { from: "shipments", localField: "_id",
               foreignField: "order_ref", as: "shipment" } },
  { $project: { status: 1, "shipment.carrier": 1, "shipment.eta": 1 } },
  { $limit: 1 }
])`,
    tests: [
      { name: "Happy path · 3 real IDs", passed: true, ms: 41 },
      { name: "Not found returns empty", passed: true, ms: 12 },
      { name: "Bad input rejected", passed: true, ms: 0 },
      { name: "Isolation: other caller blocked", passed: true, ms: 18 },
      { name: "Performance under 500 ms", passed: true, ms: 41 },
    ],
    calls7d: 412,
  },
  {
    id: "t2",
    name: "get_latest_order",
    description: "Find the verified caller's most recent order without asking for an ID.",
    status: "approved",
    params: [],
    returns: ["order_id", "status", "placed_at"],
    verification: true,
    maxRows: 1,
    query: `db.orders.find({ cust_ref: $verified_customer })
  .sort({ placed_at: -1 })
  .project({ order_id: 1, status: 1, placed_at: 1 })
  .limit(1)`,
    tests: [
      { name: "Happy path · 3 real customers", passed: true, ms: 33 },
      { name: "Customer with no orders", passed: true, ms: 10 },
      { name: "Isolation: other caller blocked", passed: true, ms: 15 },
      { name: "Performance under 500 ms", passed: true, ms: 33 },
    ],
    calls7d: 288,
  },
  {
    id: "t3",
    name: "check_payment",
    description: "Check whether payment for an order was received, pending or refunded.",
    status: "passed",
    params: [{ name: "order_id", type: "string", pattern: "^ORD\\d{4,}$" }],
    returns: ["state", "amount", "method"],
    verification: true,
    maxRows: 1,
    query: `db.payments.find({ order: $order_id, customer: $verified_customer })
  .project({ state: 1, amount: 1, method: 1 })
  .limit(1)`,
    tests: [
      { name: "Happy path · 3 real IDs", passed: true, ms: 29 },
      { name: "Not found returns empty", passed: true, ms: 11 },
      { name: "Bad input rejected", passed: true, ms: 0 },
      { name: "Isolation: other caller blocked", passed: true, ms: 14 },
    ],
    calls7d: 0,
  },
  {
    id: "t4",
    name: "get_product_info",
    description: "Look up price and stock availability for a product by name or SKU.",
    status: "passed",
    params: [{ name: "query", type: "string" }],
    returns: ["title", "price", "in_stock"],
    verification: false,
    maxRows: 3,
    query: `db.products.find({ $text: { $search: $query } })
  .project({ title: 1, price: 1, in_stock: 1 })
  .limit(3)`,
    tests: [
      { name: "Happy path · 3 product names", passed: true, ms: 52 },
      { name: "No match returns empty", passed: true, ms: 20 },
      { name: "Performance under 500 ms", passed: true, ms: 52 },
    ],
    calls7d: 0,
  },
  {
    id: "t5",
    name: "get_return_status",
    description: "Check the status of a return request for an order.",
    status: "failed",
    params: [{ name: "order_id", type: "string", pattern: "^ORD\\d{4,}$" }],
    returns: ["return.state", "return.refund_eta"],
    verification: true,
    maxRows: 1,
    query: `db.orders.find({ order_id: $order_id, cust_ref: $verified_customer })
  .project({ "return.state": 1, "return.refund_eta": 1 })
  .limit(1)`,
    tests: [
      { name: "Happy path · 3 real IDs", passed: false, ms: 38 },
      { name: "Not found returns empty", passed: true, ms: 12 },
      { name: "Isolation: other caller blocked", passed: true, ms: 16 },
    ],
    calls7d: 0,
  },
  {
    id: "t6",
    name: "get_shipment_by_awb",
    description: "Track a shipment using the courier airway bill number.",
    status: "needs_revalidation",
    params: [{ name: "awb", type: "string", pattern: "^[A-Z0-9]{10,14}$" }],
    returns: ["carrier", "eta", "last_scan"],
    verification: true,
    maxRows: 1,
    query: `db.shipments.find({ awb_no: $awb })
  .project({ carrier: 1, eta: 1, last_scan: 1 })
  .limit(1)`,
    tests: [{ name: "Field shipments.awb_no renamed to awb", passed: false, ms: 0 }],
    calls7d: 37,
  },
];

export const collections = [
  { name: "customers", docs: 4812, fields: 9, pii: 3 },
  { name: "orders", docs: 18240, fields: 14, pii: 0 },
  { name: "products", docs: 1260, fields: 11, pii: 0 },
  { name: "payments", docs: 18011, fields: 8, pii: 1 },
  { name: "shipments", docs: 17906, fields: 10, pii: 1 },
];

export const relationships = [
  { from: "orders.cust_ref", to: "customers._id", overlap: 98, evidence: "value overlap", status: "accepted" },
  { from: "orders.items.sku", to: "products.sku", overlap: 100, evidence: "value overlap", status: "accepted" },
  { from: "payments.order", to: "orders.order_id", overlap: 99, evidence: "value overlap", status: "accepted" },
  { from: "shipments.order_ref", to: "orders._id", overlap: 97, evidence: "value overlap", status: "accepted" },
  { from: "orders.coupon", to: "products.sku", overlap: 64, evidence: "name + type", status: "review" },
];

export const confirmations = [
  {
    id: "c1",
    question: "What does orders.status = 3 mean?",
    context: "Values seen: 1 (31%), 2 (18%), 3 (44%), 4 (5%), 9 (2%)",
    options: ["Shipped", "Delivered", "Packed"],
    suggested: "Shipped",
  },
  {
    id: "c2",
    question: "What does orders.status = 9 mean?",
    context: "Appears on 2% of orders, mostly with a refund record",
    options: ["Cancelled", "Returned", "On hold"],
    suggested: "Cancelled",
  },
  {
    id: "c3",
    question: "Is orders.coupon a reference to products.sku?",
    context: "64% of coupon values also appear as product SKUs",
    options: ["Yes, link them", "No, unrelated"],
    suggested: "No, unrelated",
  },
];

export type Call = {
  id: string;
  caller: string;
  time: string;
  duration: string;
  outcome: "resolved" | "escalated" | "dropped";
  verified: boolean;
  intent: string;
  tools: string[];
  transcript: { who: "caller" | "agent" | "tool" | "system"; text: string }[];
};

export const calls: Call[] = [
  {
    id: "CA7f21",
    caller: "+91 98XXXXX421",
    time: "10:42",
    duration: "1:18",
    outcome: "resolved",
    verified: true,
    intent: "Order status",
    tools: ["track_order"],
    transcript: [
      { who: "agent", text: "Welcome to ShopKart. How can I help you today?" },
      { who: "caller", text: "Hi, where is my order ORD1025?" },
      { who: "system", text: "Caller verified by phone number match" },
      { who: "agent", text: "Let me check that. That's O-R-D one zero two five, right?" },
      { who: "caller", text: "Yes." },
      { who: "tool", text: "track_order(order_id=\"ORD1025\") → shipped · BlueDart · ETA 12 Dec · 38 ms" },
      { who: "agent", text: "Your order has shipped with BlueDart and should arrive tomorrow, 12 December." },
      { who: "caller", text: "Great, thanks!" },
    ],
  },
  {
    id: "CA7f1c",
    caller: "+91 97XXXXX118",
    time: "10:31",
    duration: "0:54",
    outcome: "resolved",
    verified: true,
    intent: "Latest order",
    tools: ["get_latest_order"],
    transcript: [
      { who: "agent", text: "Welcome to ShopKart. How can I help you today?" },
      { who: "caller", text: "Mera last order kab aayega?" },
      { who: "system", text: "Caller verified by phone number match" },
      { who: "tool", text: "get_latest_order() → ORD1188 · packed · 29 ms" },
      { who: "agent", text: "Aapka order ORD1188 pack ho gaya hai aur kal ship hoga." },
    ],
  },
  {
    id: "CA7f0a",
    caller: "+91 99XXXXX903",
    time: "10:12",
    duration: "2:07",
    outcome: "escalated",
    verified: false,
    intent: "Order of another person",
    tools: [],
    transcript: [
      { who: "agent", text: "Welcome to ShopKart. How can I help you today?" },
      { who: "caller", text: "Tell me the address on order ORD0990." },
      { who: "system", text: "Caller not verified: number not linked to this order" },
      { who: "agent", text: "I can only share order details with the account holder. Can you confirm the last four digits of the registered phone?" },
      { who: "caller", text: "I don't know them." },
      { who: "agent", text: "No problem. I'll connect you to our support team." },
    ],
  },
  {
    id: "CA7ef3",
    caller: "+91 90XXXXX552",
    time: "09:58",
    duration: "0:41",
    outcome: "resolved",
    verified: false,
    intent: "Product availability",
    tools: ["get_product_info"],
    transcript: [
      { who: "caller", text: "Is the boAt Airdopes 141 in stock?" },
      { who: "tool", text: "get_product_info(query=\"boAt Airdopes 141\") → in stock · ₹1,299 · 47 ms" },
      { who: "agent", text: "Yes, it's in stock at 1,299 rupees." },
    ],
  },
  {
    id: "CA7ee0",
    caller: "+91 81XXXXX077",
    time: "09:40",
    duration: "0:12",
    outcome: "dropped",
    verified: false,
    intent: "Unknown",
    tools: [],
    transcript: [{ who: "agent", text: "Welcome to ShopKart. How can I help you today?" }],
  },
];

export const audit = [
  { time: "10:42:31", tool: "track_order", call: "CA7f21", rows: 1, ms: 38, ok: true },
  { time: "10:31:09", tool: "get_latest_order", call: "CA7f1c", rows: 1, ms: 29, ok: true },
  { time: "09:58:44", tool: "get_product_info", call: "CA7ef3", rows: 1, ms: 47, ok: true },
  { time: "09:21:02", tool: "get_shipment_by_awb", call: "CA7e91", rows: 0, ms: 0, ok: false },
  { time: "09:05:17", tool: "track_order", call: "CA7e70", rows: 1, ms: 44, ok: true },
];
