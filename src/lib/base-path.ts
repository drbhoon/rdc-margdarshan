// The prefix this app is served under: "/margdarshan" on hr.rdcc.ai, "" locally.
// Next adds it to <Link> and router.push by itself, but not to fetch(),
// <img src> or URLs built by hand, so those go through withBase().
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

export const withBase = (path: string) => `${BASE_PATH}${path}`;

/** Tell the left menu to re-read the pairs and week ticks after a change. */
export const NAV_CHANGED = "margdarshan:nav-changed";
export const navChanged = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NAV_CHANGED));
};
