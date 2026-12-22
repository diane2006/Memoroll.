const { dbFromEnv,makeHandler }=require("../lib/album.cjs");
module.exports=makeHandler({store:dbFromEnv(process.env),invite:process.env.MEMOROLL_INVITE,admin:process.env.MEMOROLL_ADMIN});
