import { LEGACY_PROJECT_EXTENSIONS, PROJECT_EXTENSION } from "./brand.ts";

export const PROJECT_EXTENSIONS = [PROJECT_EXTENSION, ...LEGACY_PROJECT_EXTENSIONS] as const;
const PROJECT_EXTENSION_RE = new RegExp(`\\.(${PROJECT_EXTENSIONS.join("|")})$`, "i");

export function hasProjectExtension(file: string): boolean {
  return PROJECT_EXTENSION_RE.test(file);
}

export function ensureProjectExtension(file: string): string {
  return hasProjectExtension(file) ? file : `${file}.${PROJECT_EXTENSION}`;
}

export function stripProjectExtension(file: string): string {
  return file.replace(PROJECT_EXTENSION_RE, "");
}
