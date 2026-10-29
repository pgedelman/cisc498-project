# Filing reports: 10-filing quality check (2026-10-29)

The first ten live reports produced by `analyze-filings` (prompt version
`2026-10-29.1`, model `claude-haiku-5-5`), checked against the plan's bar:
quote verification of at least 90%, and at least 4 of the top 5 items matching
the filing's real new or changed risks.

## Method

- Filings: Intel's last four (10-K FY2025, 10-Q Q3 2025, Q1 2026, Q2 2026) and
  the latest filing of Apple, Microsoft, NVIDIA, Johnson & Johnson, Coca-Cola
  and JPMorgan. All analysed on the live backend from EDGAR.
- Quote verification is automatic: every quote is searched for in the
  section text (case, spacing and typography folded); items whose quote is not
  found are stored but never shown.
- Top-5 check: the five highest-ranked items of each report were read against
  the change detector's list of new and reworded risk factors and against the
  filing's own text.

## Results

| Filing | Score | Risk factors (new / reworded / dropped) | Quotes found | Cost |
| --- | --- | --- | --- | --- |
| INTC 10-K FY2025 | 50 Weak | 2 / 8 / 4 | 16 / 16 | $0.0045 |
| INTC 10-Q Q3 2025 | 66 Mixed | 2 / 0 / 1 | 13 / 13 | $0.0042 |
| INTC 10-Q Q1 2026 | 73 Strong | unchanged | 7 / 7 | $0.0030 |
| INTC 10-Q Q2 2026 | 80 Strong | unchanged | 7 / 8 | $0.0020 |
| AAPL 10-Q Q3 2026 | 84 Strong | 2 / 1 / 3 | 10 / 10 | $0.0020 |
| MSFT 10-Q Q1 FY2027 | 66 Mixed | 7 / 7 / 2 | 13 / 13 | $0.0037 |
| NVDA 10-Q Q2 FY2027 | 88 Strong | 2 / 0 / 2 | 15 / 15 | $0.0028 |
| JNJ 10-Q Q3 2026 | 82 Strong | unchanged | 8 / 8 | $0.0023 |
| KO 10-Q Q3 2026 | 94 Strong | unchanged | 6 / 6 | $0.0013 |
| JPM 10-Q Q2 2026 | 80 Strong | unchanged | 8 / 8 | $0.0026 |
| **Total** | | | **103 / 104 (99%)** | **$0.028** |

**Quote verification: 99%** (bar: 90%). The one quote that was not found
(Intel Q2 2026) is hidden from the app.

**Top-5 relevance: 10 of 10 reports pass** (bar: 4 of 5 per report). Every
risk factor the change detector marked as new appears among the report's top
items: Intel's 14A foundry risk and U.S. government stake (10-K), the SEC
accounting review of the government deal (Q3 2025), Microsoft's AI capital
spending, AI demand, power and component risks, NVIDIA's multi-year supply
commitments and OpenAI lease guarantees, Apple's AI computing capacity risk.
For 10-Qs whose risk factors are unchanged, the items come from MD&A and are
the quarter's real events (J&J's $5.8B talc charge, Coca-Cola's IRS dispute,
JPMorgan's uninsured deposits and credit costs, Intel's $12.5B escrowed-share
loss).

## Findings

1. **Fixed: JPMorgan's 10-Q had no sections.** Its MD&A has no "Item 2"
   heading in the body (it opens with "The following is Management's
   discussion and analysis...") and is followed by the unaudited statements.
   The section finder now uses that opening sentence as a last resort and
   ends a 10-Q MD&A at "Consolidated statements of income (unaudited)". A JPM
   fixture and test were added.
2. **Scores are only comparable within a form.** A 10-Q whose risk factors
   are unchanged gets full points for "risk changes" and "language stability"
   (35 of 100), so Intel's 10-Qs score 66-80 while its 10-K scores 50. The
   app always compares a report with the prior report of the same form. When
   the weights are fitted against returns, fit 10-K and 10-Q separately.
3. **Huge EPS surprises on tiny estimates** (Intel +1,971% on a $0.01
   estimate) are now shown as Beat / Miss without a percentage.
4. **Cost:** $0.0013-0.0045 per filing (average $0.0028), well under the
   plan's $0.005-0.01 estimate. One filing takes 8-20 s, one or two model calls.
