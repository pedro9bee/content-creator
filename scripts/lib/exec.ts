import { spawn } from "node:child_process";

export function run(
  bin: string,
  args: string[],
  options: { printOutput?: boolean; cwd?: string } = {},
): Promise<{ stdout: string; stderr: string }> {
  const { printOutput = false, cwd } = options;
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data) => {
      const str = data.toString("utf-8");
      stdout += str;
      if (printOutput) process.stdout.write(str);
    });
    child.stderr.on("data", (data) => {
      const str = data.toString("utf-8");
      stderr += str;
      if (printOutput) process.stderr.write(str);
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `${bin} ${args.join(" ")} exited with code ${code}\n${stderr}`,
          ),
        );
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}
