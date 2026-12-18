import type { Repository } from "../repository/repository.ts";
import { ancestors, basename, dirname, join } from "../repository/paths.ts";
import { quotedStrings, tableKeys, tomlArray, tomlSections, tomlString } from "../repository/toml.ts";
import { firstDep, pickFrameworks, testFileMatching, type FrameworkCatalog } from "./shared.ts";
import type { Ecosystem, Manifest, Tooling } from "./types.ts";

const FRAMEWORKS: FrameworkCatalog = {
  backend: {
    fastapi: "FastAPI",
    django: "Django",
    flask: "Flask",
    starlette: "Starlette",
    litestar: "Litestar",
    sanic: "Sanic",
    aiohttp: "aiohttp",
    celery: "Celery",
    sqlalchemy: "SQLAlchemy",
    pydantic: "Pydantic",
    langchain: "LangChain",
    langgraph: "LangGraph",
  },
};

const LOCKFILES = ["uv.lock", "poetry.lock", "Pipfile.lock", "pdm.lock"];
const TASK_SECTIONS = /^tool\.(?:poe\.tasks|pdm\.scripts|taskipy\.tasks|hatch\.envs\.[^.]+\.scripts)$/;
const STRICT_FLAG = /^\s*strict\s*=\s*true/im;

/** "uvicorn[standard]>=0.30" → "uvicorn" (PEP 503 normalized). */
export const requirementName = (spec: string): string | null =>
  /^[A-Za-z0-9][A-Za-z0-9._-]*/.exec(spec.trim())?.[0].toLowerCase().replace(/_/g, "-") ?? null;

const requirementFiles = (repo: Repository, dir: string): string[] =>
  repo.files.filter((f) => dirname(f) === dir && /^requirements[\w.-]*\.txt$/.test(basename(f)));

