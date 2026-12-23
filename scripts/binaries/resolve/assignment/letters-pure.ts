// Which component tokens name one star.

import { compareAnchorRank, primaryLine, tokenLetters } from '../../component-tokens-pure';

/** A token holds `owner`'s star as its own: the same letter or its primary line. A compound is read through `primaryLetter` first. */
export function holdsAsOwn(token: string, owner: string): boolean {
  return token === owner || primaryLine(token, owner) || primaryLine(owner, token);
}

/** The letter a compound's star is read as, its most canonical (`AB` → `A`); any other token itself. */
export function primaryLetter(token: string): string {
  const letters = [...tokenLetters(token)];
  return letters.length > 1 ? letters.sort(compareAnchorRank)[0] : token;
}

export const isSingleLetterToken = (t: string): boolean => tokenLetters(t).size === 1;
