import { parsePreferences, parsePreferencesV2 } from "./preferences.ts";

export const rustVersions = ["Rust v1", "Rust v2"] as const;

export const deploymentConsumers = [
  { name: "TypeScript v1", value: parsePreferences },
  { name: "TypeScript v2", value: parsePreferencesV2 },
] as const;

const [oldServer, newServer] = rustVersions;
const [oldApp, newApp] = deploymentConsumers;

export const serverFirstPairs = [
  { server: oldServer, consumer: oldApp.name },
  { server: newServer, consumer: oldApp.name },
  { server: newServer, consumer: newApp.name },
] as const;

export const serverRollbackPairs = [
  ...serverFirstPairs,
  { server: oldServer, consumer: newApp.name },
] as const;
