import pkg from "../../package.json";

/** Single source of truth for the displayed app version (B5). */
export const APP_VERSION: string = typeof pkg.version === "string" ? pkg.version : "0.0.0";

export const APP_VERSION_LABEL = `v${APP_VERSION}`;
