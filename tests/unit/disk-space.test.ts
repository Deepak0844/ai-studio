import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { parseDf, diskSpace } from "@/server/storage/disk";

it("reads the size and the free space df prints for a Mac folder shared into Docker, and for the Mac itself", () => {
  const inDocker = "Filesystem     1024-blocks      Used Available Capacity Mounted on\nmac              482797652 462992060  19805592      96% /data\n";
  const onMac = "Filesystem   1024-blocks      Used Available Capacity  Mounted on\n/dev/disk3s5   482797652 418976076  19805592    96%    /System/Volumes/Data\n";
  for (const out of [inDocker, onMac]) expect(parseDf(out)).toEqual({ totalBytes: 482797652 * 1024, freeBytes: 19805592 * 1024 });
  expect(() => parseDf("df: /gone: No such file or directory")).toThrow();
});

it("asks this computer", async () => {
  const d = await diskSpace(tmpdir());
  const total = Number(execFileSync("df", ["-Pk", tmpdir()], { encoding: "utf8" }).trim().split("\n")[1]!.split(/\s+/)[1]);
  expect(d.totalBytes).toBe(total * 1024);
  expect(d.freeBytes).toBeLessThanOrEqual(d.totalBytes);
  await expect(diskSpace("/not/there")).rejects.toThrow();
});
