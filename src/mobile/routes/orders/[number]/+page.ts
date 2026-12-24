/** The office's page of it, which cards shared with the office link to: the planner's own in the app. */
import { redirect } from "@sveltejs/kit";

export function load({ params }: { params: { number: string } }) {
	redirect(307, `/planner/${encodeURIComponent(params.number)}`);
}
