// The kinds of object that carry a Stellata ID. See README.md#objects.

export const KINDS = ['star', 'cloud', 'galaxy', 'planet', 'shell', 'probe'] as const;
export type Kind = (typeof KINDS)[number];
