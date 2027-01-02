import { defineConfig } from "vite-plus";
import { workerApp } from "./app-kit/vite";

export default defineConfig({ ...workerApp(), fmt: { printWidth: 120 } });
