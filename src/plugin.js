// opencode plugin entrypoint.
//
// The loader iterates every named export and treats each function as a plugin,
// so this file must export exactly one thing: the default plugin function. All
// helpers live in other modules.
import { createPlugin } from "./index.js";

export default async function pstack(input, options) {
  return createPlugin(input, options ?? {});
}
