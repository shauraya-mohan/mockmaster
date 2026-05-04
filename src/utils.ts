import * as net from "net";

const IRREGULAR_PLURALS: Record<string, string> = {
  person: "people",
  child: "children",
  mouse: "mice",
  goose: "geese",
  ox: "oxen",
  man: "men",
  woman: "women",
  tooth: "teeth",
  foot: "feet",
  datum: "data",
  analysis: "analyses",
  crisis: "crises",
  thesis: "theses",
  index: "indices",
  matrix: "matrices",
  vertex: "vertices",
  status: "statuses",
  alias: "aliases",
};

export function pluralize(word: string): string {
  const lower = word.toLowerCase();

  if (IRREGULAR_PLURALS[lower]) {
    if (word[0] === word[0].toUpperCase()) {
      const plural = IRREGULAR_PLURALS[lower];
      return plural.charAt(0).toUpperCase() + plural.slice(1);
    }
    return IRREGULAR_PLURALS[lower];
  }

  if (lower.endsWith("s") || lower.endsWith("x") || lower.endsWith("z") || lower.endsWith("ch") || lower.endsWith("sh")) {
    return word + "es";
  }
  if (lower.endsWith("y") && !["a", "e", "i", "o", "u"].includes(lower[lower.length - 2])) {
    return word.slice(0, -1) + "ies";
  }

  return word + "s";
}

export function toKebabCase(name: string): string {
  return name
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
}

export function toRouteName(interfaceName: string): string {
  const kebab = toKebabCase(interfaceName);
  return pluralize(kebab);
}

export function findAvailablePort(startPort: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(startPort, () => {
      server.close(() => resolve(startPort));
    });
    server.on("error", () => {
      resolve(findAvailablePort(startPort + 1));
    });
  });
}
