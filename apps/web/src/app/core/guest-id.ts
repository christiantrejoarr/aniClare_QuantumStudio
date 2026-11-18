const storageKey = 'aniclare.customerId';
const profileKey = 'aniclare.guest';

export interface SavedGuest {
  id: string;
  givenName: string;
  familyName: string;
  phone: string;
  email: string;
}

export function savedGuest(): SavedGuest | null {
  const raw = localStorage.getItem(profileKey);
  if (!raw) {
    return null;
  }
  try {
    const guest = JSON.parse(raw) as SavedGuest;
    if (!guest.id || !guest.email) {
      return null;
    }
    return guest;
  } catch {
    return null;
  }
}

export function rememberGuest(guest: SavedGuest): void {
  localStorage.setItem(storageKey, guest.id);
  localStorage.setItem(profileKey, JSON.stringify(guest));
}

export function forgetGuest(): void {
  localStorage.removeItem(storageKey);
  localStorage.removeItem(profileKey);
}

export function registeredGuestId(): string | null {
  return savedGuest()?.id ?? null;
}
