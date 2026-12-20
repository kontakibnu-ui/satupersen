/**
 * Numbers the search by meaning shares with the database (PRD.md ASK-11 to
 * ASK-14). The model itself is never named here: its ID comes only from
 * `AI_MODEL_EMBED` (AGENTS.md §4).
 */

/**
 * Length of every vector. It is also the size of `entry_chunks.embedding` in
 * supabase/migrations/20261220000000_ask_semantic.sql, so changing the model to
 * one with another length needs a new migration, not just a new env value.
 */
export const EMBEDDING_DIMENSIONS = 1024;
