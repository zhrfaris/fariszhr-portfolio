import MainButton from "@/components/common/main-button";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { routes } from "@/content/routes";

export default function ComingSoon() {
  return (
    <div className="flex flex-col justify-center items-center h-[75vh] gap-8 max-w-screen-sm mx-auto p-8">
      <Image src="/hammer-wrench.png" alt="" width={100} height={100} />
      <h1
        className="text-5xl font-bold text-center"
      >
        Work in progress
      </h1>
      <div>
        <p className="text-center">
          I&apos;m putting the finishing touches on some exciting projects.
        </p>
        <p className="text-center">Check back soon to see what&apos;s new!</p>
      </div>
      <Link href={routes.index}>
        <MainButton>
          <ArrowLeft />
          Back to The Index
        </MainButton>
      </Link>
    </div>
  );
}
