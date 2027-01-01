import { defineConfig } from "vite-plus";
import { workerApp } from "./worker-kit/vite";

export default defineConfig({ ...workerApp(), fmt: { printWidth: 120 } });
