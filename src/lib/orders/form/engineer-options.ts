/** The engineers the order form offers, by specialty, those who service the chosen units first. */
import { engineerSpecialtyDisplay, fittingFirst } from "#lib/engineers/index.ts";
import type { EngineerSpecialty } from "#lib/models.ts";

export const engineerOptions = (
	engineers: readonly { id: number; name: string; specialty: EngineerSpecialty }[],
	/** The chosen units' specialties, first unit first. */
	fitting: readonly (EngineerSpecialty | null)[],
) =>
	fittingFirst([...engineers], [...fitting]).map((engineer) => ({
		value: String(engineer.id),
		label: engineer.name,
		group: engineerSpecialtyDisplay[engineer.specialty].label,
	}));
