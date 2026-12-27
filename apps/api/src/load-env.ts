import path from 'node:path';
import dotenv from 'dotenv';
import { repoRoot } from './database/paths';

// Load the repo-root .env irrespective of whether the API is launched from
// the workspace root or from apps/api (npm workspaces set cwd to the package).
// Real environment variables still win because override is false by default.
dotenv.config({ path: path.join(repoRoot(), '.env') });
