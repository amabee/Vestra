import { NativePluginRegistry } from "@vestra/extension-host/plugin";
import { callExtension, listLoadedExtensions } from "./extensions";
export const nativePlugins = new NativePluginRegistry(callExtension, (id) =>
  listLoadedExtensions().includes(id),
);
