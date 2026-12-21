import { readFileSync, statSync } from "node:fs";
import { nativeImage } from "electron";
import {
  virtualIdStoredSchema,
  type VirtualId,
  type VirtualIdStored,
} from "../shared/virtualId";
import type { open } from "./store";

type Store = ReturnType<typeof open>;
const empty: VirtualIdStored = { designation: "", bloodGroup: "" };
export function virtualIdStore(
  store: Pick<Store, "all" | "run" | "roster">,
  encrypt: (value: Buffer) => Buffer,
  decrypt: (value: Buffer) => Buffer,
) {
  function read(id: string): VirtualIdStored {
    const row = store.all(
      "SELECT cipher FROM employee_virtual_ids WHERE id=?",
      id,
    )[0];
    return row
      ? virtualIdStoredSchema.parse(
          JSON.parse(decrypt(row.cipher).toString("utf8")),
        )
      : { ...empty };
  }
  function list(id?: string): VirtualId[] {
    const people = store
      .roster()
      .filter((employee) => !id || employee.id === id);
    if (id && !people.length) throw Error("Employee not found");
    const records = new Map(
      store
        .all("SELECT id,cipher FROM employee_virtual_ids")
        .map((row) => [row.id, row.cipher]),
    );
    return people.map((employee) => ({
      id: employee.id,
      name: employee.name,
      department: employee.department,
      shift: employee.shift,
      joined: employee.joined,
      phone: employee.phone,
      active: employee.active,
      ...(records.has(employee.id)
        ? virtualIdStoredSchema.parse(
            JSON.parse(decrypt(records.get(employee.id)).toString("utf8")),
          )
        : empty),
    }));
  }
  function save(id: string, patch: Partial<VirtualIdStored>) {
    if (!store.all("SELECT id FROM employees WHERE id=?", id).length)
      throw Error("Employee not found");
    const next = virtualIdStoredSchema.parse({ ...read(id), ...patch });
    store.run(
      "INSERT INTO employee_virtual_ids VALUES(?,?) ON CONFLICT(id) DO UPDATE SET cipher=excluded.cipher",
      id,
      encrypt(Buffer.from(JSON.stringify(next))),
    );
    return list(id)[0];
  }
  return { list, save };
}

export function loadIdPhoto(path: string) {
  const file = statSync(path);
  if (!file.isFile() || file.size > 8 * 1024 * 1024)
    throw Error("Choose a JPG or PNG photo up to 8 MB");
  const bytes = readFileSync(path);
  if (bytes.length > 8 * 1024 * 1024)
    throw Error("Choose a JPG or PNG photo up to 8 MB");
  const png = bytes
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpg =
    bytes.length >= 3 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255;
  if (!png && !jpg) throw Error("Choose a valid JPG or PNG photo");
  if (
    png &&
    (bytes.length < 24 ||
      bytes.readUInt32BE(16) > 12000 ||
      bytes.readUInt32BE(20) > 12000)
  )
    throw Error("Photo dimensions are too large");
  const image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty()) throw Error("Unable to read this photo");
  const { width, height } = image.getSize();
  if (!width || !height || width > 12000 || height > 12000)
    throw Error("Photo dimensions are too large");
  const scale = Math.min(1, 600 / Math.max(width, height));
  const resized =
    scale < 1
      ? image.resize({
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
          quality: "best",
        })
      : image;
  const photo = resized.toJPEG(85);
  if (!photo.length || photo.length > 450_000)
    throw Error("Unable to prepare photo. Choose a smaller image.");
  return photo.toString("base64");
}
