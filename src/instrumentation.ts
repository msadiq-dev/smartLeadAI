import { runServerStartupChecks } from '@/lib/env.server';

export async function register(): Promise<void> {
  runServerStartupChecks();
}

