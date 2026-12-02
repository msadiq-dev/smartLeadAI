import path from 'node:path';
import { createServer } from 'vite';

async function main() {
  if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL) {
    console.error(
      'Missing GEMINI_API_KEY or GEMINI_MODEL in environment variables. Export both and re-run `npm run eval:ai`.'
    );
    process.exit(1);
  }

  const server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    resolve: {
      alias: {
        '@': path.resolve(process.cwd(), 'src'),
        'server-only': path.resolve(process.cwd(), 'tests/ai-eval/server-only-noop.mjs'),
      },
    },
  });

  try {
    const mod = await server.ssrLoadModule('/tests/ai-eval/eval-runner.ts');
    await mod.runAiEvaluation();
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
