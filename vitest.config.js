import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['tests/**/*.test.js'],
        // bcrypt (12 rounds) makes every registration slow on purpose.
        testTimeout: 20000,
        hookTimeout: 20000,
        env: {
            NODE_ENV: 'test'
            // DATABASE_URL and JWT_SECRET come from ecom-user/.env (users_db).
        }
    }
});