import os from "node:os";
import type { NextConfig } from "next";

function getLocalDevOrigins(): string[] {
  const origins = new Set<string>([
    "localhost",
    "*.localhost",
    "127.0.0.1",
    "*.local",
    "192.168.*.*",
    "10.*.*.*",
  ]);

  for (let i = 16; i <= 31; i++) {
    origins.add(`172.${i}.*.*`);
  }

  const hostname = os.hostname();
  if (hostname) {
    origins.add(hostname);
    origins.add(`${hostname}.local`);
  }

  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const iface of entries ?? []) {
      if (!iface.internal && iface.family === "IPv4") {
        origins.add(iface.address);
      }
    }
  }

  return Array.from(origins);
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: getLocalDevOrigins(),
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
