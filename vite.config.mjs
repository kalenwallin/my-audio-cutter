import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { api } from "./bridge.mjs";
export default defineConfig({
  server: {
    watch: { ignored: ["**/android/**", "**/modules/**"] },
    host: "127.0.0.1",
    port: 3017,
    strictPort: true,
    cors: false,
  },
  plugins: [
    {
      name: "phone",
      configureServer(server) {
        server.middlewares.use(api);
      },
    },
    tanstackStart({ router: { generatedRouteTree: "routeTree.gen.ts" } }),
    react(),
  ],
});
