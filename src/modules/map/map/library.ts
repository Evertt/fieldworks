/**
 * MapLibre, which draws the map's background. A chunk of its own, loaded when a map is shown: it's
 * large, and only this page needs it.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import {
	AttributionControl,
	Map as Background,
	NavigationControl,
	setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

// From our own origin, as the mobile app's content policy wants it.
setWorkerUrl(workerUrl);

/** The Netherlands, for a map without anything on it. */
const home: [number, number] = [5.3, 52.15];

/** A map in `container`, with the style at `url` as its background (none: a plain one). */
export function openMap(container: HTMLElement, url: string | null, labels: Labels) {
	const map = new Background({
		container,
		style: url ?? { version: 8, sources: {}, layers: [] },
		center: home,
		zoom: 6.5,
		maxZoom: 18,
		attributionControl: false,
		// North stays up: the pins are read, not explored.
		dragRotate: false,
		pitchWithRotate: false,
		touchPitch: false,
		locale: {
			"NavigationControl.ZoomIn": labels.zoomIn,
			"NavigationControl.ZoomOut": labels.zoomOut,
			"Map.Title": labels.title,
		},
	});
	map.touchZoomRotate.disableRotation();
	map.keyboard.disableRotation();
	map.addControl(new NavigationControl({ showCompass: false }), "top-right");
	map.addControl(new AttributionControl({ compact: true }), "bottom-right");
	return map;
}

export interface Labels {
	title: string;
	zoomIn: string;
	zoomOut: string;
}

export type { Background };
