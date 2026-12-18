import { join } from "../repository/paths.ts";
import { tableKeys, tomlSections, tomlString } from "../repository/toml.ts";
import { firstDep, lockfileIn, pickFrameworks } from "./shared.ts";
import type { Ecosystem } from "./types.ts";

const FRAMEWORKS = { backend: { axum: "Axum", "actix-web": "Actix Web", rocket: "Rocket", tokio: "Tokio" } };
const DEPENDENCY_TABLES = ["dependencies", "dev-dependencies", "build-dependencies", "workspace.dependencies"];

export const rust: Ecosystem = {
  id: "rust",
  manifests: ["Cargo.toml"],
  readManifest(repo, dir) {
    const cargo = tomlSections(repo.read(join(dir, "Cargo.toml")));
    return {
      dir,
      name: tomlString(cargo.get("package") ?? "", "name"),
      deps: new Set(DEPENDENCY_TABLES.flatMap((table) => tableKeys(cargo.get(table) ?? ""))),
      scripts: {},
      taskText: "",
    };
  },
  languageOf: () => "Rust",
  frameworksOf: (_repo, manifest) => pickFrameworks(FRAMEWORKS, manifest.deps),
  findLockfile: lockfileIn(["Cargo.lock"]),
  // Rust keeps most unit tests inline, so a source file with #[test] counts.
  isTestFile: (repo, file) =>
    /(?:^|\/)tests\/[^/]+\.rs$/.test(file) || (file.endsWith(".rs") && /#\[(?:cfg\()?test\)?\]/.test(repo.read(file))),
  tooling: {
    requiresTypecheck: true,
    loops: "native",
    detect: (repo, manifest) => ({
      lint: "clippy (native)",
      format: repo.findUp(manifest.dir, ["rustfmt.toml", ".rustfmt.toml"]) ?? "rustfmt (native)",
      typecheck: "rustc (native)",
      test: "cargo test (native)",
      coverage:
        repo.findUp(manifest.dir, ["tarpaulin.toml", ".tarpaulin.toml"]) ?? firstDep(manifest, "cargo-llvm-cov"),
      strict: true,
    }),
  },
};
