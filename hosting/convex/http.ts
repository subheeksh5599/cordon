import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { components } from "./_generated/api";

const http = httpRouter();

// The dashboard lives at /app/index.html and routes with the URL hash. Serve its bytes at the clean URLs
// too (no redirect), so /app and /app/ work like they do on any static host.
const dashboard = httpAction(async (ctx) => {
  const asset = await ctx.runQuery(components.staticHosting.lib.resolveAssetForHttp, { path: "/app/index.html" });
  if (!asset?.storageUrl) return new Response("Not found", { status: 404 });
  const file = await fetch(asset.storageUrl);
  return new Response(file.body, {
    status: 200,
    headers: {
      "content-type": asset.contentType || "text/html; charset=utf-8",
      "cache-control": "public, max-age=0, must-revalidate",
    },
  });
});
http.route({ path: "/app", method: "GET", handler: dashboard });
http.route({ path: "/app/", method: "GET", handler: dashboard });

registerStaticRoutes(http, components.staticHosting);

export default http;
