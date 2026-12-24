<script lang="ts">
	import { resolve } from "$app/paths";
	import BusIcon from "@lucide/svelte/icons/bus";
</script>

<Button variant="outline" size="lg" href={resolve("/(field)/(modules)/trips/my")}
	><BusIcon />{m.trips_title()}</Button
>
