import { dotnet } from "./dotnet.ts";
import { go } from "./go.ts";
import { node } from "./node.ts";
import { php } from "./php.ts";
import { python } from "./python.ts";
import { ruby } from "./ruby.ts";
import { rust } from "./rust.ts";
import { detectedOnly } from "./shared.ts";
import type { Ecosystem } from "./types.ts";

/** Registry of known ecosystems. To support a new one, implement `Ecosystem` and add it here. */
export const ECOSYSTEMS: readonly Ecosystem[] = [
  node,
  python,
  go,
  rust,
  ruby,
  php,
  dotnet,
  detectedOnly("jvm", ["pom.xml", "build.gradle", "build.gradle.kts"], "Java/Kotlin"),
  detectedOnly("dart", ["pubspec.yaml"], "Dart"),
  detectedOnly("swift", ["Package.swift"], "Swift"),
];

export const ecosystemForManifest = (fileName: string): Ecosystem | null =>
  ECOSYSTEMS.find((e) =>
    e.manifests.some((m) => (m.startsWith("*.") ? fileName.endsWith(m.slice(1)) : m === fileName)),
  ) ?? null;
