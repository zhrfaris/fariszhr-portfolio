import "server-only";
import type { Collection } from "../../../content/collections";
import type { Plate } from "../../../components/archive/photo-journal";
import { reviewFiles } from "../files";

// Resolve one entry from the pinned manifests only after the capability check.
// Never serialize the journal, contact, other photos or a download action.
export function fixture():Plate {
  const files=reviewFiles();
  const data=(name:string)=>JSON.parse(files.asset(name+".json").toString("utf8"));
  const journal:{photos:{id:string;number:string;chapter:string;title:string}[];
    chapters:{id:string;en:string}[]}=data("journal");
  const collection:Collection=data("collection.review");
  const entry=journal.photos.find(p=>p.number==="011");
  const record=collection.photos.find(p=>p.id===entry?.id);
  const chapter=journal.chapters.find(c=>c.id===entry?.chapter);
  if(!entry || !record || !chapter) throw Error("Missing fixture");
  const sources=files.sources("011");
  return {id:entry.id,number:"011",title:entry.title,alt:record.alt,sources,image:sources[0],
    chapter:{name:chapter.en,seal:"/review-media/seal-"+chapter.id+".png"}};
}
