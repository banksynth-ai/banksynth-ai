import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development, /api is forwarded to the FastAPI back-end (owner: M3).
export default defineConfig({
  plugins: [react()],
  base: "./", // relative assets: the build also works from a sub-folder or a static host
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://localhost:8000", changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, "") } },
  },
});
