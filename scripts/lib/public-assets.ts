import fs from "node:fs";
import path from "node:path";

const PUBLIC_DIR = path.join(process.cwd(), "public");

/**
 * Remotion's legacy `<OffthreadVideo>`/`<Audio>` fetch assets through its
 * render-time HTTP proxy, which only accepts `http(s)://` URLs - a plain
 * `file://` path is rejected, and symlinking into the public folder isn't
 * reliably picked up by the ephemeral render bundle either. Copying the
 * file into `public/` (once per pipeline run) is what actually works.
 */
export function exposeAsStaticFile(
  absoluteFilePath: string,
  relativeDir: string,
): string {
  const fileName = path.basename(absoluteFilePath);
  const targetDir = path.join(PUBLIC_DIR, relativeDir);
  fs.mkdirSync(targetDir, { recursive: true });

  const targetPath = path.join(targetDir, fileName);
  const source = fs.statSync(absoluteFilePath);
  const alreadyUpToDate =
    fs.existsSync(targetPath) &&
    fs.statSync(targetPath).size === source.size;

  if (!alreadyUpToDate) {
    fs.copyFileSync(absoluteFilePath, targetPath);
  }

  return path.join(relativeDir, fileName);
}
