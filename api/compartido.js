const { dbFromEnv,makeHandler }=require("../lib/album.cjs");
module.exports=makeHandler({store:dbFromEnv(process.env,true),admin:process.env.MEMOROLL_ADMIN,publicAlbum:true});
