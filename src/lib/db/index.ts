import { getServerEnv } from "@/lib/env";
import { SqliteRepository } from "./sqlite";
import { SupabaseRepository } from "./supabase";
import type { DbRepository } from "./types";

const globalForDb = globalThis as unknown as {
  __aetherDbRepo?: DbRepository;
};

export function getDb(): DbRepository {
  if (globalForDb.__aetherDbRepo) {
    return globalForDb.__aetherDbRepo;
  }

  const env = getServerEnv();
  const repo: DbRepository = env.useSupabase
    ? new SupabaseRepository()
    : new SqliteRepository(env.databasePath);

  globalForDb.__aetherDbRepo = repo;
  return repo;
}

export type { DbRepository } from "./types";
