import { execFileSync } from 'node:child_process';

/** Separate from the normal portal, so that tests never touch its data. */
export const TEST_PORT = '3100';

const compose = (...args: string[]): void => {
  execFileSync('docker', ['compose', '--project-name', 'lab-results-portal-test', ...args], {
    stdio: 'inherit',
    env: {
      ...process.env,
      APP_ENV: 'demo',
      MFA_REQUIRED: 'false',
      WEB_PORT: TEST_PORT,
      WEB_ORIGIN: `http://localhost:${TEST_PORT}`,
    },
  });
};

/** Starts a second copy of the portal with an empty database, and removes it afterwards. */
export default function startPortal(): () => void {
  compose('up', '--build', '--detach', '--wait');
  return () => compose('down', '--volumes');
}
