import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The integration tests share one throwaway database; run files one at a time.
    fileParallelism: false,
  },
});
