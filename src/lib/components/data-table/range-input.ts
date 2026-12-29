import { listLimits } from "./list-definition.ts";
import {
	dateRangeToken,
	euroCents,
	isRangeInput,
	moneyRangeToken,
	numberRangeToken,
	parseDateRange,
	parseMoneyRange,
	parseNumberRange,
} from "./ranges.ts";

/** Presets stay relative in the URL, even as one end of a custom range. */
export function dateInput(from: string, to: string) {
	const token = dateRangeToken({ from: from || null, to: to || null });
	return parseDateRange(token) ? token : undefined;
}

type Input = number | null | undefined;

function endpoint(value: Input, money: boolean) {
	if (value == null) return null;
	if (!isRangeInput(value)) return undefined;
	return money ? euroCents(value.toFixed(2)) : value;
}

/** Only an empty field opens an end. An invalid number cancels the whole range. */
export function numberInput(from: Input, to: Input, money: boolean) {
	const low = endpoint(from, money);
	const high = endpoint(to, money);
	if (low === undefined || high === undefined || (low === null && high === null)) return undefined;
	const range =
		low !== null && high !== null && low > high ? { from: high, to: low } : { from: low, to: high };
	const token = money ? moneyRangeToken(range) : numberRangeToken(range);
	return (money ? parseMoneyRange(token) : parseNumberRange(token)) ? token : undefined;
}

/** A preset toggles. Adding the same custom range again leaves it selected. */
export function changeRanges(tokens: readonly string[], token: string, action: "add" | "toggle") {
	if (tokens.includes(token))
		return action === "toggle" ? tokens.filter((t) => t !== token) : tokens;
	return tokens.length < listLimits.ranges ? [...tokens, token] : tokens;
}
