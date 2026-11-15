// Lightweight per-tab navigation memory. Each bottom-nav tab remembers the last
// route visited within it, so switching back to a tab restores where you left off
// (its "stack top"), and double-tapping the active tab resets it to its root.

const TAB_ROOTS = ["/", "/orders", "/scan", "/profile", "/seo", "/deliveries"];
const tabLocation = { "/": "/", "/orders": "/orders", "/scan": "/scan", "/profile": "/profile", "/seo": "/seo", "/deliveries": "/deliveries" };

// Map a route to the tab that owns it. Child screens belong to their parent tab.
export function tabForPath(pathname) {
  if (pathname === "/") return "/";
  if (pathname.startsWith("/orders")) return "/orders";
  if (pathname === "/scan") return "/scan";
  if (pathname === "/profile" || pathname.startsWith("/card")) return "/profile";
  if (pathname === "/seo") return "/seo";
  if (pathname === "/deliveries" || pathname.startsWith("/deliveries")) return "/deliveries";
  if (pathname === "/assistant") return "/";
  return null;
}

export function getTabLocation(tab) {
  return tabLocation[tab] ?? tab;
}

export function setTabLocation(tab, path) {
  if (TAB_ROOTS.includes(tab)) tabLocation[tab] = path;
}

export function resetTab(tab) {
  if (TAB_ROOTS.includes(tab)) tabLocation[tab] = tab;
}