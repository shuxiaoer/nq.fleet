import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export function packageRoot() {
  return fileURLToPath(new URL("..", import.meta.url));
}

function xdg(name, fallback) {
  const value = process.env[name];
  return value && value.trim() ? value : join(homedir(), fallback);
}

export function opencodeConfigDir() {
  return join(xdg("XDG_CONFIG_HOME", ".config"), "opencode");
}

export function stateDir() {
  return join(xdg("XDG_STATE_HOME", ".local/state"), "pstack-opencode");
}

export function modelsPath() {
  return join(opencodeConfigDir(), "pstack-models.json");
}

// opencode command templates read files through an @path mention. Forward
// slashes keep the mention valid on Windows too.
export function atPath(path) {
  return "@" + path.replace(/\\/g, "/");
}
