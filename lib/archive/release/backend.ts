import "server-only";
import { postcards } from "../postcards/service";
import { protect } from "../postcards/privacy";
import { connect, guardedStore, scoped } from "./database";
import { recipient } from "./policy";
import { signer } from "./wake";

function create() {
  const key=process.env.ARCHIVE_CARD_KEY || "";
  const vault=protect(key);
  const run=scoped(connect("archive_api"),"archive_api");
  const store=guardedStore(run);
  const {read,submit,ingress}=postcards(store,key,{async send(){throw Error("Worker only");}},recipient);
  return { read,submit,ingress,status:store.status,reserveRecovery:store.allow,
    async wake(id:string) {
      await store.allow({key:vault.tag("wake",id),limit:1,seconds:10},
        {key:vault.tag("wake","total"),limit:120,seconds:86400});
      await signer(process.env)();
    },
    async suppress(address:string) {
      await run(tx=>tx`INSERT INTO archive.suppressed(digest) VALUES(${vault.tag("suppression",address)})
        ON CONFLICT DO NOTHING`);
    },
  };
}
let instance:ReturnType<typeof create> | undefined;
export const backend=()=>instance ??= create();
