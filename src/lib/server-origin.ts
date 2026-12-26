/**
 * The server's origin (`https://fieldworks.example.com`), for a URL that's read outside the app (a
 * QR code, an integration's address): the page's own, but in the mobile app, whose pages are in the
 * app itself, the server's it was built for. Reads `page`, so call it where it's shown.
 */
import { page } from "$app/state";

export const serverOrigin = () => __MOBILE_BACKEND__ ?? page.url.origin;
