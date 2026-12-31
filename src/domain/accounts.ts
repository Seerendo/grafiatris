/** The words of the accounts that server and browser share. */
export const SHORTEST_PASSWORD = 12;
export const LONGEST_PASSWORD = 128;

const HOST = "@grafiatris.invalid";
/** Whoever signs in has a name, and no mail: the address is only for Better Auth. */
export const mailOf = (login: string): string => `${login.trim().toLowerCase()}${HOST}`;
export const loginOf = (mail: string): string =>
  mail.endsWith(HOST) ? mail.slice(0, -HOST.length) : mail;
export const LOGIN = /^[a-z0-9](?:[a-z0-9._-]{1,38})[a-z0-9]$/;

/** Said by the server for whoever is in. */
export type Me = {
  id: string;
  name: string;
  login: string;
  admin: boolean;
  mustChange: boolean;
  /** Whether they have a role in any centre. */
  works: boolean;
  /** The centres they direct. */
  directs: { id: string; name: string }[];
};
