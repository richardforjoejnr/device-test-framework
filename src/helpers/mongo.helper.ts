import { ShellHelper } from './shell.helper';

/**
 * MongoHelper - Utility for querying MongoDB on the device
 *
 * Assumes MongoDB runs in a Docker container on the device (default container
 * name pattern: "mongo"). Queries are executed via `docker exec` + `mongosh`
 * so the test container doesn't need a Mongo driver or network access to the
 * database — only access to the Docker socket.
 */
export class MongoHelper {
  private static readonly DEFAULT_CONTAINER = 'mongo';
  private static readonly DEFAULT_DB = 'app';

  /**
   * Run a JavaScript expression through mongosh and return raw output
   * @param script - mongosh script (e.g., 'db.devices.countDocuments()')
   * @param options - container / database overrides
   */
  static eval(script: string, options?: { container?: string; db?: string }): string {
    const container = options?.container || this.DEFAULT_CONTAINER;
    const db = options?.db || this.DEFAULT_DB;
    const escaped = script.replace(/'/g, `'\\''`);
    return ShellHelper.exec(
      `docker exec ${container} mongosh --quiet ${db} --eval '${escaped}'`
    );
  }

  /**
   * Run a query and parse the result as JSON.
   * Wraps the script in EJSON.stringify so mongosh emits valid JSON.
   */
  static evalJson<T = any>(script: string, options?: { container?: string; db?: string }): T {
    const output = this.eval(`EJSON.stringify(${script})`, options);
    return JSON.parse(output);
  }

  /**
   * Test the MongoDB connection
   */
  static ping(options?: { container?: string; db?: string }): boolean {
    try {
      const result = this.eval('db.runCommand({ ping: 1 }).ok', options);
      return result.trim() === '1';
    } catch {
      return false;
    }
  }

  /**
   * List collection names in the database
   */
  static getCollections(options?: { container?: string; db?: string }): string[] {
    return this.evalJson<string[]>('db.getCollectionNames()', options);
  }

  /**
   * Count documents in a collection
   * @param collection - Collection name
   * @param filter - Optional filter object
   */
  static count(
    collection: string,
    filter: Record<string, any> = {},
    options?: { container?: string; db?: string }
  ): number {
    const result = this.eval(
      `db.getCollection(${JSON.stringify(collection)}).countDocuments(${JSON.stringify(filter)})`,
      options
    );
    return parseInt(result, 10);
  }

  /**
   * Find documents in a collection
   * @param collection - Collection name
   * @param filter - Optional filter object
   * @param limit - Max documents to return (default: 20)
   */
  static find<T = any>(
    collection: string,
    filter: Record<string, any> = {},
    limit: number = 20,
    options?: { container?: string; db?: string }
  ): T[] {
    return this.evalJson<T[]>(
      `db.getCollection(${JSON.stringify(collection)}).find(${JSON.stringify(filter)}).limit(${limit}).toArray()`,
      options
    );
  }

  /**
   * Find a single document
   */
  static findOne<T = any>(
    collection: string,
    filter: Record<string, any> = {},
    options?: { container?: string; db?: string }
  ): T | null {
    const output = this.eval(
      `EJSON.stringify(db.getCollection(${JSON.stringify(collection)}).findOne(${JSON.stringify(filter)}))`,
      options
    );
    if (!output.trim() || output.trim() === 'null') {
      return null;
    }
    return JSON.parse(output);
  }

  /**
   * Delete documents matching a filter (use with care — this mutates device state)
   * @returns Number of documents deleted
   */
  static deleteMany(
    collection: string,
    filter: Record<string, any>,
    options?: { container?: string; db?: string }
  ): number {
    const result = this.evalJson<{ deletedCount: number }>(
      `db.getCollection(${JSON.stringify(collection)}).deleteMany(${JSON.stringify(filter)})`,
      options
    );
    return result.deletedCount ?? 0;
  }
}
