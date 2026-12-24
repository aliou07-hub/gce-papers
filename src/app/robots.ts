import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/api", "/viewer", "/checkout", "/purchases", "/space", "/invite", "/r/", "/academy/"],
      },
    ],
    sitemap: "https://www.gcepapers.site/sitemap.xml",
  };
}
