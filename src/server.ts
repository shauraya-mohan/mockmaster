import express, { Request, Response, Router } from "express";
import cors from "cors";
import { toRouteName, findAvailablePort } from "./utils";
import * as http from "http";

const low = require("lowdb");
const Memory = require("lowdb/adapters/Memory");

export interface ResourceConfig {
  interfaceName: string;
  records: Record<string, unknown>[];
  routePath?: string;
  wrapperKey?: string;
  singleton?: boolean;
}

export interface ResourceInfo {
  interfaceName: string;
  routePath: string;
  recordCount: number;
  wrapperKey?: string;
  singleton?: boolean;
  endpoints: { method: string; path: string; description: string }[];
}

type IdStrategy = "numeric" | "string";

export class MockServer {
  private app = express();
  private db: any;
  private server: http.Server | null = null;
  private resources: ResourceInfo[] = [];
  private _port: number = 3001;
  private nextIds: Record<string, number> = {};
  private idStrategy: Record<string, IdStrategy> = {};

  constructor() {
    this.db = low(new Memory());
    this.db.defaults({}).write();
    this.app.use(cors());
    this.app.use(express.json());

    this.app.get("/", (_req: Request, res: Response) => {
      res.json({
        name: "mock-master",
        resources: this.resources.map((r) => ({
          interface: r.interfaceName,
          route: r.routePath,
          recordCount: r.recordCount,
          singleton: r.singleton || false,
          endpoints: r.endpoints.map((e) => `${e.method.padEnd(6)} ${e.path}`),
        })),
      });
    });
  }

  get port(): number {
    return this._port;
  }

  get url(): string {
    return `http://localhost:${this._port}`;
  }

