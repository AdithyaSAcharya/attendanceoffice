import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
type Gallery = Map<string, Buffer>;
export interface FingerprintProvider {
  status(): Promise<string>;
  enroll(id: string, g: Gallery): Promise<Buffer>;
  identify(g: Gallery, sample?: string): Promise<string | undefined>;
}
export class Synthetic implements FingerprintProvider {
  async status() {
    return "Simulation only";
  }
  async enroll(id: string) {
    return Buffer.from("synthetic:" + id);
  }
  async identify(g: Gallery, sample?: string) {
    return [...g].find(([, b]) =>
      b.equals(Buffer.from("synthetic:" + sample)),
    )?.[0];
  }
}
export class Windows implements FingerprintProvider {
  constructor(private path: string) {}
  run(mode: string, g: Gallery) {
    return new Promise<Buffer>((resolve, reject) => {
      if (process.platform !== "win32" || !existsSync(this.path))
        return reject(Error("Windows scanner bridge unavailable"));
      const child = execFile(
        this.path,
        [mode],
        { encoding: "buffer", timeout: 18000, windowsHide: true },
        (err, out) =>
          err
            ? reject(Error("Reader disconnected, timed out or capture failed"))
            : resolve(out),
      );
      child.stdin!.on("error", () => {});
      child.stdin!.end(Buffer.concat([...g.values()]));
    });
  }
  async status() {
    try {
      await this.run("probe", new Map());
      return "Reader connected";
    } catch {
      return "Reader unavailable";
    }
  }
  async enroll(id: string, g: Gallery) {
    const b = await this.run("register", g);
    if (b.length !== 400)
      throw Error("Duplicate finger or unsupported template");
    return b;
  }
  async identify(g: Gallery) {
    const b = await this.run("identify", g);
    if (b.length !== 4) return;
    return [...g.keys()][b.readUInt32LE()];
  }
}
