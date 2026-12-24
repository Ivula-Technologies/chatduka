// cPanel's restart button can leave the old process serving old pages. So when a pull
// brings a new build, wait for it to finish and stop: the next visit starts the new one.
require("fs").watchFile(__dirname + "/site/apps/web/.next/BUILD_ID", { interval: 5000 }, () => setTimeout(process.exit, 10000));
delete process.env.HOSTNAME;
require("./site/apps/web/server.js");
