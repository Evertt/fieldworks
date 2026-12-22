/** How the activity log reads for the transport module's records (see `#lib/activity/subjects.ts`). */
import { resolve } from "$app/paths";

// Only types from `#lib/activity/subjects.ts`: it imports the modules, and so this file, in turn.
import type { Sentence, SubjectType } from "#lib/activity/index.ts";

/**
 * What's done with a trip and a pallet besides creating them: the planner's approval of a load
 * proposal, the driver's arrival and proof of delivery, and the warehouse's scans.
 */
export const transportActions = {
	trip_assigned: m.transport_action_trip_assigned,
	stop_arrived: m.transport_action_stop_arrived,
	trip_delivered: m.transport_action_trip_delivered,
	pallet_received: m.transport_action_pallet_received,
	pallet_stored: m.transport_action_pallet_stored,
	pallet_picked: m.transport_action_pallet_picked,
} satisfies Record<string, Sentence>;

export const transportSubjects = {
	/** A trip, by its number (`R-20418`): on the planning, selected. */
	transport_trip: {
		noun: m.transport_activity_subject_trip,
		href: ({ label }) =>
			`${resolve("/(app)/(modules)/transport/planning")}?trip=${encodeURIComponent(label)}`,
		fields: {
			driver: { label: m.transport_field_driver },
			vehicle: { label: m.transport_field_vehicle },
			pallets: { label: m.transport_field_pallets },
			status: { label: m.transport_field_status },
			podName: { label: m.transport_field_pod_name },
		},
	},
	/** A pallet, by its barcode (SSCC): in the warehouse. */
	transport_pallet: {
		noun: m.transport_activity_subject_pallet,
		href: () => resolve("/(app)/(modules)/transport/warehouse"),
		fields: {
			dock: { label: m.transport_field_dock },
			location: { label: m.transport_field_location },
			status: { label: m.transport_field_status },
		},
	},
} satisfies Record<string, SubjectType>;
