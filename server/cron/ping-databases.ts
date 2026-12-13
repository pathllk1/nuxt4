import mongoose from 'mongoose';
import { connectDB } from '../plugins/mongodb';
import { connectPostgres, getSql } from '../utils/pg.config';
import { connectSupaPostgres, getSupaPgStatus } from '../utils/supa-pg.config';
import { useRedis } from '../utils/redis';
import { CouchbaseService } from '../utils/couchbase';
import { getFirestoreDb } from '../utils/firebase';
import {
  runPingDatabasesChecks,
  type PingDatabasesOptions,
} from './ping-databases-pure';

/**
 * Daily keep-alive & health probe across all 6 databases used in the app:
 * MongoDB, Primary PostgreSQL (Neon), Supabase PostgreSQL, Upstash Redis,
 * Couchbase Capella, and Firebase Firestore.
 */
export async function runPingDatabasesCron(options: PingDatabasesOptions = {}) {
  return runPingDatabasesChecks(options, {
    pingMongo: async () => {
      const connected = await connectDB();
      if (!connected || mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
        throw new Error('MongoDB not connected');
      }
      await mongoose.connection.db.admin().ping();
    },
    pingPostgres: async () => {
      const sql = getSql() || (await connectPostgres());
      if (!sql) {
        throw new Error('PostgreSQL not connected');
      }
      await sql`SELECT 1`;
    },
    pingSupaPostgres: async () => {
      const sql = await connectSupaPostgres();
      if (!sql) {
        const status = getSupaPgStatus();
        throw new Error(status.lastError || 'Supabase PostgreSQL not connected');
      }
      await sql`SELECT 1`;
    },
    pingRedis: async () => {
      const client = useRedis();
      if (!client) {
        throw new Error('Redis client unavailable');
      }
      await client.ping();
    },
    pingCouchbase: async (timeoutMs: number) => {
      const res = await CouchbaseService.ping(timeoutMs);
      if (!res.ok) {
        throw new Error(res.message || 'Couchbase ping failed');
      }
    },
    pingFirestore: async () => {
      const db = getFirestoreDb();
      await db.listCollections();
    },
  });
}
