const { spawnSync } = require('node:child_process');

const [command, ...args] = process.argv.slice(2);

if (!command) {
  console.error('Usage: node scripts/run-test.cjs <command> [args...]');
  process.exit(2);
}

const result = spawnSync(command, args, {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'test' },
  shell: process.platform === 'win32',
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(typeof result.status === 'number' ? result.status : 1);
