import { ShellHelper } from './shell.helper';

/**
 * SQLiteHelper - Utility for interacting with SQLite databases
 */
export class SQLiteHelper {
  /**
   * Execute a SQLite query and return results as JSON
   * @param dbPath - Path to the SQLite database file
   * @param query - SQL query to execute
   */
  static query<T = any>(dbPath: string, query: string): T[] {
    if (!ShellHelper.fileExists(dbPath)) {
      throw new Error(`Database file not found: ${dbPath}`);
    }

    const command = `sqlite3 -json "${dbPath}" "${query.replace(/"/g, '\\"')}"`;
    const output = ShellHelper.exec(command, false);

    if (!output.trim()) {
      return [];
    }

    try {
      return JSON.parse(output);
    } catch (error) {
      throw new Error(`Failed to parse SQLite output: ${output}\nError: ${error}`);
    }
  }

  /**
   * Execute a query without expecting results (INSERT, UPDATE, DELETE, etc.)
   * @param dbPath - Path to the SQLite database file
   * @param query - SQL query to execute
   */
  static exec(dbPath: string, query: string): void {
    if (!ShellHelper.fileExists(dbPath)) {
      throw new Error(`Database file not found: ${dbPath}`);
    }

    const command = `sqlite3 "${dbPath}" "${query.replace(/"/g, '\\"')}"`;
    ShellHelper.exec(command);
  }

  /**
   * Get list of tables in the database
   * @param dbPath - Path to the SQLite database file
   */
  static getTables(dbPath: string): string[] {
    const query = "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name";
    const results = this.query<{ name: string }>(dbPath, query);
    return results.map(r => r.name);
  }

  /**
   * Get table schema
   * @param dbPath - Path to the SQLite database file
   * @param tableName - Name of the table
   */
  static getTableSchema(dbPath: string, tableName: string): any[] {
    const query = `PRAGMA table_info(${tableName})`;
    return this.query(dbPath, query);
  }

  /**
   * Count rows in a table
   * @param dbPath - Path to the SQLite database file
   * @param tableName - Name of the table
   * @param whereClause - Optional WHERE clause (without 'WHERE' keyword)
   */
  static count(dbPath: string, tableName: string, whereClause?: string): number {
    const where = whereClause ? ` WHERE ${whereClause}` : '';
    const query = `SELECT COUNT(*) as count FROM ${tableName}${where}`;
    const results = this.query<{ count: number }>(dbPath, query);
    return results[0]?.count || 0;
  }

  /**
   * Check if database file exists
   * @param dbPath - Path to the SQLite database file
   */
  static exists(dbPath: string): boolean {
    return ShellHelper.fileExists(dbPath);
  }

  /**
   * Check if table exists
   * @param dbPath - Path to the SQLite database file
   * @param tableName - Name of the table to check
   */
  static tableExists(dbPath: string, tableName: string): boolean {
    const tables = this.getTables(dbPath);
    return tables.includes(tableName);
  }

  /**
   * Get all rows from a table
   * @param dbPath - Path to the SQLite database file
   * @param tableName - Name of the table
   * @param limit - Optional limit on number of rows
   */
  static getAll<T = any>(dbPath: string, tableName: string, limit?: number): T[] {
    const limitClause = limit ? ` LIMIT ${limit}` : '';
    const query = `SELECT * FROM ${tableName}${limitClause}`;
    return this.query<T>(dbPath, query);
  }

  /**
   * Backup database to a file
   * @param dbPath - Path to the SQLite database file
   * @param backupPath - Path where backup will be saved
   */
  static backup(dbPath: string, backupPath: string): void {
    if (!this.exists(dbPath)) {
      throw new Error(`Source database not found: ${dbPath}`);
    }
    ShellHelper.exec(`sqlite3 "${dbPath}" ".backup '${backupPath}'"`);
  }

  /**
   * Delete database file
   * @param dbPath - Path to the SQLite database file
   */
  static delete(dbPath: string): void {
    if (this.exists(dbPath)) {
      // Use execSudo which auto-detects if sudo is needed
      ShellHelper.execSudo(`rm -f "${dbPath}"`);
    }
  }
}
