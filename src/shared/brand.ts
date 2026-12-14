/** Product identity shared by main, preload, renderer and scripts. */
export const APP_NAME = "Type Foundry";
export const APP_NAME_ZH = "铸字工场";
export const APP_DISPLAY_NAME = `${APP_NAME}｜${APP_NAME_ZH}`;
export const APP_VERSION = "0.14.0";
export const APP_BUNDLE_ID = "com.typefoundry.app.preview014";

export const PROJECT_EXTENSION = "typefoundry";
export const LEGACY_PROJECT_EXTENSIONS = ["fontclub", "glyphforge"] as const;
export const PROJECT_SCHEMA = "typefoundry/project" as const;
export const LEGACY_PROJECT_SCHEMAS = ["fontclub/project", "glyphforge/project"] as const;
