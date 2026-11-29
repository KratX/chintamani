import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

const connectionUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    url: connectionUrl ?? '',
  },
  verbose: true,
  strict: true,
});
