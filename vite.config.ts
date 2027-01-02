import { defineConfig } from "vite-plus";
import { workerApp } from "@sphr2k/app-kit/vite";

export default defineConfig({ ...workerApp(), fmt: { printWidth: 120 } });