const requirementLines = (text: string): string[] => text.split("\n").filter((l) => l.trim() && !/^\s*[#-]/.test(l));

function readDeps(repo: Repository, dir: string): string[] {
  const specs: string[] = [];
  const pyproject = tomlSections(repo.read(join(dir, "pyproject.toml")));
  specs.push(...tomlArray(pyproject.get("project") ?? "", "dependencies"));
  for (const [name, body] of pyproject) {
    if (name === "project.optional-dependencies" || name === "dependency-groups") specs.push(...quotedStrings(body));
    // eslint-disable-next-line security/detect-unsafe-regex -- linear: anchored, optional groups do not overlap
    if (/^tool\.poetry(?:\.group\.[^.]+)?\.(?:dev-)?dependencies$/.test(name)) specs.push(...tableKeys(body));
  }
  const pipfile = tomlSections(repo.read(join(dir, "Pipfile")));
  specs.push(...tableKeys(pipfile.get("packages") ?? ""), ...tableKeys(pipfile.get("dev-packages") ?? ""));
  for (const file of requirementFiles(repo, dir)) specs.push(...requirementLines(repo.read(file)));
  return specs.flatMap((spec) => {
    const name = requirementName(spec);
    return name && name !== "python" ? [name] : [];
  });
}

/** pyproject tool tables from the unit and its ancestors; the closest one wins (like ruff and mypy resolve them). */
function toolTables(repo: Repository, dir: string): Map<string, string> {
  const tables = new Map<string, string>();
  for (const current of ancestors(dir)) {
    for (const [name, body] of tomlSections(repo.read(join(current, "pyproject.toml")))) {
      if (!tables.has(name)) tables.set(name, body);
    }
  }
  return tables;
}

function detect(repo: Repository, manifest: Manifest): Tooling {
  const tables = toolTables(repo, manifest.dir);
  const has = (prefix: string) => [...tables.keys()].some((k) => k === prefix || k.startsWith(`${prefix}.`));
  const up = (names: string[]) => repo.findUp(manifest.dir, names);
  const iniSection = (files: string[], section: string) => {
    const file = up(files);
    return file && new RegExp(`^\\[${section}\\]`, "m").test(repo.read(file)) ? file : null;
  };

  const ruff = has("tool.ruff") ? "ruff (pyproject)" : (up(["ruff.toml", ".ruff.toml"]) ?? firstDep(manifest, "ruff"));
  const mypyIni = up(["mypy.ini", ".mypy.ini"]);
  const mypy = has("tool.mypy") ? "mypy (pyproject)" : (mypyIni ?? firstDep(manifest, "mypy"));
  const pyrightJson = up(["pyrightconfig.json"]);
  const pyright = has("tool.pyright")
    ? "pyright (pyproject)"
    : (pyrightJson ?? firstDep(manifest, "pyright", "basedpyright"));
  const strictMypy = STRICT_FLAG.test(tables.get("tool.mypy") ?? "") || STRICT_FLAG.test(repo.read(mypyIni ?? ""));
  const strictPyright = /typeCheckingMode["']?\s*[=:]\s*["']strict/.test(
    `${tables.get("tool.pyright") ?? ""}${repo.read(pyrightJson ?? "")}`,
  );

  return {
    lint:
      ruff ??
      (has("tool.pylint") ? "pylint (pyproject)" : null) ??
      up([".flake8", ".pylintrc", "pylintrc"]) ??
      iniSection(["setup.cfg", "tox.ini"], "flake8") ??
      firstDep(manifest, "flake8", "pylint"),
    format:
      (has("tool.black") ? "black (pyproject)" : null) ??
      (ruff ? `${ruff} formatter` : null) ??
      firstDep(manifest, "black", "yapf", "autopep8"),
    typecheck: mypy ?? pyright,
    test:
      (has("tool.pytest") ? "pytest (pyproject)" : null) ??
      up(["pytest.ini", "conftest.py"]) ??
      firstDep(manifest, "pytest"),
    coverage:
      (has("tool.coverage") ? "coverage (pyproject)" : null) ??
      up([".coveragerc"]) ??
      firstDep(manifest, "pytest-cov", "coverage"),
    strict: mypy || pyright ? strictMypy || strictPyright : null,
  };
}

export const python: Ecosystem = {
  id: "python",
  manifests: ["pyproject.toml", "requirements.txt", "setup.py", "Pipfile"],
  readManifest(repo, dir) {
    const pyproject = tomlSections(repo.read(join(dir, "pyproject.toml")));
    const taskText = [...pyproject]
      .filter(([name]) => TASK_SECTIONS.test(name))
      .map(([, body]) => body)
      .join("\n");
    return {
      dir,
      name: tomlString(pyproject.get("project") ?? "", "name"),
      deps: new Set(readDeps(repo, dir)),
      scripts: {},
      taskText,
    };
  },
  languageOf: () => "Python",
  frameworksOf: (_repo, manifest) => pickFrameworks(FRAMEWORKS, manifest.deps),
  findLockfile(repo, manifest) {
    const lock = repo.findUp(manifest.dir, LOCKFILES);
    if (lock) return lock;
    // Fully pinned requirements files act as a lock.
    const pinned = requirementFiles(repo, manifest.dir).find((f) =>
      requirementLines(repo.read(f)).every((l) => l.includes("==")),
    );
    return pinned ? `${pinned} (pinned)` : null;
  },
  isTestFile: testFileMatching(/(?:^|\/)test_[^/]+\.py$|_test\.py$/),
  tooling: {
    detect,
    requiresTypecheck: true,
    loops: {
      lint: /\b(?:ruff(?![\s-]+format)|flake8|pylint)\b/,
      typecheck: /\b(?:mypy|pyright|basedpyright)\b/,
      test: /\b(?:pytest|unittest|tox|nox)\b/,
      format: /\b(?:ruff[\s-]+format|black|yapf|autopep8)\b/,
    },
  },
};
