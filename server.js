// Next.js saves pages it has served here, and would keep serving them after an update.
require("fs").rmSync(__dirname + "/site/apps/web/.next/server/route-cache", { recursive: true, force: true });
delete process.env.HOSTNAME;
require("./site/apps/web/server.js");
