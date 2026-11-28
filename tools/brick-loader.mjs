// A module-resolution hook: 'brick:host' is the JavaScript stand-in for the
// Brick's native host. Registered by tools/brick-register.mjs.
export async function resolve(spec, ctx, next) {
  if (spec === 'brick:host') return { url: new URL('./brick-host-module.mjs', import.meta.url).href, shortCircuit: true };
  return next(spec, ctx);
}
