// Which component tokens name one star.

import { compareAnchorRank, compoundContains, tokenLetters } from '../../component-tokens-pure';

/** `anc`'s own star is `desc`'s: `A` / `Aa` / `Aa1`, never `Ab`. */
export function primaryLine(anc: string, desc: string): boolean {
  return desc.length > anc.length && desc.startsWith(anc) && /^[a1]+$/.test(desc.slice(anc.length));
}

/** A token holds `owner`'s star as its own: the same star, its primary line, or a compound naming it. */
export function holdsAsOwn(token: string, owner: string): boolean {
  return token === owner || primaryLine(token, owner) || primaryLine(owner, token) || compoundContains(token, owner);
}

/** The letter a compound's star is read as, its most canonical (`AB` → `A`); any other token itself. */
export function primaryLetter(token: string): string {
  const letters = [...tokenLetters(token)];
  return letters.length > 1 ? letters.sort(compareAnchorRank)[0] : token;
}

export const isSingleLetterToken = (t: string): boolean => tokenLetters(t).size === 1;
