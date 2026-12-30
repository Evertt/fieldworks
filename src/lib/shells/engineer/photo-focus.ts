import { createContext } from "svelte";

/** Open this visit's existing picker from the unit or point the engineer is working on. */
export const [getPhotoFocus, providePhotoFocus, hasPhotoFocus] = createContext<{
	readonly enabled: boolean;
	readonly href: string;
	choose: (unitId: number, pointId?: number) => void;
}>();
