export type Job = {
  date: string;
  company: string;
  role: string;
  description: string;
  images: { src: string; alt: string }[];
};
export const jobs: Job[] = [
  {
    date: "Oct 2025 – Present",
    company: "GoTo Group / Gojek",
    role: "Product Designer — Cartography & Driver App Platform",
    description:
      "I design spatial experiences, map interfaces, and driver navigation for Gojek’s transport and delivery services. My work also involves establishing scalable component foundations that support consistency across the driver app ecosystem.",
    images: [
      {
        src: "/studio-assets/gojek-1.webp",
        alt: "Saved address details",
      },
      {
        src: "/studio-assets/gojek-2.webp",
        alt: "Pickup point selection",
      },
      {
        src: "/studio-assets/gojek-3.webp",
        alt: "Multi-stop delivery",
      },
    ],
  },
  {
    date: "May 2025 – Oct 2025",
    company: "FinPR",
    role: "UI/UX Designer",
    description:
      "Worked as the sole designer for clients across the prop trading, fintech, and brokerage industries, leading end-to-end design from research and information architecture to final digital experiences.",
    images: [
      {
        src: "/studio-assets/finpr-1.webp",
        alt: "Funded Trading platform",
      },
      {
        src: "/studio-assets/finpr-2.webp",
        alt: "FunderBlu website",
      },
      {
        src: "/studio-assets/finpr-3.webp",
        alt: "MS Capital Group website",
      },
    ],
  },
  {
    date: "Dec 2023 – May 2025",
    company: "Pinhome",
    role: "Product Designer",
    description:
      "Worked across the customer, service provider, and operational ecosystems of Pinhome Home Service, designing end-to-end service experiences and geospatial tools that connect customer demand with operational capabilities.",
    images: [
      {
        src: "/studio-assets/pinhome-1.webp",
        alt: "Pinhome home services",
      },
      {
        src: "/studio-assets/pinhome-2.webp",
        alt: "Service partner performance bonus",
      },
      {
        src: "/studio-assets/pinhome-3.webp",
        alt: "Atlas operational map",
      },
    ],
  },
  {
    date: "Oct 2022 – Dec 2023",
    company: "Nanovest",
    role: "UI/UX Designer",
    description:
      "Designed 0-to-1 experiences across Nanovest’s crypto investment ecosystem, including staking, wallets, and marketplace features. My work also involved unifying KYC across asset classes and restructuring account architecture to support the platform’s expanding product ecosystem.",
    images: [
      {
        src: "/studio-assets/nanovest-1.webp",
        alt: "Locked staking dashboard",
      },
      {
        src: "/studio-assets/nanovest-2.webp",
        alt: "Staking rollover options",
      },
      {
        src: "/studio-assets/nanovest-3.webp",
        alt: "Locked staking detail",
      },
    ],
  },
  {
    date: "Feb 2022 – Aug 2022",
    company: "Inft",
    role: "UI/UX Designer",
    description:
      "Redesigned Inft’s mobile app to accommodate its growing product scope, restructuring complex B2B financial workflows into a scalable experience. I also designed multi-currency transfer and invoice management features for businesses operating across borders.",
    images: [
      {
        src: "/studio-assets/inft-1.webp",
        alt: "Multi-currency account dashboard",
      },
      {
        src: "/studio-assets/inft-2.webp",
        alt: "Currency conversion flow",
      },
      {
        src: "/studio-assets/inft-3.webp",
        alt: "Transfer recipient list",
      },
    ],
  },
];
