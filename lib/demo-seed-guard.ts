/**
 * Hard gate for invented John Smith seeds. Callers must opt in after
 * confirming the signed-in account is the demo user — never rely on
 * “whoever happens to be bound” alone.
 */
let demoSeedWritesAllowed = false;

export function setDemoSeedWritesAllowed(allowed: boolean) {
  demoSeedWritesAllowed = allowed;
}

export function areDemoSeedWritesAllowed() {
  return demoSeedWritesAllowed;
}
