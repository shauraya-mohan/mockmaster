import { Project, InterfaceDeclaration, Type, PropertySignature } from "ts-morph";
import * as path from "path";

export interface SchemaProperty {
  name: string;
  type: string;
  optional: boolean;
  nullable?: boolean;
  items?: SchemaProperty | { type: string };
  properties?: SchemaProperty[];
  values?: string[];
  valueSchema?: Omit<SchemaProperty, "name" | "optional">;
}

export interface ParsedSchema {
  name: string;
  properties: SchemaProperty[];
}

function resolveType(prop: PropertySignature): SchemaProperty {
  const name = prop.getName();
  const optional = prop.hasQuestionToken();
  const type = prop.getType();

  return {
    name,
    optional,
    ...resolveTypeNode(type),
  };
}

function resolveTypeNode(type: Type): Omit<SchemaProperty, "name" | "optional"> {
  // Nullable detection: strip null/undefined first, resolve the base type, then tag nullable
  if (type.isNullable() && type.isUnion()) {
    const unionTypes = type.getUnionTypes();
    const hasNull = unionTypes.some((t) => t.isNull() || t.isUndefined());
    if (hasNull) {
      const baseType = type.getNonNullableType();
      // If stripping null leaves us with the same type, it wasn't truly nullable
      if (baseType !== type) {
        const resolved = resolveTypeNode(baseType);
        return { ...resolved, nullable: true };
      }
    }
  }

  // Boolean before union — `boolean` is `true | false` in TS type system
  if (type.isBoolean()) {
    return { type: "boolean" };
  }

  // Enum before union — enums are technically unions of their members in TS
  if (type.isEnum()) {
    const enumDecl = type.getSymbol()?.getDeclarations()[0];
    if (enumDecl && enumDecl.getKindName() === "EnumDeclaration") {
      const members = (enumDecl as any).getMembers?.() ?? [];
      const values = members.map((m: any) => {
        const val = m.getValue?.();
        return val !== undefined ? String(val) : m.getName();
      });
      return { type: "enum", values };
    }
    return { type: "string" };
  }

  if (type.isUnion()) {
    const unionTypes = type.getUnionTypes();
    const allLiterals = unionTypes.every((t) => t.isStringLiteral() || t.isNumberLiteral() || t.isBooleanLiteral());
    if (allLiterals) {
      const values = unionTypes.map((t) => {
        if (t.isBooleanLiteral()) return String(t.getText());
        return String(t.getLiteralValue());
      });
      return { type: "enum", values };
    }
    return { type: "string" };
  }

  if (type.isString()) {
    return { type: "string" };
  }

  if (type.isNumber()) {
    return { type: "number" };
  }

  if (type.isArray()) {
    const elementType = type.getArrayElementTypeOrThrow();
    const resolved = resolveTypeNode(elementType);
    if (resolved.properties) {
      return {
        type: "array",
        items: { type: "object", properties: resolved.properties },
      };
    }
    return { type: "array", items: { type: resolved.type } };
  }

  if (type.isEnum()) {
    const enumDecl = type.getSymbol()?.getDeclarations()[0];
    if (enumDecl && enumDecl.getKindName() === "EnumDeclaration") {
      const members = (enumDecl as any).getMembers?.() ?? [];
      const values = members.map((m: any) => {
        const val = m.getValue?.();
        return val !== undefined ? String(val) : m.getName();
      });
      return { type: "enum", values };
    }
    return { type: "string" };
  }

  const typeSymbol = type.getSymbol();
  if (typeSymbol?.getName() === "Date") {
    return { type: "date" };
  }

  // Record<string, T> and { [key: string]: T } — detect via string index signature
  if (type.isObject() && !type.isArray()) {
    const stringIndexType = type.getStringIndexType();
    if (stringIndexType) {
      const resolved = resolveTypeNode(stringIndexType);
      return { type: "record", valueSchema: resolved };
    }

    const properties = type.getProperties();
    if (properties.length > 0) {
      const resolved: SchemaProperty[] = properties.map((prop) => {
        const decls = prop.getDeclarations();
        if (decls.length > 0 && decls[0].getKindName() === "PropertySignature") {
          return resolveType(decls[0] as PropertySignature);
        }
        const propType = prop.getTypeAtLocation(decls[0]);
        return {
          name: prop.getName(),
          optional: prop.isOptional(),
          ...resolveTypeNode(propType),
        };
      });
      return { type: "object", properties: resolved };
    }
  }

  return { type: "string" };
}

export function parseInterface(interfaceName: string, sourceDir: string): ParsedSchema {
  const resolvedDir = path.resolve(sourceDir);
  const project = new Project({
    tsConfigFilePath: undefined,
    skipAddingFilesFromTsConfig: true,
    compilerOptions: {
      strict: true,
    },
  });

  project.addSourceFilesAtPaths(path.join(resolvedDir, "**/*.ts"));
  project.addSourceFilesAtPaths(path.join(resolvedDir, "**/*.tsx"));

  let targetInterface: InterfaceDeclaration | undefined;

  for (const sourceFile of project.getSourceFiles()) {
    const iface = sourceFile.getInterface(interfaceName);
    if (iface) {
      targetInterface = iface;
      break;
    }
  }

  if (!targetInterface) {
    const allInterfaces: string[] = [];
    for (const sf of project.getSourceFiles()) {
      for (const iface of sf.getInterfaces()) {
        allInterfaces.push(iface.getName());
      }
    }
    const suggestions = allInterfaces.length > 0
      ? ` Available interfaces: ${allInterfaces.join(", ")}`
      : "";
    throw new Error(
      `Interface "${interfaceName}" not found in ${resolvedDir}.${suggestions}`
    );
  }

  const properties: SchemaProperty[] = targetInterface.getProperties().map(resolveType);

  return {
    name: interfaceName,
    properties,
  };
}
