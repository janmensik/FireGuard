/**
 * Standard roles performing equipment inspections & maintenance (Column E: "Kdo provádí")
 * used for autocomplete suggestions when adding/editing periodic checks.
 * Kept separate from jsdhoDefaults.ts so the 42 KB server-side seed rules stay out of the client bundle.
 */
export const COMMON_PERFORMER_ROLES: string[] = [
  'Uživatel (hasič)',
  'Strojník',
  'Strojník / hasič',
  'Strojník / technik CHS',
  'Strojník / technik TS',
  'Strojník / servis',
  'Technik CHS',
  'Technik CHS / uživatel',
  'Technik CHS / stanice HZS',
  'Technik CHS / autorizovaný servis',
  'Technik technické služby',
  'Technik TS / strojník',
  'Technik TS / autorizovaná zkušebna',
  'Obsluha MP',
  'Obsluha MP (pilař)',
  'Obsluha MP (rozbrušovač)',
  'Obsluha MP / strojník',
  'Instruktor MP / odborný servis',
  'Instruktor lezecké přípravy',
  'Zdravotník jednotky',
  'Zdravotník / hasič',
  'Zdravotník / autorizovaný servis',
  'Biomedicínský technik / servis',
  'Revizní technik elektro',
  'Revizní technik elektro / servis',
  'Revizní technik tlakových nádob',
  'Oprávněná osoba (revizák HP)',
  'Oprávněná odborná dílna',
  'Autorizovaný servis / výrobce',
];
