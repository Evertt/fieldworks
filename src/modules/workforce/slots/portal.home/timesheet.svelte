<script lang="ts">
	import { resolve } from "$app/paths";
	import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";
</script>

<Button variant="outline" size="lg" href={resolve("/(field)/(modules)/workforce/my")}
	><CalendarClockIcon />{m.workforce_title()}</Button
>
