import { SvelteSet } from "svelte/reactivity";

import { ran } from "#lib/components/form/submitted.ts";
import { toastChange } from "#lib/components/undo/undo-toast.ts";
import { dayOf, getTimeZone } from "#lib/dates.ts";
import { appointment } from "#lib/orders/index.ts";

import { getSchedule, moveOrder } from "../schedule.remote.ts";
import { applyMove, DEFAULT_TIME, formatDay, type RowId, type ScheduleOrder } from "./board.ts";

/**
 * Drag and drop on the board: the order being dragged and the cell it's over, and the move when it
 * drops. `week` (`yyyy-mm-dd`) and `names` (the engineers' names by id) are read when needed, so
 * they can follow the board's props; `settled` is called when the last move on its way is done.
 *
 * The toast's Undo names no query to refresh: core's `undo` command can't answer for the board's,
 * and SvelteKit fails a query that was asked for and not answered. `watchSchedule` brings it back.
 */
export function createBoardDrag(options: {
	week: () => string;
	names: () => Map<number, string>;
	warn?: (order: ScheduleOrder, id: number, day: Temporal.PlainDate) => Promise<boolean>;
	settled?: () => void;
}) {
	/** The order, and which of its days (from 0) the card dragged is on. */
	let dragging = $state.raw<{ order: ScheduleOrder; nth: number }>();
	let target = $state<string>();
	const moving = new SvelteSet<number>();
	/** How many moves have started: a refresh that a move overlapped may answer from before it. */
	let started = 0;

	async function move(order: ScheduleOrder, engineerId: number | null, day: Temporal.PlainDate) {
		// A move of it is on its way: this one was dragged from where it no longer is.
		if (moving.has(order.id)) return;
		// Its own cell. Not by the time below: that has lost the order's seconds, if it had any.
		if (
			order.engineerId === engineerId &&
			order.scheduledFor &&
			dayOf(order.scheduledFor).equals(day)
		)
			return;
		// Held from here, also while it's asked who is away.
		moving.add(order.id);
		let warned = true;
		await ran(
			async () => {
				warned = !!engineerId && !!(await options.warn?.(order, engineerId, day));
			},
			m.schedule_move_failed({ number: order.number }),
		);
		if (warned) return release(order);
		// Moves keep the time of day; orders from the backlog start at the default time.
		const timeZone = getTimeZone();
		const time =
			order.scheduledFor
				?.toZonedDateTimeISO(timeZone)
				.toPlainTime()
				.toString({ smallestUnit: "minute" }) ?? DEFAULT_TIME;
		const scheduledFor = appointment(day, time);

		started++;
		const sentAt = Date.now();
		let answer: Awaited<ReturnType<typeof moveOrder>> | undefined;
		await ran(
			async () => {
				answer = await moveOrder({ id: order.id, engineerId, day: day.toString(), time }).updates(
					getSchedule(options.week()).withOverride((current) =>
						applyMove(current, { id: order.id, engineerId, scheduledFor }),
					),
				);
			},
			m.schedule_move_failed({ number: order.number }),
		);
		if (answer?.changed) {
			const who = (engineerId && options.names().get(engineerId)) || m.schedule_nobody();
			toastChange(
				m.schedule_moved({ number: order.number, who, day: formatDay(day), time }),
				answer.undo,
				{
					sentAt,
					final: answer.final && [{ label: order.number, reason: answer.final }],
				},
			);
		}
		release(order);
	}

	function release(order: ScheduleOrder) {
		moving.delete(order.id);
		if (!moving.size) options.settled?.();
	}

	return {
		/** The cell (see `cellKey`) a dragged order is over. */
		get target() {
			return target;
		},
		/** Whether a move of `order` is on its way to the server. */
		isMoving: (order: ScheduleOrder) => moving.has(order.id),
		/** Whether any move is on its way to the server. */
		get busy() {
			return moving.size > 0;
		},
		/** How many moves have started so far. */
		get started() {
			return started;
		},

		/** `day` is the one of the card's cell, if it's planned: a job of several days has one on each. */
		start(event: DragEvent, order: ScheduleOrder, day?: Temporal.PlainDate) {
			event.dataTransfer?.setData("text/plain", order.number);
			if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
			const nth = day && order.scheduledFor ? dayOf(order.scheduledFor).until(day).days : 0;
			dragging = { order, nth };
		},
		end() {
			dragging = target = undefined;
		},
		over(event: DragEvent, key: string) {
			if (!dragging) return;
			event.preventDefault();
			if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
			target = key;
		},
		leave(event: DragEvent, key: string) {
			const cell = event.currentTarget as HTMLElement;
			if (target === key && !cell.contains(event.relatedTarget as Node | null)) target = undefined;
		},
		/** Moves the dragged order to the engineer of `row` (or nobody) on `day`. */
		async drop(event: DragEvent, row: RowId, day: Temporal.PlainDate) {
			event.preventDefault();
			const dropped = dragging;
			dragging = target = undefined;
			if (!dropped) return;
			// Its second day dropped on Thursday: it starts on Wednesday.
			const start = day.subtract({ days: dropped.nth });
			await move(dropped.order, row === "unassigned" ? null : row, start);
		},
	};
}
