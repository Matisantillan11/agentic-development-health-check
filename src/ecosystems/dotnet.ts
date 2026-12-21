import type { Repository } from "../repository/repository.ts";
import { isInside } from "../repository/paths.ts";
import { firstDep, testFileMatching } from "./shared.ts";
import type { Ecosystem, Manifest } from "./types.ts";

const PROJECT_FILE = /\.(?:cs|fs|vb)proj$/;
const LANGUAGES: [ext: string, language: string][] = [
  [".csproj", "C#"],
  [".fsproj", "F#"],
  [".vbproj", "Visual Basic"],
];

/** Project files the unit builds: every project under its directory (a solution owns the projects beneath it). */
const projectFiles = (repo: Repository, manifest: Manifest): string[] =>
  repo.files.filter((f) => PROJECT_FILE.test(f) && isInside(manifest.dir, f));

/** NuGet package ids from PackageReference items, plus central package management. */
function readPackages(repo: Repository, files: string[]): Set<string> {
  const text = files.map((f) => repo.read(f)).join("\n");
  return new Set([...text.matchAll(/<Package(?:Reference|Version)\s+Include="([^"]+)"/g)].flatMap((m) => m[1] ?? []));
}

const hasPrefix = (manifest: Manifest, prefix: string): boolean => [...manifest.deps].some((d) => d.startsWith(prefix));

export const dotnet: Ecosystem = {
  id: "dotnet",
  manifests: ["*.sln", "*.slnx", "*.csproj", "*.fsproj", "*.vbproj"],
  nestsUnits: true,
  readManifest: (repo, dir) => {
    const manifest: Manifest = { dir, name: null, deps: new Set(), scripts: {}, taskText: "" };
    const files = [
      ...projectFiles(repo, manifest),
      ...[repo.findUp(dir, ["Directory.Packages.props"])].flatMap((f) => f ?? []),
    ];
    return { ...manifest, deps: readPackages(repo, files) };
  },
  languageOf: (repo, manifest) => {
    const files = projectFiles(repo, manifest);
    const found = LANGUAGES.filter(([ext]) => files.some((f) => f.endsWith(ext))).map(([, language]) => language);
    return found.length ? found.join(", ") : "Unknown";
  },
  frameworksOf: (repo, manifest) => {
    const web = projectFiles(repo, manifest).some((f) => /Sdk="Microsoft\.NET\.Sdk\.(?:Web|Razor)"/.test(repo.read(f)));
    const backend = [
      web && "ASP.NET Core",
      hasPrefix(manifest, "Volo.Abp.") && "ABP Framework",
      hasPrefix(manifest, "Microsoft.EntityFrameworkCore") && "Entity Framework Core",
    ].filter((name): name is string => Boolean(name));
    return { frontend: [], backend, styling: [] };
  },
  // NuGet writes one lock file per project (RestorePackagesWithLockFile).
  findLockfile: (repo, manifest) =>
    repo.findUp(manifest.dir, ["packages.lock.json"]) ??
    repo.files.find((f) => f.endsWith("/packages.lock.json") && isInside(manifest.dir, f)) ??
    null,
  // Test projects are named *.Tests / *.Test by convention; test classes end in Tests.
  isTestFile: testFileMatching(/\.Tests?\/.+\.(?:cs|fs|vb)$|Tests?\.(?:cs|fs|vb)$/),
  tooling: {
    requiresTypecheck: true,
    loops: "native",
    detect: (repo, manifest) => ({
      lint: repo.findUp(manifest.dir, [".editorconfig"]) ?? "Roslyn analyzers (native)",
      format: "dotnet format (native)",
      typecheck: "dotnet build (native)",
      test: "dotnet test (native)",
      coverage: firstDep(manifest, "coverlet.collector", "coverlet.msbuild"),
      strict: [...projectFiles(repo, manifest), repo.findUp(manifest.dir, ["Directory.Build.props"]) ?? ""].some((f) =>
        repo.read(f).includes("<Nullable>enable</Nullable>"),
      ),
    }),
  },
};
