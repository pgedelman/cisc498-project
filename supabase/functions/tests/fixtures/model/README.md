# Recorded model replies

Real `claude-haiku-5-5` answers for the fixture filings, recorded once with
`ClaudeSectionModel` (prompt version 2026-10-29.1) so the report tests run
offline and for free. `responses` holds one entry per model call, in order:
the section, whether it was the retry, the parsed output, the raw JSON text
and the call's token usage.

| File | Filing | Compared with |
| --- | --- | --- |
| `intc_10k_fy2025.json` | Intel 10-K FY2025 (`0000050863-26-000011`) | Intel 10-K FY2024 (`0000050863-25-000009`) |
| `aapl_10q_q3_2026.json` | Apple 10-Q Q3 FY2026 (`0000320193-26-000020`) | nothing (no prior filing in the fixtures) |

Re-record after changing the prompts or the schema.
