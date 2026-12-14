import { DatabaseConnection, NotFoundError } from './connection.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../supabase.js';

type RepositoryTable = Exclude<keyof Database['public']['Tables'], 'post_categories' | 'post_tags'>;

type PagedQuery<Row> = (
  client: SupabaseClient<Database>,
  options: { count?: 'exact' }
) => {
  order(column: 'id'): {
    range(from: number, to: number): PromiseLike<{ data: Row[] | null; count: number | null; error: unknown }>;
  };
};

export abstract class BaseRepository<T, CreateT, UpdateT> {
  protected db: DatabaseConnection;
  protected tableName: RepositoryTable;

  constructor(tableName: RepositoryTable, useAdmin = false) {
    this.db = new DatabaseConnection(useAdmin);
    this.tableName = tableName;
  }

  protected get client(): SupabaseClient<Database> {
    return this.db.getClient();
  }

  // Abstract methods that must be implemented by subclasses
  abstract mapFromDatabase(row: any): T;
  abstract mapToDatabase(data: CreateT | UpdateT): any;
  abstract validateCreate(data: CreateT): Promise<void>;
  abstract validateUpdate(data: UpdateT): Promise<void>;

  // Generic CRUD operations
  async create(data: CreateT): Promise<T> {
    await this.validateCreate(data);
    const mappedData = this.mapToDatabase(data);

    return this.db.executeQuery(
      async (client) => {
        const result = await client
          .from(this.tableName)
          .insert(mappedData)
          .select()
          .single();
        
        return { data: result.data ? this.mapFromDatabase(result.data) : null, error: result.error };
      },
      `create ${this.tableName}`
    );
  }

  async findById(id: string): Promise<T | null> {
    return this.db.executeOptionalQuery(
      async (client) => {
        const result = await client
          .from(this.tableName)
          .select('*')
          .eq('id', id)
          .single();
        
        return { data: result.data ? this.mapFromDatabase(result.data) : null, error: result.error };
      },
      `findById ${this.tableName}`
    );
  }

  async findByIdOrThrow(id: string): Promise<T> {
    const result = await this.findById(id);
    if (!result) {
      throw new NotFoundError(this.tableName, id);
    }
    return result;
  }

  async update(id: string, data: UpdateT): Promise<T> {
    await this.validateUpdate(data);
    const mappedData = this.mapToDatabase(data);

    return this.db.executeQuery(
      async (client) => {
        const result = await client
          .from(this.tableName)
          .update(mappedData)
          .eq('id', id)
          .select()
          .single();
        
        return { data: result.data ? this.mapFromDatabase(result.data) : null, error: result.error };
      },
      `update ${this.tableName}`
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.executeQuery(
      async (client) => {
        const result = await client
          .from(this.tableName)
          .delete()
          .eq('id', id)
          .select()
          .single();
        
        return result;
      },
      `delete ${this.tableName}`
    );
  }

  async findAll(limit = 50, offset = 0): Promise<T[]> {
    return this.db.executeArrayQuery(
      async (client) => {
        const result = await client
          .from(this.tableName)
          .select('*')
          .range(offset, offset + limit - 1)
          .order('created_at', { ascending: false });
        
        return { data: result.data?.map(row => this.mapFromDatabase(row)) ?? null, error: result.error };
      },
      `findAll ${this.tableName}`
    );
  }

  count(): Promise<number> {
    return this.countRows();
  }

  protected countRows(filter?: { column: string; value: string }): Promise<number> {
    return this.db.executeQuery<number>(async (client) => {
      let query = client.from(this.tableName).select('*', { count: 'exact', head: true });
      if (filter) query = query.eq(filter.column, filter.value);
      const { count, error } = await query;
      // A HEAD response has no row data. Pass the count through as the result.
      return { data: count, error };
    }, `count ${this.tableName}`);
  }

  // A unique order prevents ties at page boundaries. Advance by the number
  // actually received because the server may cap the requested page size.
  protected async forEachPage<Row>(
    operation: string,
    query: PagedQuery<Row>,
    visit: (rows: Row[]) => void
  ): Promise<void> {
    let offset = 0;
    let total = Infinity;
    while (offset < total) {
      const page = await this.db.executeQuery(async (client) => {
        const { data, count, error } = await query(client, offset === 0 ? { count: 'exact' } : {})
          .order('id')
          .range(offset, offset + 499);
        return { data: { rows: data ?? [], count }, error };
      }, operation);

      if (!page.rows.length) break;
      if (page.count !== null) total = page.count;
      visit(page.rows);
      offset += page.rows.length;
    }
  }

  // PostgREST aggregation is not enabled on every installation. Select just
  // the grouping column, keeping only accumulated counts between pages.
  protected async countGroups<Row, Key extends string>(
    operation: string,
    query: PagedQuery<Row>,
    keyOf: (row: Row) => Key | null
  ): Promise<Map<Key, number>> {
    const counts = new Map<Key, number>();
    await this.forEachPage(operation, query, rows => {
      for (const row of rows) {
        const key = keyOf(row);
        if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    });
    return counts;
  }

  async exists(id: string): Promise<boolean> {
    try {
      const result = await this.findById(id);
      return result !== null;
    } catch (error) {
      if (error instanceof NotFoundError) {
        return false;
      }
      throw error;
    }
  }
}
