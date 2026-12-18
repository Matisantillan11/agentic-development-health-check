import { join } from "../repository/paths.ts";
import { pickFrameworks, testFileMatching } from "./shared.ts";
import type { Ecosystem } from "./types.ts";

const FRAMEWORKS = {
  backend: {
    "github.com/gin-gonic/gin": "Gin",
    "github.com/labstack/echo/v4": "Echo",
    "github.com/gofiber/fiber/v2": "Fiber",
    "github.com/go-chi/chi/v5": "chi",
  },
};

/** Module paths from `require ( ... )` blocks and single-line `require x v1` statements. */
function readRequires(goMod: string): string[] {
  const block = /^require\s*\(([\s\S]*?)^\)/m.exec(goMod)?.[1] ?? "";
  const fromBlock = block
    .split("\n")
    .map((line) => line.trim().split(/\s+/)[0] ?? "")
    .filter((path) => path && !path.startsWith("//"));
  const single = [...goMod.matchAll(/^require\s+(\S+)\s+v/gm)].flatMap((m) => (m[1] ? [m[1]] : []));
  return [...fromBlock, ...single];
}

export const go: Ecosystem = {
  id: "go",
  manifests: ["go.mod"],
  readManifest: (repo, dir) => ({
    dir,
    name: /^module\s+(\S+)/m.exec(repo.read(join(dir, "go.mod")))?.[1] ?? null,
    deps: new Set(readRequires(repo.read(join(dir, "go.mod")))),
    scripts: {},
    taskText: "",
  }),
  languageOf: () => "Go",
  frameworksOf: (_repo, manifest) => pickFrameworks(FRAMEWORKS, manifest.deps),
  findLockfile: (repo, manifest) =>
    repo.findUp(manifest.dir, ["go.sum"]) ?? (manifest.deps.size === 0 ? "no dependencies" : null),
  isTestFile: testFileMatching(/_test\.go$/),
  tooling: {
    requiresTypecheck: true,
    loops: "native",
    detect: (repo, manifest) => ({
      lint:
        repo.findUp(manifest.dir, [".golangci.yml", ".golangci.yaml", ".golangci.toml", ".golangci.json"]) ??
        "go vet (native)",
      format: "gofmt (native)",
      typecheck: "go compiler (native)",
      test: "go test (native)",
      coverage: "go test -cover (native)",
      strict: true,
    }),
  },
};
