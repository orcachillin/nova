import { MikroORM, PostgreSqlDriver, EntityManager } from "@mikro-orm/postgresql";
import { Logger } from "../utils/logger.js";
import DatabaseConfig from "./mikro-orm.config.js";

let instance: Database;

export default class Database {

    private _orm?: MikroORM;
    private _em?: EntityManager<PostgreSqlDriver>;
    private _available = false;
    private logger = new Logger("Database");

    constructor() {
        if (instance) {
            return instance;
        }
        instance = this;
    }

    /**
     * Connects to postgres. A missing or unreachable database is not fatal:
     * the bot keeps running and `available` stays false, so modules can decide
     * what to do instead of the process dying on boot.
     */
    public async init(): Promise<void> {
        try {
            const orm = await MikroORM.init<PostgreSqlDriver>(DatabaseConfig);

            this._orm = orm;
            this._em = orm.em.fork();
            this._available = true;

            this.logger.info("Database initialized");
        } catch (err: any) {
            this._orm = undefined;
            this._em = undefined;
            this._available = false;

            const detail =
                err?.message ||
                err?.code ||
                (Array.isArray(err?.errors)
                    ? err.errors.map((e: any) => e?.message || e?.code).filter(Boolean).join("; ")
                    : "") ||
                String(err);

            this.logger.error(`Failed to initialize database; continuing without it (${detail})`);
            this.logger.debug(err);
        }
    }

    /** true when postgres is connected and the entity manager is usable */
    public get available(): boolean {
        return this._available;
    }

    public async close(): Promise<void> {
        if (!this._orm) return;
        await this._orm.close(true);
        this._available = false;
    }

    public get em(): EntityManager<PostgreSqlDriver> {
        if (!this._em) {
            throw new Error("Database unavailable");
        }
        return this._em.fork();
    }

    public get orm(): MikroORM {
        if (!this._orm) {
            throw new Error("Database unavailable");
        }
        return this._orm;
    }
}
