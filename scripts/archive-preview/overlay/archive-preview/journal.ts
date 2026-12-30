import "server-only";
import { permit } from "@/scripts/archive-preview/access";
import { cloudPhotos } from "@/scripts/archive-preview/hosted";
import { readFile } from "node:fs/promises";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import type { Collection } from "@/content/collections";
import { type Journal } from "@/components/archive/photo-journal";
import { collaboration } from "@/lib/archive/contact";
import { photography } from "@/lib/archive/photography";
import { profile } from "@/content/profile";

type Editorial = Pick<Journal,"intro" | "footer"> & {
  photos: {id:string; number:string; chapter:string; title:string}[];
  chapters: Omit<Journal["chapters"][number],"photos"|"mark">[];
};

const media = (name: string) => "/review-media/" + name;

export async function loadJournal(): Promise<Journal> {
  if (!permit(await headers())) notFound();
  const data = async (name: string) => JSON.parse(await readFile(process.env.ARCHIVE_EDITORIAL + "/" + name + ".json", "utf8"));
  const files = cloudPhotos() ?? photography(JSON.parse(await readFile(process.env.ARCHIVE_DERIVATIVES + "/manifest.json", "utf8")), media);
  const journal: Editorial = await data("journal");
  const collection: Collection = await data("collection.review");
  const records = new Map(collection.photos.map(p => [p.id,p]));
  function six<T>(entries:T[]): [T,T,T,T,T,T] {
    if (entries.length !== 6) throw new Error("Unexpected journal sequence");
    return [entries[0], entries[1], entries[2], entries[3], entries[4], entries[5]];
  }
  const chapters = journal.chapters.map(({id:chapterId, en, ja, paragraphs, range}) => ({
    id:chapterId, en, ja, paragraphs, range, mark: media(chapterId+".png"),
    photos: six(journal.photos.filter(p => p.chapter === chapterId).map(({id,title,number}) => {
      const {alt} = records.get(id)!;
      const sources = files.sources(number);
      const downloadHref = "/archive-preview/download/" + number;
      return {id, downloadHref, title, number, alt, chapter:{name:en,seal:media("seal-"+chapterId+".png")}, sources, image:sources[0]};
    }))
  }));
  const artwork = {
    postcard: {mobileBlank:media("mobile-blank.png"), mobileReady:media("mobile-ready.png"), mobileSent:media("mobile-sent.png"), paper:media("paper.png"), stock:media("stock.png"), sheet:media("sheet.png"), contact:media("contact.png"), discard:media("discard.png"), letterhead:media("letterhead.png"), change:media("change.png"), inline:media("inline.png"), box:media("box.png"), blank:media("blank.png"), rest:media("rest.png"), press:media("press.png"), sent:media("sent.png")},
    switches: {light:media("switch-light.png"),dark:media("switch-dark.png")},
    previous:media("previous.png"),
    close:{light:media("close-light.png"),dark:media("close-dark.png")},
    wordmark:media("wordmark.png"),download:media("download.png"),send:media("send.png")
  };
  return { mockDelivery:true, intro:journal.intro, footer:journal.footer, chapters, artwork, contactHref:collaboration(profile.email) };
}
