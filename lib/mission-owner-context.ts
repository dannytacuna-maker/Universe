let activeOwnerId: string | null = null;
let activeOwnerIsAdmin = false;

export function bindMissionOwnerContext(input: {
  isAdmin: boolean;
  ownerId: string;
}) {
  activeOwnerId = input.ownerId;
  activeOwnerIsAdmin = input.isAdmin;
}

export function getActiveMissionOwnerId() {
  return activeOwnerId;
}

export function getActiveMissionOwnerIsAdmin() {
  return activeOwnerIsAdmin;
}

export function requireActiveMissionOwnerId() {
  if (activeOwnerId === null || activeOwnerId.length === 0) {
    throw new Error("Mission owner context is not bound yet.");
  }
  return activeOwnerId;
}