  addResource(config: ResourceConfig): ResourceInfo {
    const { interfaceName, records, wrapperKey, singleton } = config;
    const routePath = (config.routePath ?? `/${toRouteName(interfaceName)}`).replace(/^\/+/, "/");
    const dbKey = routePath.replace(/\//g, "_").replace(/^_/, "");

    const existing = this.resources.find((r) => r.routePath === routePath);
    if (existing) {
      throw new Error(
        `Route ${routePath} is already registered to interface ${existing.interfaceName}. ` +
        `Use a different routePath, or call mock_stop / pass replace:true to start fresh.`
      );
    }

    if (singleton) {
      return this.addSingletonResource(interfaceName, records, routePath, dbKey, wrapperKey);
    }
    return this.addCrudResource(interfaceName, records, routePath, dbKey, wrapperKey);
  }

  private addSingletonResource(
    interfaceName: string,
    records: Record<string, unknown>[],
    routePath: string,
    dbKey: string,
    wrapperKey?: string,
  ): ResourceInfo {
    const record = records[0] ?? {};
    this.db.set(dbKey, record).write();

    const router = Router();

    // GET — return the single object
    router.get("/", (_req: Request, res: Response) => {
      const data = this.db.get(dbKey).value();
      if (wrapperKey) {
        res.json({ [wrapperKey]: data });
      } else {
        res.json(data);
      }
    });

    // PUT — update the single object
    router.put("/", (req: Request, res: Response) => {
      const current = this.db.get(dbKey).value();
      const updated = { ...current, ...req.body };
      this.db.set(dbKey, updated).write();
      res.json(updated);
    });

    this.app.use(routePath, router);

    const info: ResourceInfo = {
      interfaceName,
      routePath,
      recordCount: 1,
      wrapperKey,
      singleton: true,
      endpoints: [
        { method: "GET", path: routePath, description: "Get singleton object" },
        { method: "PUT", path: routePath, description: "Update singleton object" },
      ],
    };

    this.resources.push(info);
    return info;
  }

  private addCrudResource(
    interfaceName: string,
    records: Record<string, unknown>[],
    routePath: string,
    dbKey: string,
    wrapperKey?: string,
  ): ResourceInfo {
    const sampleId = records.find((r) => r.id !== undefined)?.id;
    const strategy: IdStrategy = typeof sampleId === "string" ? "string" : "numeric";
    this.idStrategy[dbKey] = strategy;

    const seeded = records.map((record, index) => {
      if (record.id !== undefined) return { ...record };
      const id = strategy === "string" ? `mock-${index + 1}` : index + 1;
      return { id, ...record };
    });

    this.db.set(dbKey, seeded).write();

    this.nextIds[dbKey] = seeded.reduce((max: number, r: Record<string, unknown>) => {
      const raw = r.id;
      if (typeof raw === "number") return Math.max(max, raw);
      if (typeof raw === "string") {
        const m = raw.match(/(\d+)$/);
        if (m) return Math.max(max, parseInt(m[1], 10));
      }
      return max;
    }, 0) + 1;

    const router = Router();

    // GET — list all
    router.get("/", (_req: Request, res: Response) => {
      const all = this.db.get(dbKey).value();
      if (wrapperKey) {
        res.json({ count: all.length, [wrapperKey]: all });
      } else {
        res.json(all);
      }
    });

    // GET /:id — get one
    router.get("/:id", (req: Request, res: Response) => {
      const id = parseId(String(req.params.id));
      const record = this.db.get(dbKey).find({ id }).value();
      if (!record) {
        res.status(404).json({ error: `${interfaceName} with id ${id} not found` });
        return;
      }
      res.json(record);
    });

    // POST — create
    router.post("/", (req: Request, res: Response) => {
      const nextNum = this.nextIds[dbKey]++;
      const nextId = this.idStrategy[dbKey] === "string" ? `mock-${nextNum}` : nextNum;
      const newRecord = { id: nextId, ...req.body };
      this.db.get(dbKey).push(newRecord).write();
      res.status(201).json(newRecord);
    });

    // PUT /:id — update
    router.put("/:id", (req: Request, res: Response) => {
      const id = parseId(String(req.params.id));
      const existing = this.db.get(dbKey).find({ id }).value();
      if (!existing) {
        res.status(404).json({ error: `${interfaceName} with id ${id} not found` });
        return;
      }
      this.db.get(dbKey).find({ id }).assign(req.body).write();
      const updated = this.db.get(dbKey).find({ id }).value();
      res.json(updated);
    });

    // DELETE /:id — delete
    router.delete("/:id", (req: Request, res: Response) => {
      const id = parseId(String(req.params.id));
      const existing = this.db.get(dbKey).find({ id }).value();
      if (!existing) {
        res.status(404).json({ error: `${interfaceName} with id ${id} not found` });
        return;
      }
      this.db.get(dbKey).remove({ id }).write();
      res.json({ deleted: true, id });
    });

    this.app.use(routePath, router);

    const info: ResourceInfo = {
      interfaceName,
      routePath,
      recordCount: seeded.length,
      wrapperKey,
      singleton: false,
      endpoints: [
        { method: "GET", path: routePath, description: "List all records" },
        { method: "GET", path: `${routePath}/:id`, description: "Get record by ID" },
        { method: "POST", path: routePath, description: "Create a record" },
        { method: "PUT", path: `${routePath}/:id`, description: "Update a record" },
        { method: "DELETE", path: `${routePath}/:id`, description: "Delete a record" },
      ],
    };

    this.resources.push(info);
    return info;
  }

  async start(port?: number): Promise<void> {
    this._port = await findAvailablePort(port ?? 3001);
    return new Promise((resolve, reject) => {
      this.server = this.app.listen(this._port, () => resolve());
      this.server.on("error", reject);
    });
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    const s = this.server;
    this.server = null;

    return new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        s.closeAllConnections?.();
        resolve();
      }, 5000);

      s.close(() => {
        clearTimeout(timeout);
        resolve();
      });
    });
  }

  isRunning(): boolean {
    return this.server !== null;
  }

  getResources(): ResourceInfo[] {
    return [...this.resources];
  }
}

function parseId(raw: string): number | string {
  const num = Number(raw);
  return Number.isNaN(num) ? raw : num;
}

// Backward-compatible helper
export interface MockServerOptions {
  interfaceName: string;
  records: Record<string, unknown>[];
  port?: number;
  routePath?: string;
  wrapperKey?: string;
  singleton?: boolean;
}

export interface MockServerInfo {
  url: string;
  port: number;
  routes: { method: string; path: string; description: string }[];
  stop: () => Promise<void>;
}

export async function startMockServer(options: MockServerOptions): Promise<MockServerInfo> {
  const server = new MockServer();
  const info = server.addResource({
    interfaceName: options.interfaceName,
    records: options.records,
    routePath: options.routePath,
    wrapperKey: options.wrapperKey,
    singleton: options.singleton,
  });
  await server.start(options.port);

  return {
    url: server.url,
    port: server.port,
    routes: info.endpoints,
    stop: () => server.stop(),
  };
}
