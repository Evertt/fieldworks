/**
 * Where the demo's sites are on a map: somewhere in their town, always at the same spot for the same
 * address. The streets are made up, so the spot is too.
 */

/** The middle of each of the demo's towns: latitude and longitude. */
const middles: Record<string, [latitude: number, longitude: number]> = {
	Amsterdam: [52.373, 4.89],
	Rotterdam: [51.922, 4.479],
	"Den Haag": [52.078, 4.313],
	Utrecht: [52.091, 5.122],
	Eindhoven: [51.441, 5.478],
	Groningen: [53.219, 6.567],
	Tilburg: [51.56, 5.091],
	Almere: [52.371, 5.215],
	Breda: [51.589, 4.776],
	Nijmegen: [51.845, 5.863],
	Apeldoorn: [52.211, 5.97],
	Arnhem: [51.985, 5.899],
	Haarlem: [52.387, 4.646],
	Enschede: [52.221, 6.894],
	Amersfoort: [52.156, 5.388],
	Zaandam: [52.442, 4.829],
	"Den Bosch": [51.69, 5.304],
	"'s-Hertogenbosch": [51.69, 5.304],
	Zwolle: [52.517, 6.083],
	Leeuwarden: [53.201, 5.8],
	Leiden: [52.16, 4.497],
	Maastricht: [50.851, 5.691],
	Dordrecht: [51.813, 4.69],
	Zoetermeer: [52.061, 4.493],
	Deventer: [52.255, 6.164],
	Delft: [52.012, 4.357],
	Venlo: [51.37, 6.172],
	Alkmaar: [52.632, 4.753],
	Hengelo: [52.266, 6.793],
	Roosendaal: [51.531, 4.465],
	Helmond: [51.481, 5.661],
	Oss: [51.765, 5.518],
	Gouda: [52.012, 4.711],
	Hilversum: [52.223, 5.176],
	Emmen: [52.786, 6.897],
	Assen: [52.993, 6.564],
	Veenendaal: [52.026, 5.555],
	Harderwijk: [52.342, 5.621],
	"Bergen op Zoom": [51.495, 4.291],
	Middelburg: [51.499, 3.61],
	Heerlen: [50.888, 5.979],
	Sittard: [51, 5.87],
	Weert: [51.251, 5.706],
	Doetinchem: [51.965, 6.289],
	Lelystad: [52.518, 5.471],
	Ede: [52.045, 5.665],
	Barneveld: [52.14, 5.585],
	Wageningen: [51.969, 5.665],
	Zutphen: [52.14, 6.196],
	Kampen: [52.555, 5.911],
	Tiel: [51.887, 5.43],
	Nijkerk: [52.22, 5.486],
	Culemborg: [51.955, 5.228],
	Moerdijk: [51.702, 4.627],
	Roermond: [51.194, 5.987],
	Veghel: [51.616, 5.539],
	Waalwijk: [51.683, 5.071],
	Woerden: [52.085, 4.884],
	Nieuwegein: [52.029, 5.081],
	Antwerpen: [51.22, 4.402],
	Gent: [51.054, 3.725],
	Brugge: [51.209, 3.225],
	Hasselt: [50.931, 5.338],
	Leuven: [50.879, 4.701],
	Mechelen: [51.026, 4.478],
	Genk: [50.966, 5.502],
	Turnhout: [51.323, 4.945],
	Aachen: [50.776, 6.084],
	Kleve: [51.789, 6.139],
	Düsseldorf: [51.228, 6.774],
	Duisburg: [51.434, 6.762],
	Münster: [51.961, 7.626],
	Krefeld: [51.339, 6.586],
	Nordhorn: [52.432, 7.068],
};

/** About how far from the middle a site is at most, in degrees: some 2 km. */
const spread = 0.018;

/** A number from 0 up to 1 that follows from `text` (FNV-1a). */
function share(text: string) {
	let hash = 2166136261;
	for (const letter of text) hash = Math.imul(hash ^ letter.codePointAt(0)!, 16777619);
	return (hash >>> 0) / 2 ** 32;
}

/**
 * The site's place, for its row. None in a town that isn't above, and for one address in twelve:
 * those are for the office to put on the map.
 */
export function placeOf({ address, city }: { address: string; city: string }) {
	const middle = middles[city];
	const at = `${address}, ${city}`;
	if (!middle || share(`placed ${at}`) < 1 / 12) return { latitude: null, longitude: null };
	const [latitude, longitude] = middle;
	const off = (way: string) => (share(`${way} ${at}`) - 0.5) * 2 * spread;
	const rounded = (degrees: number) => Math.round(degrees * 1e5) / 1e5;
	return {
		latitude: rounded(latitude + off("up")),
		longitude: rounded(longitude + off("across") * 1.6),
	};
}
