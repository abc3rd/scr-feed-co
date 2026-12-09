// Sovereign replacement for the Base44-generated shopifyInventory module.
//
// The live Shopify store is intentionally NOT wired here (Brad's order:
// the store stays hidden and untouched). The old server function returned
// exactly this shape when no Shopify credentials were configured, and the
// app falls back to catalog stock — so the truthful unconfigured state is
// preserved and nothing is faked.
export const shopifyInventory = async () => ({
  data: { configured: false, stock: {} },
});

export default shopifyInventory;
