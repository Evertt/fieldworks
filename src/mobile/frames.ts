/**
 * Has animations play from their first frame. Their clock starts when what they move is put in the
 * page, and drawing that for the first time (a menu, a whole page) can take a phone longer than the
 * animation itself: it would show up at its end. So they wait at their start until frames come
 * regularly again.
 */

/** Two frames this close (in ms) mean the drawing is done; it's not waited for longer than `atMost`. */
const regular = 24;
const atMost = 250;

/** Those held already, which start once. */
const held = new WeakSet<Animation>();

export function playOnceDrawn(all: readonly Animation[]) {
	const animations = all.filter((animation) => !held.has(animation));
	if (!animations.length) return;
	for (const animation of animations) {
		held.add(animation);
		animation.pause();
		animation.currentTime = 0;
	}
	const start = performance.now();
	let before = start;
	let steady = 0;
	const frame = () => {
		const now = performance.now();
		steady = now - before < regular ? steady + 1 : 0;
		before = now;
		if (steady >= 2 || now - start > atMost) for (const animation of animations) animation.play();
		else requestAnimationFrame(frame);
	};
	requestAnimationFrame(frame);
}
