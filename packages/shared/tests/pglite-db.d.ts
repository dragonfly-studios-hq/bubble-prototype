declare module '*/pglite-db.cjs' {
  export function setupDb(db: import('@electric-sql/pglite').PGlite): Promise<void>;
}
