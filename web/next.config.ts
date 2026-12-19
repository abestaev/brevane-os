import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: false,

  // La page « App technicien » du back-office est retirée : l'app elle-même est servie sous /tech.
  async redirects() {
    return [
      { source: "/technicien", destination: "/tech/index.html", permanent: false },
      { source: "/tech", destination: "/tech/index.html", permanent: false },
      { source: "/devis", destination: "/devis/index.html", permanent: false },
    ];
  },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
