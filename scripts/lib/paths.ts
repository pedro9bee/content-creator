import path from "node:path";
import { WORK_DIR_NAME, OUTPUT_DIR_NAME } from "./config";

const WORK_DIR = path.join(process.cwd(), WORK_DIR_NAME);
const OUTPUT_DIR = path.join(process.cwd(), OUTPUT_DIR_NAME);

export function videoSlug(inputPath: string): string {
  const base = path.basename(inputPath, path.extname(inputPath));
  return base
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function workDirFor(inputPath: string): string {
  return path.join(WORK_DIR, videoSlug(inputPath));
}

export function outputDirFor(inputPath: string): string {
  return path.join(OUTPUT_DIR, videoSlug(inputPath));
}
