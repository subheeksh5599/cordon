import { defineApp } from "convex/server";
import staticHosting from "@convex-dev/static-hosting/convex.config";

// App-owned routing: convex/http.ts serves the site, so it can map /app and /app/ to the dashboard.
const app = defineApp();
app.use(staticHosting);

export default app;
