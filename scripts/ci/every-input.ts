// `test:no-skip`'s run, told apart from a plain `pnpm test`. See README.md#vitest-with-every-input.

/** Set where no suite may skip, since every input it gates on is there. */
export const EVERY_INPUT_ENV = 'STELLATA_EVERY_INPUT';

export const everyInput = (): boolean => process.env[EVERY_INPUT_ENV] !== undefined;
