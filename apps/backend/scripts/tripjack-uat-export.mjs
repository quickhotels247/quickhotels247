// Writes one hotel certification test case in TripJack's folder format, from
// the full calls the backend saved while TRIPJACK_UAT_LOG=true:
//   HOTEL API TEST CASES - LIVE RUN/Test Case <n>/TJ test Hotel Search Request.json …
// Usage (DATABASE_URL must reach the database the backend logged to):
//   yarn workspace @quickhotels/backend tripjack:uat-export <TripJack bookingId> <test case no.> [output folder]
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const [bookingId, testCase, outRoot = "../../docs/tripjack/uat"] = process.argv.slice(2);
if (!bookingId || !testCase || !process.env.DATABASE_URL) {
  console.error("Usage: tripjack:uat-export <TripJack bookingId, e.g. TGP2…> <test case number> [output folder]  (needs DATABASE_URL)");
  process.exit(1);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const calls = async (where, params) =>
  (
    await db.query(
      `SELECT operation, correlation_id, success, request_meta, response_meta, created_at
         FROM supplier_events
        WHERE supplier = 'tripjack' AND request_meta ? 'uat' AND ${where}
        ORDER BY created_at`,
      params,
    )
  ).rows;

// Review hands out the bookingId; its session (correlationId) ties it to the
// search (listing) and detail (pricing) calls before it.
const reviews = await calls(`operation = 'review' AND response_meta->'uat'->>'bookingId' = $1`, [bookingId]);
const review = reviews.at(-1);
if (!review) {
  console.error(`No logged Review gave bookingId ${bookingId}. Was TRIPJACK_UAT_LOG=true on the backend when it was booked?`);
  process.exit(1);
}
const before = await calls(`correlation_id = $1 AND created_at <= $2`, [review.correlation_id, review.created_at]);
const listing = before.filter((call) => call.operation === "listing" && call.success).at(-1);
const pricing = before.filter((call) => call.operation === "pricing" && call.success).at(-1);

const after = await calls(
  `(request_meta->'uat'->'body'->>'bookingId' = $1 OR request_meta->>'path' LIKE '%/' || $1) AND created_at >= $2`,
  [bookingId, review.created_at],
);
const book = after.filter((call) => call.operation === "book").at(-1);
const isHold = book && !book.request_meta.uat.body?.paymentInfos;
const confirm = after.filter((call) => call.operation === "confirmBook").at(-1);
const cancel = after.filter((call) => call.operation === "cancel").at(-1);
const details = after.filter((call) => call.operation === "bookingDetails" && call.success);
const detailBeforeCancel = details.filter((call) => !cancel || call.created_at < cancel.created_at).at(-1);
const detailAfterCancel = cancel && details.filter((call) => call.created_at > cancel.created_at).at(-1);

const dir = path.resolve(outRoot, "HOTEL API TEST CASES - LIVE RUN", `Test Case ${testCase}`);
await mkdir(dir, { recursive: true });
const written = [];
const save = async (name, value) => {
  if (value === undefined) return;
  await writeFile(path.join(dir, `${name}.json`), typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`);
  written.push(name);
};
const pair = async (name, call, request = call?.request_meta.uat.body) => {
  if (!call) return;
  await save(`${name} Request`, request);
  await save(`${name} Response`, call.response_meta.uat);
};

await pair("TJ test Hotel Search", listing);
await pair("TJ test hotelDetail-search", pricing);
await pair("TJ test Hotel review", review);

// v3 has no separate cancellation-policy call: the policy comes in Review.
const reviewBody = review.request_meta.uat.body;
const option = review.response_meta.uat.option ?? {};
await save("TJ test Hotel cancellation policy Request", {
  hid: reviewBody.hid,
  optionId: reviewBody.optionId,
  reviewHash: reviewBody.reviewHash,
  _note: "TripJack v3 returns the cancellation policy in the Hotel Review response; there is no separate endpoint.",
});
await save("TJ test Hotel cancellation policy Response", {
  hid: reviewBody.hid,
  optionId: reviewBody.optionId,
  cancellationPolicy: option.cancellation ?? option.cancellationPolicy ?? null,
});

await pair(isHold ? "TJ test Hotel Hold" : "TJ test Hotel Book", book);
await pair("TJ test Hotel Confirm Hold Booking", confirm);
await pair("TJ test hotel booking detail", detailBeforeCancel);
if (cancel) {
  await save("TJ Test Hotel Cancel Request", cancel.request_meta.uat.url);
  await save("TJ Test Hotel Cancel Response", cancel.response_meta.uat);
}
if (detailAfterCancel) await save("TJ test hotel detail after cancel Response", detailAfterCancel.response_meta.uat);

await db.end();
console.log(`Test Case ${testCase} (${bookingId}${isHold ? ", hold" : ""}) → ${dir}`);
for (const name of written) console.log(`  ✔ ${name}.json`);
const missing = [
  !listing && "Search",
  !pricing && "hotelDetail-search",
  !book && "Book/Hold",
  !detailBeforeCancel && "booking detail",
].filter(Boolean);
if (missing.length) console.log(`  ✘ Not logged: ${missing.join(", ")}`);
