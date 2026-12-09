import { memo } from "react";
import { dayWord } from "../lib/dates";
import { shortCompany } from "../lib/headline";
import { filerName, type Stake, stakeFigure, stakeHeadline } from "../lib/stakes";
import { avatarSize, colors } from "../theme";
import { AppText, MetaLine, type MetaPart } from "./AppText";
import { FundLogo } from "./FundLogo";
import { RowPressable } from "./Touchable";
import { feedRow, RowLines, rowTitle, TickerAvatar } from "./ui";
import { ringInner, ShareRing } from "./viz";

/**
 * The kind of holder and filing in words, for a row's small line: "Activist"
 * for a first 13D, "Passive · amended" for a 13G/A, and "Activist · now
 * below 5%" for an amendment whose figure is under the line (what the
 * amendment says, in place of the bare word "amended"). Plain muted words:
 * the row's colour is kept for numbers. The form codes are in the ⓘ sheet
 * and the row's spoken label.
 */
export function stakeKind(stake: Pick<Stake, "schedule" | "is_amendment" | "percent_of_class"> & { shares?: number | null }): MetaPart[] {
  const figure = stakeFigure(stake);
  const change = !stake.is_amendment ? null : figure.kind === "percent" && figure.below ? "now below 5%" : "amended";
  return [stake.schedule === "13D" ? "Activist" : "Passive", change];
}

/**
 * One 5% stake filing in two lines. The mark is the company's logo inside a
 * ring whose arc is the stake itself (`ShareRing`: 9.7% is a short arc at
 * the top, half the company half the ring), so a page of filings reads as
 * a page of companies and the size of each stake shows before a figure is
 * read. Then "SNES · Justin Lebeau" with the stake at the right ("4.8%"),
 * and what kind of holder, what the filing says and the day filed
 * ("Activist · amended · Tue").
 *
 * A figure is never left as a bare "0%" or a gap: a holder who reports
 * nothing left reads "Exited", a figure that rounds to nothing "Below 5%",
 * and a filing the app could not read a figure from "No figure", each in
 * the quieter grey (`stakeFigure`). The full sentence is the row's spoken
 * label and the filing's own page.
 *
 * A row never repeats what its page is about. `variant` "company" (a page
 * about the company) drops the ticker and keeps the filer's monogram in the
 * ring; "filer" (the list of one filer's other stakes) names the company
 * after its ticker instead of the filer again ("PW · Power REIT").
 */
export const StakeRow = memo(function StakeRow({ stake, today, onPress, variant = "feed" }: { stake: Stake; today: string; onPress?: () => void; variant?: "feed" | "company" | "filer" }) {
  const who = filerName(stake.filer_name);
  const headline = stakeHeadline(stake);
  const filed = dayWord(stake.filed_date, today);
  const figure = stakeFigure(stake);
  const ticker = stake.company?.ticker ?? null;
  const title =
    variant === "company"
      ? who
      : variant === "filer"
        ? stake.company
          ? rowTitle(ticker, shortCompany(stake.company.company_name, ticker))
          : stake.subject_name
        : rowTitle(ticker ?? stake.subject_name, who);
  const inner = ringInner(avatarSize);
  return (
    <RowPressable
      onPress={onPress}
      disabled={!onPress}
      style={feedRow.row}
      accessibilityRole={onPress ? "button" : "summary"}
      accessibilityLabel={`${headline}. ${stake.schedule === "13D" ? "Activist, Schedule 13D" : "Passive, Schedule 13G"}${stake.is_amendment ? " amendment" : ""}, filed ${filed}.`}
      accessibilityHint={onPress ? "Opens the filing" : undefined}
      testID={`stake-row-${stake.accession_number}`}
    >
      {/* Drawn still: only the lead's ring draws itself in, and rows that mount while scrolling simply appear. */}
      <ShareRing percent={stake.percent_of_class} size={avatarSize} decorative animate={false} testID="stake-ring">
        {variant === "company" ? (
          <FundLogo name={who} size={inner} />
        ) : (
          <TickerAvatar ticker={ticker ?? stake.subject_name} logoUrl={stake.company?.logo_url} size={inner} />
        )}
      </ShareRing>
      <RowLines
        title={title}
        amount={
          <AppText variant="figure" tabular numberOfLines={1} color={figure.kind === "percent" ? undefined : colors.textSecondary} testID="stake-percent">
            {figure.text}
          </AppText>
        }
        meta={<MetaLine parts={[...stakeKind(stake), filed]} />}
      />
    </RowPressable>
  );
});
