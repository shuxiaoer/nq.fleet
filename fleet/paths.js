import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { cwd } from "node:process";

export function fleetRoot() {
  return dirname(fileURLToPath(import.meta.url));
}

export function fleetDataDir() {
  return join(cwd(), ".fleet");
}

export function defaultFleetYaml() {
  return join(fleetRoot(), "fleet.yaml");
}
