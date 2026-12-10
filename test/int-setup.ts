import { FAKE_AUTH_ENV } from "./fake-auth-env";
import { getTestDatabaseUrl } from "./test-database-url";

// Point the app's Prisma client at the test database before anything imports it.
process.env.DATABASE_URL = getTestDatabaseUrl();
// Auth.js values are always fake in tests, whatever the local .env files hold.
Object.assign(process.env, FAKE_AUTH_ENV);
