import { memo } from "react";
import { formatPrice } from "../lib/format";
import { useLiveFigure } from "../hooks/useLivePrices";
import { dayChange } from "../lib/prices";
import { colors } from "../theme";
import type { TextStyle, StyleProp } from "react-native";
import { TickingNumber } from "./TickingNumber";
import { changeLabel } from "./ui";

/**
 * A row's price over its day's move, alive: inside a `LivePricesProvider`
 * they follow the latest quote and streamed trade and tick when they change;
 * outside one (or before a quote arrives) they are the row's stored closes,
 * exactly as before.
 */
export const LiveFigures = memo(function LiveFigures({
  ticker,
  closes,
  priceStyle,
}: {
  ticker: string;
  /** Daily closes, oldest first: what is shown until a live figure arrives. */
  closes: number[];
  priceStyle?: StyleProp<TextStyle>;
}) {
  const live = useLiveFigure(ticker);
  const last = closes.length ? closes[closes.length - 1] : null;
  const price = live?.price ?? last;
  const change = live ? live.change : dayChange(closes);
  if (price === null) return null;
  return (
    <>
      <TickingNumber value={price} text={formatPrice(price)} symbol={ticker} armed={!!live} style={priceStyle} testID={`price-${ticker}`} />
      <DayChange change={change} symbol={ticker} armed={!!live} />
    </>
  );
});

/** A day's move in green or red that rolls when it changes; nothing when the move is unknown. */
export function DayChange({
  change,
  symbol,
  armed = true,
  digits = 2,
  style,
  allowFontScaling,
}: {
  change: number | null | undefined;
  symbol: string;
  armed?: boolean;
  digits?: number;
  style?: StyleProp<TextStyle>;
  allowFontScaling?: boolean;
}) {
  if (change === null || change === undefined || !Number.isFinite(change)) return null;
  return (
    <TickingNumber
      value={change}
      text={changeLabel(change, digits)}
      symbol={symbol}
      armed={armed}
      flash={false}
      variant="mono"
      color={change >= 0 ? colors.buy : colors.sell}
      style={style}
      allowFontScaling={allowFontScaling}
    />
  );
}
