require("dotenv").config();

const { runCheck } = require("./runner");

runCheck()
  .then((r) => {
    console.log(`Check complete. ID=${r.checkId}, total=${r.total}`);
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });