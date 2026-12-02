const ROLE_KEY_MAP: Record<string, string> = {
  dom: 'Profile.role_dom',
  dominant: 'Profile.role_dom',
  '主': 'Profile.role_dom',
  sub: 'Profile.role_sub',
  submissive: 'Profile.role_sub',
  '贝': 'Profile.role_sub',
  switch: 'Profile.role_switch',
  '双': 'Profile.role_switch',
  top: 'Profile.role_top',
  bottom: 'Profile.role_bottom',
  brat: 'Profile.role_brat',
  side: 'Profile.role_side',
  spanker: 'Profile.role_spanker',
  '叩き手': 'Profile.role_spanker',
  spankee: 'Profile.role_spankee',
  '受け手': 'Profile.role_spankee',
};

const PRONOUNS_KEY_MAP: Record<string, string> = {
  'she/her': 'Profile.pronouns_she_her',
  she: 'Profile.pronouns_she_her',
  '她': 'Profile.pronouns_she_her',
  'he/him': 'Profile.pronouns_he_him',
  he: 'Profile.pronouns_he_him',
  '他': 'Profile.pronouns_he_him',
  'they/them': 'Profile.pronouns_they_them',
  they: 'Profile.pronouns_they_them',
  ta: 'Profile.pronouns_they_them',
  'she/they': 'Profile.pronouns_she_they',
  'he/they': 'Profile.pronouns_he_they',
  any: 'Profile.pronouns_any',
  anypronouns: 'Profile.pronouns_any',
};

type TranslateFn = (key: string, values?: Record<string, string | number>) => string;

function translateMapped(t: TranslateFn, raw: string, key: string | undefined): string {
  if (!key) return raw;
  const translated = t(key);
  return translated !== key ? translated : raw;
}

/** Localize common community role labels while preserving custom user-entered text. */
export function localizeRole(t: TranslateFn, role: string | null | undefined): string {
  if (!role) return '';
  const trimmed = role.trim();
  if (!trimmed) return '';
  return translateMapped(t, role, ROLE_KEY_MAP[trimmed.toLowerCase()]);
}

/** Localize common pronoun labels while preserving custom user-entered text. */
export function localizePronouns(t: TranslateFn, pronouns: string | null | undefined): string {
  if (!pronouns) return '';
  const normalized = pronouns.trim().toLowerCase().replace(/\s+/g, '');
  if (!normalized) return '';
  return translateMapped(t, pronouns, PRONOUNS_KEY_MAP[normalized]);
}
