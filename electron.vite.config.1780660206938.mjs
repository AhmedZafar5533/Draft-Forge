// electron.vite.config.mjs
import { resolve } from "path";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { loadEnv } from "vite";
var electron_vite_config_default = defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    main: {
      plugins: [externalizeDepsPlugin()],
      define: {
        "process.env.GOOGLE_CLIENT_ID": JSON.stringify(env.GOOGLE_CLIENT_ID),
        "process.env.GOOGLE_CLIENT_SECRET": JSON.stringify(env.GOOGLE_CLIENT_SECRET),
        "process.env.VITE_APP_SECRET": JSON.stringify(env.VITE_APP_SECRET)
      },
      build: {
        sourcemap: false,
        // <--- ADD THIS LINE
        minify: "esbuild"
        // Ensures code is minified
      }
    },
    preload: {
      plugins: [externalizeDepsPlugin()],
      build: {
        sourcemap: false,
        // <--- ADD THIS LINE
        minify: "esbuild"
        // Ensures code is minified
      }
    },
    renderer: {
      resolve: {
        alias: {
          "@renderer": resolve("src/renderer/src")
        }
      },
      worker: {
        format: "es"
      },
      build: {
        sourcemap: false,
        // <--- ADD THIS LINE
        minify: "esbuild"
        // Ensures code is minified
      },
      plugins: [react(), tailwindcss()]
    }
  };
});
export {
  electron_vite_config_default as default
};
