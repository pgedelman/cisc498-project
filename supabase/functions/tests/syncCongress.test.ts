import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { HttpError } from "../_shared/http.ts";
import { MAX_FILINGS_PER_CALL, parseSyncCongressRequest } from "../sync-congress/request.ts";

const status = (fn: () => unknown) => (assertThrows(fn, HttpError) as HttpError).status;

const row = (over: Record<string, unknown> = {}) => ({
  row_no: 1,
  ticker: "FULT",
  asset_name: "Fulton Financial Corporation - Common Stock",
  asset_type: "ST",
  asset_class: "stock",
  owner: "self",
  action: "sale",
  partial: false,
  transaction_date: "2026-04-23",
  notification_date: "2026-04-23",
  amount_min: 50001,
  amount_max: 100000,
  is_amendment: false,
  flags: [],
  trade_key: "self|FULT|sale|2026-04-23",
  ...over,
});

const filing = (over: Record<string, unknown> = {}) => ({
  chamber: "house",
  doc_id: "20019182",
  member_key: "house:pa:smucker:lloyd",
  filing_year: 2026,
  filed_date: "2026-04-30",
  source_url: "https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20019182.pdf",
  status: "parsed",
  parser_version: 1,
  transactions: [row()],
  ...over,
});

Deno.test("known: chamber defaults to the House and the year is required", () => {
  assertEquals(parseSyncCongressRequest({ mode: "known", year: 2026 }), { mode: "known", chamber: "house", year: 2026 });
  assertEquals(status(() => parseSyncCongressRequest({ mode: "known" })), 400);
  assertEquals(status(() => parseSyncCongressRequest({ mode: "known", year: 2026, chamber: "lords" })), 400);
});

Deno.test("ingest: a well-formed payload passes and its rows are counted", () => {
  const r = parseSyncCongressRequest({ mode: "ingest", members: [], filings: [filing(), filing({ doc_id: "20019183", transactions: [row(), row({ row_no: 2 })] })] });
  assertEquals(r.mode, "ingest");
  if (r.mode === "ingest") {
    assertEquals(r.transactions, 3);
    assertEquals(r.payload.filings.length, 2);
  }
});

Deno.test("ingest: an unparsed filing needs a reason and carries no rows", () => {
  const ok = parseSyncCongressRequest({
    mode: "ingest",
    filings: [filing({ doc_id: "8221321", status: "unparsed", unparsed_reason: "scanned", transactions: [] })],
  });
  assertEquals(ok.mode === "ingest" && ok.transactions, 0);
  assertEquals(status(() => parseSyncCongressRequest({ mode: "ingest", filings: [filing({ status: "unparsed", unparsed_reason: "lazy" })] })), 400);
});

Deno.test("ingest: an open-ended range is allowed, an upside-down one is not", () => {
  parseSyncCongressRequest({ mode: "ingest", filings: [filing({ transactions: [row({ amount_min: 50000001, amount_max: null })] })] });
  assertEquals(status(() => parseSyncCongressRequest({ mode: "ingest", filings: [filing({ transactions: [row({ amount_min: 50001, amount_max: 1000 })] })] })), 400);
  assertEquals(status(() => parseSyncCongressRequest({ mode: "ingest", filings: [filing({ transactions: [row({ amount_min: "50001" })] })] })), 400);
});

Deno.test("ingest: malformed filings are refused with the field named", () => {
  const error = assertThrows(() => parseSyncCongressRequest({ mode: "ingest", filings: [filing({ filed_date: "4/30/2026" })] }), HttpError) as HttpError;
  assertEquals(error.status, 400);
  assertEquals(error.message, "filings[0].filed_date is missing or invalid");
  assertEquals(status(() => parseSyncCongressRequest({ mode: "ingest", filings: [filing({ source_url: "https://evil.example/x.pdf" })] })), 400);
  assertEquals(status(() => parseSyncCongressRequest({ mode: "ingest", filings: [filing({ transactions: [] })] })), 400);
  assertEquals(status(() => parseSyncCongressRequest({ mode: "ingest", filings: [filing({ doc_id: "abc" })] })), 400);
  assertEquals(status(() => parseSyncCongressRequest({ mode: "ingest", filings: [filing({ transactions: [row({ transaction_date: "soon" })] })] })), 400);
});

Deno.test("ingest: too large a batch is refused", () => {
  const many = Array.from({ length: MAX_FILINGS_PER_CALL + 1 }, (_, i) => filing({ doc_id: String(20000000 + i) }));
  assertEquals(status(() => parseSyncCongressRequest({ mode: "ingest", filings: many })), 413);
});

Deno.test("anything else is a 400", () => {
  assertEquals(status(() => parseSyncCongressRequest(null)), 400);
  assertEquals(status(() => parseSyncCongressRequest([])), 400);
  assertEquals(status(() => parseSyncCongressRequest({ mode: "delete-everything" })), 400);
  assertEquals(status(() => parseSyncCongressRequest({ mode: "ingest", filings: "all" })), 400);
});
