// gives type-checked vitest settings
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        // runs before every test file, so environment variables exist before any app code is imported
        setupFiles: ["./tests/setup.ts"],
    },
});