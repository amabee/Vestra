import { NativePluginRegistry } from "@vestra/extension-host/plugin";
import { callExtension, listLoadedExtensions } from "./extensions";
import { PluginImageCache } from "./plugin-images";
const images = new PluginImageCache();
export const nativePlugins = new NativePluginRegistry(
  callExtension,
  (id) => listLoadedExtensions().includes(id),
  undefined,
  (url) => images.read(url),
);
