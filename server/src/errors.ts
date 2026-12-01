/** The caller sent something the plugin refuses: answered with HTTP 400. */
export class ValidationError extends Error {}

/** The stored settings cannot run a purge (incomplete or undecryptable): HTTP 409. */
export class NotReadyError extends Error {}
